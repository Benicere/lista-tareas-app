/**
 * Crea el schema de Appwrite (database `main` + 8 colecciones).
 *
 * Idempotente: si la colección/atributo/índice ya existe, lo saltea.
 * Correr con: node scripts/appwrite-schema.mjs
 *
 * Los atributos derivan de src/lib/database.types.ts. Criterios (decididos
 * con Augusto, ver la migración Supabase → Appwrite):
 * - required: false en casi todo. taskToPayload ya manda defaults (?? false,
 *   ?? 0, ?? ""); si Appwrite exigiera required y llegara undefined, tiraría
 *   error y envenenaría la escritura — el patrón del bug #2 de DEBUGGING_SYNC.
 * - due_date queda string (dd/MM/yyyy), NO datetime: parseTaskDate lo espera así.
 * - subtasks/items/data son string con JSON serializado (Appwrite no tiene jsonb).
 */
import { readFileSync } from "node:fs";

// ─── Env ──────────────────────────────────────────────────────────────────────
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

const ENDPOINT = process.env.APPWRITE_ENDPOINT;
const PROJECT = process.env.APPWRITE_PROJECT_ID;
const KEY = process.env.APPWRITE_API_KEY;
const DB = process.env.APPWRITE_DATABASE_ID || "main";

for (const [k, v] of Object.entries({ APPWRITE_ENDPOINT: ENDPOINT, APPWRITE_PROJECT_ID: PROJECT, APPWRITE_API_KEY: KEY })) {
  if (!v) throw new Error(`${k} no configurada en .env.local`);
}

