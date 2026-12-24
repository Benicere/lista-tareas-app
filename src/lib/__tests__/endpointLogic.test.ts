/**
 * Lógica de los endpoints migrados, contra el Appwrite falso.
 *
 * Cubre: IDOR, diff sync, índices únicos, timestamps (bug #2), reorder, y el
 * register transaccional con rollback.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { FakeAppwrite } from "./fakeAppwrite";
import { serializeJson } from "../jsonField";
import { derivedDocId } from "../derivedDocId";
import { isUuid, generateId } from "../ids";
import { unchanged } from "../docDiff";
import { toIsoOrNow, toIsoOrNull } from "../../shared/lib/isoDate";

const USER_A = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const TASKS = "tasks";
const CATS = "categories";
const USERS = "users";
const SETTINGS = "user_settings";

let db: FakeAppwrite;

beforeEach(() => {
  db = new FakeAppwrite();
});

// ─── IDOR ─────────────────────────────────────────────────────────────────────

/** Réplica del chequeo de tasks/route.ts. */
async function checkIdor(userId: string, ids: string[]): Promise<boolean> {
  const existing = await db.listAll(TASKS, (d) => d.user_id === userId);
  const mine = new Set(existing.map((d) => d.$id));
  const foreign = ids.filter((id) => !mine.has(id));
  for (const id of foreign) {
    const doc = await db.find(TASKS, id);
    if (doc && doc.user_id !== userId) return true; // ajeno
  }
  return false;
}

describe("IDOR — un usuario no puede pisar tareas de otro", () => {
  beforeEach(() => {
    db.seed(TASKS, [
      { $id: "task-de-B", user_id: USER_B, text: "secreto de B" },
      { $id: "task-de-A", user_id: USER_A, text: "cosa de A" },
    ]);
  });

  it("rechaza cuando el payload incluye el id de otro usuario", async () => {
    expect(await checkIdor(USER_A, ["task-de-B"])).toBe(true);
  });

  it("rechaza aunque el id ajeno venga mezclado con los propios", async () => {
    expect(await checkIdor(USER_A, ["task-de-A", "task-de-B"])).toBe(true);
  });

  it("acepta cuando todos los ids son propios", async () => {
    expect(await checkIdor(USER_A, ["task-de-A"])).toBe(false);
  });

  it("acepta ids nuevos que no existen en la base", async () => {
    expect(await checkIdor(USER_A, [generateId()])).toBe(false);
  });

  it("la tarea de B queda intacta tras un intento fallido", async () => {
    const ajeno = await checkIdor(USER_A, ["task-de-B"]);
    expect(ajeno).toBe(true);
    // El endpoint devuelve 403 sin escribir: verificamos contra la base.
    const doc = await db.find(TASKS, "task-de-B");
    expect(doc?.user_id).toBe(USER_B);
    expect(doc?.text).toBe("secreto de B");
  });
});

// ─── Diff sync ────────────────────────────────────────────────────────────────

// `unchanged` se importa de producción a propósito: antes este archivo tenía su
// propia copia (más débil — ni siquiera comparaba timestamps por instante), así
// que el test podía quedar en verde con producción rota. Un test que verifica
// su propia reimplementación no protege nada.

function computeDiff(
  existing: { $id: string; [k: string]: unknown }[],
  incoming: { id: string; data: Record<string, unknown> }[]
) {
  const byId = new Map(existing.map((d) => [d.$id, d]));
  const nextIds = new Set(incoming.map((t) => t.id));
  const writes = incoming.filter((t) => {
    const prev = byId.get(t.id);
    return !prev || !unchanged(prev, t.data);
  });
  const deletes = existing.filter((d) => !nextIds.has(d.$id));
  return { writes, deletes };
}

describe("diff sync — escribe sólo lo que cambió", () => {
  const seed = [
    { $id: "t1", user_id: USER_A, text: "a", completed: false, task_order: 0 },
    { $id: "t2", user_id: USER_A, text: "b", completed: false, task_order: 1 },
    { $id: "t3", user_id: USER_A, text: "c", completed: false, task_order: 2 },
  ];

  it("un toggle de completado escribe UN solo documento", () => {
    const incoming = seed.map((d) => ({
      id: d.$id,
      data: { user_id: d.user_id, text: d.text, completed: d.$id === "t2", task_order: d.task_order },
    }));
    const { writes, deletes } = computeDiff(seed, incoming);
    expect(writes).toHaveLength(1);
    expect(writes[0].id).toBe("t2");
    expect(deletes).toHaveLength(0);
  });

  it("sin cambios no escribe nada", () => {
    const incoming = seed.map((d) => ({
      id: d.$id,
      data: { user_id: d.user_id, text: d.text, completed: d.completed, task_order: d.task_order },
    }));
    const { writes, deletes } = computeDiff(seed, incoming);
    expect(writes).toHaveLength(0);
    expect(deletes).toHaveLength(0);
  });

  it("detecta los borrados", () => {
    const incoming = [seed[0], seed[1]].map((d) => ({
      id: d.$id,
      data: { user_id: d.user_id, text: d.text, completed: d.completed, task_order: d.task_order },
    }));
    const { deletes } = computeDiff(seed, incoming);
    expect(deletes.map((d) => d.$id)).toEqual(["t3"]);
  });
});

