/**
 * Cliente Appwrite para API routes (server-side).
 *
 * Reemplaza a supabaseServer.ts. Misma filosofía:
 *   1. La API key vive solo en env vars del server. Sin prefijo NEXT_PUBLIC_,
 *      así que Next.js NO la incluye en el bundle del cliente.
 *   2. Cada endpoint valida la sesión con `getSession(req)` antes de tocar la
 *      DB y filtra explícitamente por user_id.
 *   3. Las colecciones tienen permisos vacíos + documentSecurity off (deny-all
 *      para cualquier cliente); la API key bypasea permisos, igual que la
 *      service_role key bypaseaba RLS.
 *
 * Fail-fast si falta una variable: preferimos que el endpoint falle en el
 * primer request antes que caer silenciosamente en menos privilegios. La
 * validación ocurre dentro de la función para que `next build` no falle al
 * recolectar metadata de rutas.
 *
 * No usamos el SDK node-appwrite: la REST API alcanza, evita una dependencia
 * más y nos deja controlar el manejo de errores (ver AppwriteError).
 */

export class AppwriteError extends Error {
  readonly status: number;
  readonly type: string;

  constructor(message: string, status: number, type = "") {
    super(message);
    this.name = "AppwriteError";
    this.status = status;
    this.type = type;
  }

  /** El índice único rebotó (email duplicado, categoría repetida, etc). */
  get isConflict() {
    return this.status === 409;
  }

  get isNotFound() {
    return this.status === 404;
  }
}

interface AppwriteConfig {
  endpoint: string;
  projectId: string;
  apiKey: string;
  databaseId: string;
}