// ─── HTTP ─────────────────────────────────────────────────────────────────────
async function api(method, path, body) {
  const res = await fetch(ENDPOINT + path, {
    method,
    headers: {
      "X-Appwrite-Project": PROJECT,
      "X-Appwrite-Key": KEY,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(json?.message ?? `HTTP ${res.status}`);
    err.status = res.status;
    err.type = json?.type;
    throw err;
  }
  return json;
}

// Appwrite devuelve 409 si ya existe: lo tratamos como éxito (idempotencia).
async function ensure(label, fn) {
  try {
    await fn();
    console.log(`  ✓ ${label}`);
  } catch (e) {
    if (e.status === 409) {
      console.log(`  = ${label} (ya existía)`);
      return;
    }
    console.log(`  ✗ ${label} — ${e.message}`);
    throw e;
  }
}

// Los atributos se crean de forma asíncrona; el índice falla si el atributo
// todavía está en `processing`. Esperamos a que queden `available`.
async function waitAttributes(collectionId) {
  for (let i = 0; i < 40; i++) {
    const { attributes } = await api("GET", `/databases/${DB}/collections/${collectionId}/attributes`);
    const pending = attributes.filter((a) => a.status !== "available");
    if (pending.length === 0) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`atributos de ${collectionId} no quedaron disponibles a tiempo`);
}

// ─── Helpers de definición ────────────────────────────────────────────────────
const str = (key, size, opts = {}) => ({ kind: "string", key, size, required: false, ...opts });
const bool = (key, def = false) => ({ kind: "boolean", key, required: false, default: def });
const int = (key, def = 0) => ({ kind: "integer", key, required: false, default: def });
const dt = (key) => ({ kind: "datetime", key, required: false });
const enumAttr = (key, elements, def) => ({ kind: "enum", key, elements, required: false, default: def });

/**
 * Permisos vacíos + documentSecurity false = deny-all para cualquier cliente.
 * Equivale al harden-rls.sql de Supabase: la API key bypasea permisos y el
 * filtrado por user_id lo hace el código del endpoint.
 */
const COLLECTIONS = [
  {
    id: "users",
    name: "users",
    attributes: [str("email", 320), str("password_hash", 255), dt("created_at")],
    indexes: [{ key: "email_unique", type: "unique", attributes: ["email"] }],
  },
  {
    id: "user_settings",
    name: "user_settings",
    // $id == user_id, para leer con getDocument sin query.
    // sync_version / sync_writing: versionado de escritura. Appwrite no tiene
    // transacciones, así que un POST de tasks escribe N documentos sueltos y la
    // base queda genuinamente a medias durante segundos. Un GET que caiga ahí
    // traería datos reales pero incompletos — peor que datos viejos, porque el
    // cliente los aplicaría y el siguiente flush BORRARÍA lo que "falta"
    // (episodio 3 de DEBUGGING_SYNC.md, pero por diseño en vez de por carrera).
    // Con esto el lector detecta la lectura sucia y la descarta.
    attributes: [
      str("user_id", 36), bool("dark_mode"), str("accent", 32), str("density", 32), dt("updated_at"),
      int("sync_version"), bool("sync_writing"),
      // "+ al Analizador" también descarga el JSON del día, como copia propia.
      // Default true: es una protección, se apaga a mano si molesta.
      bool("analyzer_download", true),
    ],
    indexes: [{ key: "user_id_unique", type: "unique", attributes: ["user_id"] }],
  },
  {
    id: "categories",
    name: "categories",
    attributes: [str("user_id", 36), str("name", 100), dt("created_at")],
    indexes: [{ key: "user_name_unique", type: "unique", attributes: ["user_id", "name"] }],
  },
  {
    id: "event_kinds",
    name: "event_kinds",
    // Los tipos de evento del usuario (Fijo, Rutina, Clase de yoga...). Antes
    // eran cinco valores fijos en un enum de la base: agregar uno era migrar
    // el schema, y renombrar "Social" a "Juntadas" era imposible.
    //
    // Modelado como `categories`: una fila por tipo, con su color. `kind_order`
    // guarda el orden en que se muestran — el mismo criterio que
    // `tasks.task_order`, porque el orden lo decide el usuario y no la fecha en
    // que lo creo.
    attributes: [
      str("user_id", 36),
      str("name", 60),
      // Hex "#RRGGBB". El relleno traslucido del bloque se deriva de aca al
      // dibujar, no se guarda: serian dos copias del mismo dato.
      str("color", 9),
      int("kind_order"),
      dt("created_at"),
    ],
    indexes: [
      { key: "user_order", type: "key", attributes: ["user_id", "kind_order"], orders: ["ASC", "ASC"] },
      { key: "user_name_unique", type: "unique", attributes: ["user_id", "name"] },
    ],
  },
  {
    id: "tasks",
    name: "tasks",
    attributes: [
      str("user_id", 36),
      str("text", 1000),
      bool("completed"),
      bool("failed"),
      str("category", 100),
      enumAttr("priority", ["critica", "alta", "media", "baja"], "media"),
      str("due_date", 20), // dd/MM/yyyy como texto — NO datetime
      str("notes", 5000),
      str("list_type", 20),
      int("estimated_time"),
      int("actual_time"),
      // "limit" | "target". String y no enum: un valor desconocido (dato viejo,
      // backup) tiene que poder escribirse igual, si no un solo registro raro
      // rompe el batch entero (bug #2). El cliente lo degrada a "limit".
      str("time_mode", 10),
      bool("time_tracking"),
      dt("time_start"),
      str("subtasks", 100000), // JSON serializado
      int("task_order"),
      bool("expanded"),
      dt("created_at"),
      dt("completed_at"),
    ],
    indexes: [
      // El que evita full scan en el GET ordenado.
      { key: "user_order", type: "key", attributes: ["user_id", "task_order"], orders: ["ASC", "ASC"] },
      { key: "user_id_idx", type: "key", attributes: ["user_id"], orders: ["ASC"] },
      { key: "user_list", type: "key", attributes: ["user_id", "list_type"], orders: ["ASC", "ASC"] },
    ],
  },
  {
    id: "checklists",
    name: "checklists",
    attributes: [
      str("user_id", 36),
      str("title", 500),
      str("description", 2000),
      str("color", 32),
      str("items", 100000), // JSON serializado
      dt("created_at"),
      dt("updated_at"),
    ],
    indexes: [{ key: "user_id_idx", type: "key", attributes: ["user_id"], orders: ["ASC"] }],
  },
  {
    id: "events",
    name: "events",
    // Agenda semanal. El tiempo se guarda en MINUTOS DESDE MEDIANOCHE (int),
    // no como datetime: la agenda es una grilla de dia, y un evento de 13:17 a
    // 16:49 se dibuja con aritmetica de minutos (ver features/events/utils/
    // eventTime.ts). Guardar un timestamp obligaria a convertir zona horaria en
    // cada render para volver al mismo numero.
    // `date` es yyyy-MM-dd LOCAL — string, no datetime, por la misma razon que
    // tasks.due_date: el dia que ve el usuario no se recalcula desde UTC.
    attributes: [
      str("user_id", 36),
      str("title", 300),
      str("date", 10), // yyyy-MM-dd
      int("start_minutes"), // 0..1439
      int("duration"), // minutos, >= 1
      // `kind` es el ID de un documento de `event_kinds`, no un enum: los tipos
      // los edita el usuario (sumar, renombrar, borrar) y un enum obligaria a
      // migrar el schema cada vez que agrega uno. Un kind que ya no existe
      // degrada al primer tipo del usuario al dibujar, nunca rompe.
      str("kind", 36),
      str("notes", 2000),
      // Repeticion: UNA regla, no N copias. Un evento semanal se guarda una sola
      // vez y la agenda lo expande al dibujar (features/events/utils/
      // eventRecurrence.ts). Materializar las apariciones seria el mismo dato en
      // N lugares y convertiria cada edicion en N escrituras.
      enumAttr("repeat", ["none", "weekly"], "none"),
      // Cada cuantas semanas cae: 1 = todas, 2 = de por medio, 3 = cada tres.
      // Default 1 para que un documento viejo (sin el atributo) se lea como
      // "todas las semanas", que es como venia comportandose.
      int("repeat_every", 1),
      str("repeat_until", 10), // yyyy-MM-dd, "" = para siempre
      // default true: los eventos cargados antes de la repeticion no traen el
      // campo y tienen que seguir viendose.
      bool("active", true),
      // Minutos de antelacion del aviso. 0 = sin aviso (el default: nadie
      // quiere que una agenda vieja empiece a sonar sola tras la migracion).
      int("remind_before", 0),
      dt("created_at"),
      dt("updated_at"),
    ],
    indexes: [
      // El GET de la agenda filtra por user_id + rango de fechas.
      { key: "user_date", type: "key", attributes: ["user_id", "date"], orders: ["ASC", "ASC"] },
      { key: "user_id_idx", type: "key", attributes: ["user_id"], orders: ["ASC"] },
    ],
  },
  {
    id: "push_subscriptions",
    name: "push_subscriptions",
    // Un dispositivo suscrito a notificaciones. El navegador entrega un
    // endpoint unico por dispositivo+navegador; ese endpoint ES la direccion a
    // la que se manda el push.
    //
    // `endpoint` puede ser largo (FCM y Mozilla generan URLs de 300+ chars).
    // Se guarda entero: truncarlo lo vuelve inservible en silencio.
    attributes: [
      str("user_id", 36),
      str("endpoint", 1000),
      // SHA-256 del endpoint, en hex. Existe SOLO para poder indexarlo: un
      // indice unico no puede pasar de 767 bytes y el endpoint llega a 1000.
      // Truncar el endpoint no es opcion (queda inservible y en silencio), asi
      // que se indexa el hash y el endpoint se guarda entero al lado.
      str("endpoint_hash", 64),
      // Claves de cifrado del navegador. Sin estas dos el push no se puede
      // firmar y el servidor de push lo rechaza.
      str("p256dh", 200),
      str("auth", 100),
      // Para que el usuario reconozca de que aparato es cuando haya varios.
      str("label", 120),
      dt("created_at"),
      // Ultima vez que se uso con exito. Sirve para limpiar los muertos.
      dt("last_seen"),
    ],
    indexes: [
      { key: "user_id_idx", type: "key", attributes: ["user_id"], orders: ["ASC"] },
      // El endpoint identifica al dispositivo: re-suscribirse tiene que
      // ACTUALIZAR, no duplicar, o cada visita agregaria una fila y el usuario
      // recibiria el mismo aviso N veces.
      { key: "endpoint_hash_unique", type: "unique", attributes: ["endpoint_hash"] },
    ],
  },
  {
    id: "event_reminders_sent",
    name: "event_reminders_sent",
    // Marca de "este aviso ya salio". El disparador corre cada pocos minutos,
    // asi que el mismo evento cae en la ventana varias veces seguidas; sin
    // esta marca el usuario recibiria el mismo aviso una y otra vez.
    //
    // La marca es por APARICION, no por evento: una clase semanal tiene que
    // avisar todas las semanas. Por eso la clave lleva la fecha.
    // `$id` = `${eventId}_${fecha}` — deterministico, asi que crear dos veces
    // el mismo aviso choca contra el id en vez de duplicarse.
    attributes: [
      str("user_id", 36),
      str("event_id", 36),
      str("occurrence_date", 10), // yyyy-MM-dd LOCAL de la aparicion avisada
      dt("sent_at"),
    ],
    indexes: [
      { key: "user_id_idx", type: "key", attributes: ["user_id"], orders: ["ASC"] },
      // Para borrar los viejos sin escanear todo.
      { key: "sent_at_idx", type: "key", attributes: ["sent_at"], orders: ["ASC"] },
    ],
  },
  {
    id: "user_lists",
    name: "user_lists",
    attributes: [str("user_id", 36), int("list_index"), str("name", 100)],
    indexes: [{ key: "user_index_unique", type: "unique", attributes: ["user_id", "list_index"] }],
  },
  {
    id: "analyzer_history",
    name: "analyzer_history",
    // OJO: id era bigint autoincremental en Postgres, acá es $id string.
    attributes: [
      str("user_id", 36),
      str("fecha_archivo", 20),
      dt("fecha_subida"),
      str("data", 1000000), // JSON serializado
    ],
    indexes: [{ key: "user_fecha_unique", type: "unique", attributes: ["user_id", "fecha_archivo"] }],
  },
];

// ─── Creación de atributos ────────────────────────────────────────────────────
function createAttribute(collectionId, a) {
  const base = `/databases/${DB}/collections/${collectionId}/attributes`;
  switch (a.kind) {
    case "string":
      return api("POST", `${base}/string`, { key: a.key, size: a.size, required: a.required, default: a.default ?? null });
    case "boolean":
      return api("POST", `${base}/boolean`, { key: a.key, required: a.required, default: a.default ?? null });
    case "integer":
      return api("POST", `${base}/integer`, { key: a.key, required: a.required, default: a.default ?? null });
    case "datetime":
      return api("POST", `${base}/datetime`, { key: a.key, required: a.required, default: a.default ?? null });
    case "enum":
      return api("POST", `${base}/enum`, { key: a.key, elements: a.elements, required: a.required, default: a.default ?? null });
    default:
      throw new Error(`tipo desconocido: ${a.kind}`);
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\nDatabase "${DB}"`);
  // Si ya existe, el plan free responde "maximum number of databases reached"
  // en vez de 409 — chequeamos existencia antes de intentar crearla.
  const existing = await api("GET", `/databases/${DB}`).catch((e) => {
    if (e.status === 404) return null;
    throw e;
  });
  if (existing) {
    console.log(`  = database ${DB} (ya existía)`);
  } else {
    await ensure(`database ${DB}`, () => api("POST", "/databases", { databaseId: DB, name: "main" }));
  }

  for (const col of COLLECTIONS) {
    console.log(`\nColección "${col.id}"`);
    await ensure(`colección ${col.id}`, () =>
      api("POST", `/databases/${DB}/collections`, {
        collectionId: col.id,
        name: col.name,
        permissions: [], // deny-all
        documentSecurity: false,
      })
    );

    for (const a of col.attributes) {
      await ensure(`attr ${a.key} (${a.kind})`, () => createAttribute(col.id, a));
    }

    await waitAttributes(col.id);

    for (const idx of col.indexes) {
      await ensure(`index ${idx.key} (${idx.type})`, () =>
        api("POST", `/databases/${DB}/collections/${col.id}/indexes`, {
          key: idx.key,
          type: idx.type,
          attributes: idx.attributes,
          orders: idx.orders ?? idx.attributes.map(() => "ASC"),
        })
      );
    }
  }

  console.log("\nSchema creado.\n");
}

main().catch((e) => {
  console.error("\nFALLÓ:", e.message);
  process.exit(1);
});
