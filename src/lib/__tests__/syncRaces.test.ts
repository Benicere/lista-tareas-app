/**
 * Las tres ventanas del episodio 3 (docs/DEBUGGING_SYNC.md), contra el backend
 * nuevo.
 *
 * Con Postgres, un POST era una transacción: ningún GET veía estado
 * intermedio. Con Appwrite son N escrituras sueltas, así que la ventana pasó
 * de ser un instante a ser un RANGO de segundos donde la base está a medias.
 *
 * Un GET que caiga ahí trae datos REALES pero INCOMPLETOS. Si el cliente los
 * aplica, el siguiente flush BORRA del server lo que "faltaba" — que es
 * exactamente cómo se perdieron datos las tres veces anteriores.
 *
 * Estos tests verifican que el marcador de escritura (lib/syncVersion.ts)
 * detecte la lectura sucia en las tres ventanas.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { FakeAppwrite } from "./fakeAppwrite";

const USER = "user-1";
const SETTINGS = "user_settings";
const TASKS = "tasks";

let db: FakeAppwrite;

/** Réplica de syncVersion.ts sobre el fake (misma lógica, sin la red). */
async function readMarker(userId: string) {
  const doc = await db.find(SETTINGS, userId);
  if (!doc) return { version: 0, writing: false };
  return {
    version: typeof doc.sync_version === "number" ? doc.sync_version : 0,
    writing: doc.sync_writing === true,
  };
}

async function withWriteMarker<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = await readMarker(userId);
  await db.update(SETTINGS, userId, { sync_writing: true });
  try {
    return await fn();
  } finally {
    await db.update(SETTINGS, userId, {
      sync_writing: false,
      sync_version: prev.version + 1,
    });
  }
}

async function withReadMarker<T>(userId: string, fn: () => Promise<T>) {
  const before = await readMarker(userId);
  const data = await fn();
  const after = await readMarker(userId);
  const partial = before.writing || after.writing || before.version !== after.version;
  return { data, version: after.version, partial };
}

/** Simula POST /api/tasks: escribe N documentos, uno por uno. */
async function postTasks(userId: string, tasks: { $id: string; text: string }[]) {
  return withWriteMarker(userId, async () => {
    const existing = await db.listAll(TASKS, (d) => d.user_id === userId);
    const nextIds = new Set(tasks.map((t) => t.$id));
    for (const t of tasks) {
      await db.upsert(TASKS, t.$id, { user_id: userId, text: t.text });
    }
    for (const d of existing) {
      if (!nextIds.has(d.$id)) await db.removeIfExists(TASKS, d.$id);
    }
  });
}

/** Simula GET /api/tasks. */
async function getTasks(userId: string) {
  return withReadMarker(userId, () => db.listAll(TASKS, (d) => d.user_id === userId));
}

beforeEach(() => {
  db = new FakeAppwrite();
  db.seed(SETTINGS, [{ $id: USER, user_id: USER, sync_version: 0, sync_writing: false }]);
});

describe("ventana 1 — GET ANTES de un POST", () => {
  it("la lectura es limpia y trae el estado previo", async () => {
    db.seed(TASKS, [{ $id: "t1", user_id: USER, text: "vieja" }]);

    const read = await getTasks(USER);
    await postTasks(USER, [{ $id: "t1", text: "vieja" }, { $id: "t2", text: "nueva" }]);

    expect(read.partial).toBe(false);
    expect(read.data).toHaveLength(1);
  });
});

describe("ventana 2 — GET DESPUÉS de un POST", () => {
  it("la lectura es limpia y ve todo lo escrito", async () => {
    await postTasks(USER, [{ $id: "t1", text: "a" }, { $id: "t2", text: "b" }]);
    const read = await getTasks(USER);

    expect(read.partial).toBe(false);
    expect(read.data).toHaveLength(2);
  });

  it("la versión sube con cada POST", async () => {
    const v0 = (await readMarker(USER)).version;
    await postTasks(USER, [{ $id: "t1", text: "a" }]);
    const v1 = (await readMarker(USER)).version;
    await postTasks(USER, [{ $id: "t1", text: "a" }, { $id: "t2", text: "b" }]);
    const v2 = (await readMarker(USER)).version;

    expect(v1).toBe(v0 + 1);
    expect(v2).toBe(v1 + 1);
  });
});