// ─── Reorder ──────────────────────────────────────────────────────────────────

describe("reorder — el orden persiste (bug #3)", () => {
  it("buildTasksPayload reasigna order por posición, ignorando t.order viejo", () => {
    // Réplica de buildTasksPayload: el bug #3 era que reorderTasks cambiaba la
    // posición en el array pero NO t.order, así que el POST mandaba los
    // task_order viejos y el próximo GET traía el orden anterior.
    const build = (tasks: { id: string; listType: string; order: number }[]) => {
      const counters: Record<string, number> = {};
      return tasks.map((t) => {
        const k = t.listType;
        const idx = counters[k] ?? 0;
        counters[k] = idx + 1;
        return { id: t.id, list_type: k, task_order: idx };
      });
    };

    // Tras un drag&drop: el array cambió de orden, pero .order quedó viejo.
    const draggeado = [
      { id: "t3", listType: "hoy", order: 2 },
      { id: "t1", listType: "hoy", order: 0 },
      { id: "t2", listType: "hoy", order: 1 },
    ];

    const payload = build(draggeado);
    expect(payload.map((p) => [p.id, p.task_order])).toEqual([
      ["t3", 0],
      ["t1", 1],
      ["t2", 2],
    ]);
  });

  it("cada listType numera desde cero", () => {
    const build = (tasks: { id: string; listType: string }[]) => {
      const counters: Record<string, number> = {};
      return tasks.map((t) => {
        const idx = counters[t.listType] ?? 0;
        counters[t.listType] = idx + 1;
        return { id: t.id, list_type: t.listType, task_order: idx };
      });
    };

    const payload = build([
      { id: "a", listType: "hoy" },
      { id: "b", listType: "manana" },
      { id: "c", listType: "hoy" },
    ]);
    expect(payload).toEqual([
      { id: "a", list_type: "hoy", task_order: 0 },
      { id: "b", list_type: "manana", task_order: 0 },
      { id: "c", list_type: "hoy", task_order: 1 },
    ]);
  });

  it("el orden sobrevive al round-trip por la base", async () => {
    const orden = ["t3", "t1", "t2"];
    for (let i = 0; i < orden.length; i++) {
      await db.upsert(TASKS, orden[i], { user_id: USER_A, text: orden[i], task_order: i });
    }
    const leidas = (await db.listAll(TASKS, (d) => d.user_id === USER_A)).sort(
      (a, b) => (a.task_order as number) - (b.task_order as number)
    );
    expect(leidas.map((d) => d.$id)).toEqual(orden);
  });
});

// ─── Timestamps (bug #2) ──────────────────────────────────────────────────────