function config(): AppwriteConfig {
  const endpoint = process.env.APPWRITE_ENDPOINT;
  const projectId = process.env.APPWRITE_PROJECT_ID;
  const apiKey = process.env.APPWRITE_API_KEY;
  const databaseId = process.env.APPWRITE_DATABASE_ID;

  if (!endpoint) throw new Error("APPWRITE_ENDPOINT no configurada");
  if (!projectId) throw new Error("APPWRITE_PROJECT_ID no configurada");
  if (!apiKey) {
    throw new Error("APPWRITE_API_KEY no configurada — el server requiere la API key");
  }
  if (!databaseId) throw new Error("APPWRITE_DATABASE_ID no configurada");

  return { endpoint, projectId, apiKey, databaseId };
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { endpoint, projectId, apiKey } = config();

  const res = await fetch(endpoint + path, {
    method,
    headers: {
      "X-Appwrite-Project": projectId,
      "X-Appwrite-Key": apiKey,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : null;

  if (!res.ok) {
    throw new AppwriteError(json?.message ?? `HTTP ${res.status}`, res.status, json?.type ?? "");
  }
  return json as T;
}

// ─── Query builder ────────────────────────────────────────────────────────────
/**
 * Appwrite espera cada query como un JSON `{method, attribute?, values?}`.
 *
 * OJO: la sintaxis vieja de string (`equal("user_id", ["abc"])`) que aparece en
 * mucha documentación NO la acepta este servidor — devuelve 400 "Invalid query:
 * Syntax error" para cualquier query, incluso una sola. Verificado contra la
 * base el 2026-09-11 probando los dos formatos.
 */
const q = (method: string, attribute?: string, values?: unknown[]) =>
  JSON.stringify(attribute === undefined ? { method, values } : { method, attribute, values });

export const Query = {
  equal: (attr: string, value: string | number | boolean) => q("equal", attr, [value]),
  contains: (attr: string, values: (string | number)[]) => q("equal", attr, values),
  greaterThan: (attr: string, value: number | string) => q("greaterThan", attr, [value]),
  lessThan: (attr: string, value: number | string) => q("lessThan", attr, [value]),
  orderAsc: (attr: string) => q("orderAsc", attr, []),
  orderDesc: (attr: string) => q("orderDesc", attr, []),
  limit: (n: number) => q("limit", undefined, [n]),
  offset: (n: number) => q("offset", undefined, [n]),
  cursorAfter: (id: string) => q("cursorAfter", undefined, [id]),
  select: (attrs: string[]) => q("select", undefined, attrs),
};

export interface AppwriteDocument {
  $id: string;
  $createdAt: string;
  $updatedAt: string;
  [key: string]: unknown;
}

interface DocumentList<T> {
  total: number;
  documents: T[];
}

/** Appwrite topea en 100 docs por página; paginamos con cursor. */
const PAGE_SIZE = 100;

export const appwrite = {
  /** Lista TODOS los documentos que matcheen, paginando con cursor. */
  async listAll<T extends AppwriteDocument>(
    collectionId: string,
    queries: string[] = [],
    maxDocs = 5000
  ): Promise<T[]> {
    const { databaseId } = config();
    const out: T[] = [];
    let cursor: string | null = null;

    // Un `limit` propio del caller chocaría con el de la paginación (Appwrite
    // rechaza queries con dos limits), así que lo filtramos: acá el límite lo
    // manda `maxDocs`.
    const sinLimit = queries.filter((s) => !/"method"\s*:\s*"limit"/.test(s));

    while (out.length < maxDocs) {
      const pageSize = Math.min(PAGE_SIZE, maxDocs - out.length);
      const q = [...sinLimit, Query.limit(pageSize)];
      if (cursor) q.push(Query.cursorAfter(cursor));

      const params = q.map((s) => `queries[]=${encodeURIComponent(s)}`).join("&");
      const page: DocumentList<T> = await request(
        "GET",
        `/databases/${databaseId}/collections/${collectionId}/documents?${params}`
      );

      out.push(...page.documents);
      if (page.documents.length < pageSize) break;
      cursor = page.documents[page.documents.length - 1].$id;
    }
    return out;
  },

  async get<T extends AppwriteDocument>(collectionId: string, documentId: string): Promise<T> {
    const { databaseId } = config();
    return request("GET", `/databases/${databaseId}/collections/${collectionId}/documents/${documentId}`);
  },

  /** Como `get` pero devuelve null en 404 en lugar de tirar. */
  async find<T extends AppwriteDocument>(collectionId: string, documentId: string): Promise<T | null> {
    try {
      return await appwrite.get<T>(collectionId, documentId);
    } catch (e) {
      if (e instanceof AppwriteError && e.isNotFound) return null;
      throw e;
    }
  },

  async create<T extends AppwriteDocument>(
    collectionId: string,
    documentId: string,
    data: Record<string, unknown>
  ): Promise<T> {
    const { databaseId } = config();
    return request("POST", `/databases/${databaseId}/collections/${collectionId}/documents`, {
      documentId,
      data,
      permissions: [],
    });
  },

  async update<T extends AppwriteDocument>(
    collectionId: string,
    documentId: string,
    data: Record<string, unknown>
  ): Promise<T> {
    const { databaseId } = config();
    return request(
      "PATCH",
      `/databases/${databaseId}/collections/${collectionId}/documents/${documentId}`,
      { data }
    );
  },

  /**
   * Upsert: intenta update y cae a create si no existe (y viceversa si otro
   * request lo creó en el medio). Appwrite no tiene upsert nativo.
   */
  async upsert<T extends AppwriteDocument>(
    collectionId: string,
    documentId: string,
    data: Record<string, unknown>
  ): Promise<T> {
    try {
      return await appwrite.update<T>(collectionId, documentId, data);
    } catch (e) {
      if (!(e instanceof AppwriteError) || !e.isNotFound) throw e;
      try {
        return await appwrite.create<T>(collectionId, documentId, data);
      } catch (e2) {
        // Carrera: otro request lo creó entre nuestro update y nuestro create.
        if (e2 instanceof AppwriteError && e2.isConflict) {
          return await appwrite.update<T>(collectionId, documentId, data);
        }
        throw e2;
      }
    }
  },

  /**
   * Upsert por CLAVE NATURAL (los campos de un índice único), no por $id.
   * Busca el documento por esos campos y lo actualiza tenga el $id que tenga;
   * si no existe, lo crea con `newId`. El índice único es la identidad y el
   * $id es un detalle: si algún día cambia cómo se deriva, los documentos
   * viejos se siguen encontrando en vez de duplicar la clave. Pasó con el
   * analyzer: el $id viejo de cada usuario quedó con el formato roto.
   */
  async upsertByKey<T extends AppwriteDocument>(
    collectionId: string,
    key: Record<string, string | number>,
    newId: string,
    data: Record<string, unknown>
  ): Promise<T> {
    const filters = Object.entries(key).map(([k, v]) => Query.equal(k, v));
    const findByKey = async () => (await appwrite.listAll<T>(collectionId, filters, 1))[0] ?? null;

    const existing = await findByKey();
    if (existing) return appwrite.update<T>(collectionId, existing.$id, data);
    try {
      return await appwrite.create<T>(collectionId, newId, { ...key, ...data });
    } catch (e) {
      // Carrera con otra pestaña: el índice único rebotó el segundo create.
      if (e instanceof AppwriteError && e.isConflict) {
        const now = await findByKey();
        if (now) return appwrite.update<T>(collectionId, now.$id, data);
      }
      throw e;
    }
  },

  async remove(collectionId: string, documentId: string): Promise<void> {
    const { databaseId } = config();
    await request("DELETE", `/databases/${databaseId}/collections/${collectionId}/documents/${documentId}`);
  },

  /** Borra ignorando 404 — para deletes idempotentes. */
  async removeIfExists(collectionId: string, documentId: string): Promise<void> {
    try {
      await appwrite.remove(collectionId, documentId);
    } catch (e) {
      if (e instanceof AppwriteError && e.isNotFound) return;
      throw e;
    }
  },
};

export const COLLECTIONS = {
  users: "users",
  userSettings: "user_settings",
  categories: "categories",
  tasks: "tasks",
  checklists: "checklists",
  events: "events",
  eventKinds: "event_kinds",
  userLists: "user_lists",
  analyzerHistory: "analyzer_history",
  pushSubscriptions: "push_subscriptions",
  eventRemindersSent: "event_reminders_sent",
} as const;