describe("ventana 3 — GET DURANTE un POST (la que más preocupa)", () => {
  it("la base QUEDA a medias: el GET ve datos incompletos", async () => {
    // Sin el marcador, esta lectura pasaría por buena. Demostramos primero que
    // el peligro es real y no teórico.
    //
    // Sondeamos hasta encontrar el estado intermedio en lugar de apostar a un
    // sleep fijo: el POST hace escrituras de overhead (marcador, listAll) antes
    // de tocar las tareas, así que un timing fijo es frágil.
    db.writeLatency = 5;

    const post = postTasks(USER, [
      { $id: "t1", text: "a" },
      { $id: "t2", text: "b" },
      { $id: "t3", text: "c" },
    ]);

    let crudo: unknown[] = [];
    let vioEstadoIntermedio = false;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2));
      crudo = await db.listAll(TASKS, (d) => d.user_id === USER);
      if (crudo.length > 0 && crudo.length < 3) {
        vioEstadoIntermedio = true;
        break;
      }
    }
    await post;

    const final = await db.listAll(TASKS, (d) => d.user_id === USER);
    // La base estuvo genuinamente a medias: ni vacía ni completa.
    expect(vioEstadoIntermedio).toBe(true);
    expect(crudo.length).toBeLessThan(final.length);
    expect(final).toHaveLength(3);
  });

  it("el marcador DETECTA la lectura sucia (partial: true)", async () => {
    db.writeLatency = 5;

    const post = postTasks(USER, [
      { $id: "t1", text: "a" },
      { $id: "t2", text: "b" },
      { $id: "t3", text: "c" },
    ]);

    // Leemos apenas la base está a medias (ni vacía ni completa), no a un
    // tiempo fijo: así el test no depende de la velocidad de la máquina.
    let read = await getTasks(USER);
    for (let i = 0; i < 60; i++) {
      const n = (await db.listAll(TASKS, (d) => d.user_id === USER)).length;
      if (n > 0 && n < 3) {
        read = await getTasks(USER);
        break;
      }
      await new Promise((r) => setTimeout(r, 2));
    }
    await post;

    expect(read.partial).toBe(true);
  });

  it("tras terminar el POST, la lectura vuelve a ser limpia y completa", async () => {
    db.writeLatency = 3;
    await postTasks(USER, [{ $id: "t1", text: "a" }, { $id: "t2", text: "b" }]);

    const read = await getTasks(USER);
    expect(read.partial).toBe(false);
    expect(read.data).toHaveLength(2);
  });

  it("detecta la sucia aunque el GET empiece justo cuando el POST termina", async () => {
    // Caso borde: el GET arranca con writing=false pero el POST bumpea la
    // versión mientras el GET lee. El chequeo de versión lo atrapa.
    db.writeLatency = 2;
    const post = postTasks(USER, [{ $id: "t1", text: "a" }, { $id: "t2", text: "b" }]);
    await new Promise((r) => setTimeout(r, 4));
    const read = await getTasks(USER);
    await post;
    expect(read.partial).toBe(true);
  });
});

describe("el escenario de pérdida de datos (multi-pestaña)", () => {
  it("una pestaña que NO escribe detecta igual la lectura sucia", async () => {
    // Este es el caso que los 4 guards del cliente NO cubren: en la pestaña
    // lectora, postsInFlight y postCounter están en CERO, porque quien escribe
    // es la otra pestaña. Sin el marcador server-side, aplicaría la lista
    // incompleta y su próximo flush borraría del server lo que "falta".
    db.seed(TASKS, [
      { $id: "t1", user_id: USER, text: "a" },
      { $id: "t2", user_id: USER, text: "b" },
      { $id: "t3", user_id: USER, text: "c" },
    ]);
    db.writeLatency = 5;

    // Pestaña A: agrega una cuarta tarea.
    const pestanaA = postTasks(USER, [
      { $id: "t1", text: "a" },
      { $id: "t2", text: "b" },
      { $id: "t3", text: "c" },
      { $id: "t4", text: "d" },
    ]);

    // Pestaña B (sin contadores propios): lee mientras A escribe.
    let pestanaB = await getTasks(USER);
    for (let i = 0; i < 60; i++) {
      if ((await readMarker(USER)).writing) {
        pestanaB = await getTasks(USER);
        break;
      }
      await new Promise((r) => setTimeout(r, 2));
    }

    await pestanaA;

    expect(pestanaB.partial).toBe(true); // descarta en vez de aplicar

    // La base terminó completa: no se perdió nada.
    const final = await db.listAll(TASKS, (d) => d.user_id === USER);
    expect(final).toHaveLength(4);
  });
});

describe("el marcador se libera aunque la escritura falle", () => {
  it("sync_writing vuelve a false si la escritura explota a mitad", async () => {
    // Si el marcador quedara trabado en true, TODOS los GETs futuros se
    // descartarían y la app se congelaría mostrando estado viejo — peor que
    // la ventana que tapa.
    await expect(
      withWriteMarker(USER, async () => {
        await db.upsert(TASKS, "t1", { user_id: USER, text: "a" });
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    const marker = await readMarker(USER);
    expect(marker.writing).toBe(false);
    expect(marker.version).toBe(1); // la base cambió, la versión sube igual

    const read = await getTasks(USER);
    expect(read.partial).toBe(false); // los GETs siguientes funcionan
  });
});