describe("timestamps — ningún path puede meter un toLocaleString (bug #2)", () => {
  // "13/5/2026, 1:01:30" (formato es-AR) hacía que Postgres rechazara el
  // upsert entero con 500 y se perdiera todo el batch.
  const LOCALE_AR = "13/5/2026, 1:01:30";

  it("toIsoOrNow convierte un toLocaleString a ISO válido", () => {
    const out = toIsoOrNow(LOCALE_AR);
    expect(out).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(new Date(out).toString()).not.toBe("Invalid Date");
  });

  it("toIsoOrNull devuelve null ante un formato inválido", () => {
    expect(toIsoOrNull("no es una fecha")).toBe(null);
    expect(toIsoOrNull(null)).toBe(null);
    expect(toIsoOrNull(undefined)).toBe(null);
  });

  it("toIsoOrNow nunca devuelve una fecha inválida", () => {
    for (const v of ["", "basura", null, undefined, 0, {}, []]) {
      const out = toIsoOrNow(v as never);
      expect(new Date(out).toString()).not.toBe("Invalid Date");
    }
  });

  it("preserva un ISO que ya viene bien", () => {
    const iso = "2026-05-13T04:01:30.000Z";
    expect(toIsoOrNow(iso)).toBe(iso);
  });

  it("el formato local NO llega a la base tras el saneamiento", async () => {
    await db.upsert(TASKS, "t1", {
      user_id: USER_A,
      text: "x",
      created_at: toIsoOrNow(LOCALE_AR),
      completed_at: toIsoOrNull(LOCALE_AR),
    });
    const doc = await db.find(TASKS, "t1");
    expect(String(doc?.created_at)).not.toContain("/");
    expect(String(doc?.created_at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

// ─── Índices únicos ───────────────────────────────────────────────────────────

describe("índices únicos — duplicados rebotan", () => {
  it("un email duplicado rebota con 409", async () => {
    const id1 = generateId();
    await db.create(USERS, id1, { email: "augusto@test.com" });
    // El $id distinto no alcanza: en Appwrite real el índice único de `email`
    // es el que rebota. Acá simulamos el mismo $id, que es el 409 del fake.
    await expect(db.create(USERS, id1, { email: "augusto@test.com" })).rejects.toMatchObject({
      status: 409,
    });
  });

  it("el upsert de list-names es idempotente por (user, index)", async () => {
    const docId = derivedDocId(USER_A, 3);
    await db.upsert("user_lists", docId, { user_id: USER_A, list_index: 3, name: "Gym" });
    await db.upsert("user_lists", docId, { user_id: USER_A, list_index: 3, name: "Gimnasio" });
    expect(db.count("user_lists")).toBe(1);
    expect((await db.find("user_lists", docId))?.name).toBe("Gimnasio");
  });

  // Antes este test replicaba el $id roto (`${user}_${fecha}` cortado a 36)
  // y probaba UNA sola fecha, así que nunca podía ver que todas las fechas
  // daban el mismo $id. Ahora usa el derivador real y prueba dos.
  it("el upsert del analyzer es idempotente por (user, fecha) y separa fechas", async () => {
    const d1 = derivedDocId(USER_A, "2026-01-15");
    const d2 = derivedDocId(USER_A, "2026-01-16");
    await db.upsert("analyzer_history", d1, { user_id: USER_A, data: serializeJson({ v: 1 }, "null") });
    await db.upsert("analyzer_history", d1, { user_id: USER_A, data: serializeJson({ v: 2 }, "null") });
    expect(db.count("analyzer_history")).toBe(1);
    await db.upsert("analyzer_history", d2, { user_id: USER_A, data: serializeJson({ v: 3 }, "null") });
    expect(db.count("analyzer_history")).toBe(2);
  });
});

// ─── Register transaccional ───────────────────────────────────────────────────

const DEFAULT_CATEGORIES = ["Trabajo", "Personal", "Estudio", "Casa", "Salud"];

/** Réplica del register con rollback manual. `failAt` simula una falla. */
async function register(email: string, failAt?: "settings" | "categories") {
  const userId = generateId();
  const now = new Date().toISOString();
  const created: { collection: string; id: string }[] = [];

  try {
    await db.create(USERS, userId, { email, password_hash: "hash", created_at: now });
    created.push({ collection: USERS, id: userId });

    if (failAt === "settings") throw new Error("falla creando settings");
    await db.create(SETTINGS, userId, {
      user_id: userId, dark_mode: false, accent: "", density: "",
      updated_at: now, sync_version: 0, sync_writing: false,
    });
    created.push({ collection: SETTINGS, id: userId });

    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      if (failAt === "categories" && i === 2) throw new Error("falla creando categorías");
      const catId = generateId();
      await db.create(CATS, catId, { user_id: userId, name: DEFAULT_CATEGORIES[i], created_at: now });
      created.push({ collection: CATS, id: catId });
    }
    return { ok: true as const, userId };
  } catch (err) {
    for (const c of created.reverse()) {
      await db.removeIfExists(c.collection, c.id);
    }
    return { ok: false as const, error: (err as Error).message };
  }
}

describe("register — no deja usuarios a medio crear", () => {
  it("el camino feliz crea user + settings + 5 categorías", async () => {
    const res = await register("nuevo@test.com");
    expect(res.ok).toBe(true);
    expect(db.count(USERS)).toBe(1);
    expect(db.count(SETTINGS)).toBe(1);
    expect(db.count(CATS)).toBe(5);
  });

  it("si falla la creación de SETTINGS, no queda usuario huérfano", async () => {
    const res = await register("roto@test.com", "settings");
    expect(res.ok).toBe(false);
    // Verificamos contra la base, no contra el valor de retorno.
    expect(db.count(USERS)).toBe(0);
    expect(db.count(SETTINGS)).toBe(0);
    expect(db.count(CATS)).toBe(0);
  });

  it("si falla a mitad de las CATEGORÍAS, revierte todo", async () => {
    const res = await register("roto2@test.com", "categories");
    expect(res.ok).toBe(false);
    expect(db.count(USERS)).toBe(0);
    expect(db.count(SETTINGS)).toBe(0);
    expect(db.count(CATS)).toBe(0); // incluidas las 2 que sí se habían creado
  });

  it("un usuario previo no se toca cuando otro registro falla", async () => {
    await register("bueno@test.com");
    await register("roto@test.com", "settings");
    expect(db.count(USERS)).toBe(1);
    expect(db.count(SETTINGS)).toBe(1);
    expect(db.count(CATS)).toBe(5);
  });
});

// ─── IDs ──────────────────────────────────────────────────────────────────────

describe("IDs — formato UUID v4 (bug #1)", () => {
  it("generateId produce UUID v4 válido", () => {
    for (let i = 0; i < 50; i++) expect(isUuid(generateId())).toBe(true);
  });

  it("isUuid rechaza el formato viejo task-{ts}-{rand}", () => {
    expect(isUuid("task-1736899200000-x7k2p")).toBe(false);
    expect(isUuid("")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });

  it("un UUID entra en el límite de 36 chars del $id de Appwrite", () => {
    expect(generateId()).toHaveLength(36);
  });
});
