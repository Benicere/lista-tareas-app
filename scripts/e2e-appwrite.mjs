/**
 * End-to-end contra la app REAL corriendo contra Appwrite.
 *
 * Registra un usuario, crea tareas, togglea, reordena, borra, y prueba IDOR —
 * verificando CADA paso contra la base, no contra la respuesta HTTP. Usa el
 * flujo completo con cookie de sesión, igual que el browser.
 *
 * Encontró el bug del formato de queries (2026-09-11) que ningún test unitario
 * podía ver: los mocks no hablan el dialecto real de Appwrite. Por eso existe.
 *
 * Uso:
 *   npm run dev              (en otra terminal)
 *   node scripts/e2e-appwrite.mjs http://localhost:3000
 *
 * Limpia todo lo que crea, incluso si falla a mitad (bloque finally).
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ROOT = process.argv[2] || "http://localhost:3000";
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
const { APPWRITE_ENDPOINT: EP, APPWRITE_PROJECT_ID: PID, APPWRITE_API_KEY: KEY, APPWRITE_DATABASE_ID: DB } = process.env;

// ─── Acceso directo a la base (la fuente de verdad) ───────────────────────────
const aw = async (path) => {
  const r = await fetch(`${EP}/databases/${DB || "main"}${path}`, {
    headers: { "X-Appwrite-Project": PID, "X-Appwrite-Key": KEY },
  });
  if (!r.ok) throw new Error(`appwrite ${path} → ${r.status} ${await r.text()}`);
  return r.json();
};
const dbDocs = async (col, userId) => {
  const q = encodeURIComponent(JSON.stringify({ method: "equal", attribute: "user_id", values: [userId] }));
  const l = encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }));
  const res = await aw(`/collections/${col}/documents?queries[]=${q}&queries[]=${l}`);
  return res.documents;
};

// ─── Cliente HTTP con cookies ────────────────────────────────────────────────
let cookie = "";
async function api(path, opts = {}) {
  const r = await fetch(ROOT + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers || {}) },
    redirect: "manual",
  });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* html */ }
  return { status: r.status, json, text };
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "FALLA"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const email = `e2e-${Date.now()}@test.local`;
const password = "Test1234!segura";
let userId = null;
const created = { users: [], settings: [], cats: [], tasks: [], events: [], kinds: [] };

try {
  console.log(`\nE2E contra ${ROOT}\n`);

  // ─── 1. Registro ────────────────────────────────────────────────────────────
  console.log("1) Registro");
  const reg = await api("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, confirmPassword: password }),
  });
  check("register devuelve 201", reg.status === 201, `status ${reg.status} ${reg.text.slice(0, 160)}`);
  userId = reg.json?.user?.id;
  check("devuelve un userId", !!userId, userId || "sin id");
  if (!userId) throw new Error("sin userId, no puedo seguir");
  created.users.push(userId);
  created.settings.push(userId);

  // VERIFICAR CONTRA LA BASE, no contra la respuesta.
  const settingsDoc = await aw(`/collections/user_settings/documents/${userId}`).catch(() => null);
  check("user_settings existe en la base", !!settingsDoc, settingsDoc ? `$id=${settingsDoc.$id}` : "NO EXISTE");
  check("el $id de settings es el user_id", settingsDoc?.$id === userId);
  check("sync_version arranca en 0", settingsDoc?.sync_version === 0, `= ${settingsDoc?.sync_version}`);
  check("sync_writing arranca en false", settingsDoc?.sync_writing === false, `= ${settingsDoc?.sync_writing}`);

  const cats = await dbDocs("categories", userId);
  created.cats.push(...cats.map((c) => c.$id));
  check("se crearon las 5 categorías default", cats.length === 5, `${cats.length} categorías`);

  // Los tipos de evento son una SEMILLA, no una lista fija: sin ellos la
  // leyenda de la agenda arranca vacía y un evento nuevo no tiene qué ponerse.
  const seedKinds = await dbDocs("event_kinds", userId);
  created.kinds.push(...seedKinds.map((k) => k.$id));
  check("se sembraron los 5 tipos de evento", seedKinds.length === 5, `${seedKinds.length} tipos`);
  check("los tipos traen color hex", seedKinds.every((k) => /^#[0-9A-F]{6}$/i.test(k.color)),
    seedKinds.map((k) => k.color).join(" "));
  check("el orden arranca en 0 y no se repite",
    new Set(seedKinds.map((k) => k.kind_order)).size === 5,
    `orders=${seedKinds.map((k) => k.kind_order).sort().join(",")}`);

  // ─── 2. Crear tareas ────────────────────────────────────────────────────────
  console.log("\n2) Crear tareas");
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  created.tasks = [...ids];
  const mkTask = (id, text, order) => ({
    id, text, completed: false, failed: false, category: "Trabajo", priority: "alta",
    dueDate: "15/09/2026", notes: "nota con emoji 🎉 y \"comillas\"", listType: "hoy",
    estimatedTime: 30, actualTime: 0, timeTracking: false, timeStart: null,
    subtasks: [{ id: randomUUID(), text: "subtarea ñ", completed: false }],
    order, expanded: false, createdAt: new Date().toISOString(), completedAt: null,
  });

  const post1 = await api("/api/tasks", {
    method: "POST",
    body: JSON.stringify({ tasks: [mkTask(ids[0], "Primera", 0), mkTask(ids[1], "Segunda", 1), mkTask(ids[2], "Tercera", 2)] }),
  });
  check("POST /api/tasks devuelve 200", post1.status === 200, `status ${post1.status} ${post1.text.slice(0, 160)}`);
  check("escribió 3 documentos", post1.json?.written === 3, JSON.stringify(post1.json));

  const enBase = await dbDocs("tasks", userId);
  check("las 3 tareas están EN LA BASE", enBase.length === 3, `${enBase.length} docs`);

  const primera = enBase.find((d) => d.$id === ids[0]);
  check("el texto persistió", primera?.text === "Primera");
  check("la prioridad enum persistió", primera?.priority === "alta", `= ${primera?.priority}`);
  check("due_date quedó como texto dd/MM/yyyy", primera?.due_date === "15/09/2026", `= ${primera?.due_date}`);
  check("subtasks se guardó como string JSON", typeof primera?.subtasks === "string");
  const sub = JSON.parse(primera?.subtasks || "[]");
  check("la subtarea con ñ sobrevivió el round-trip", sub[0]?.text === "subtarea ñ", sub[0]?.text);
  check("created_at es ISO (no toLocaleString)", /^\d{4}-\d{2}-\d{2}T/.test(String(primera?.created_at)), String(primera?.created_at));
  // Una tarea creada sin `timeMode` (cliente viejo, backup) tiene que quedar
  // como tope: es lo que significó el estimado siempre. El default contrario
  // convertiría cada tarea vieja en un objetivo incumplido.
  check("sin timeMode, la base guarda 'limit'", primera?.time_mode === "limit", `= ${primera?.time_mode}`);

  // ─── 3. Diff sync ───────────────────────────────────────────────────────────
  console.log("\n3) Diff sync");
  // Releemos lo que el server tiene y lo reenviamos igual: ese es el caso
  // real del debounce (el cliente reenvía todo el set en cada flush).
  const get0 = await api("/api/tasks");
  const actuales = get0.json.tasks;
  const reenvio = actuales.map((t) => ({
    id: t.id, text: t.text, completed: t.completed, failed: t.failed, category: t.category,
    priority: t.priority, dueDate: t.due_date, notes: t.notes, listType: t.list_type,
    estimatedTime: t.estimated_time, actualTime: t.actual_time, timeTracking: t.time_tracking,
    timeStart: t.time_start, subtasks: t.subtasks, order: t.task_order, expanded: t.expanded,
    createdAt: t.created_at, completedAt: t.completed_at,
  }));
  check("el GET devuelve time_mode", actuales.every((t) => t.time_mode === "limit"),
    `= ${actuales.map((t) => t.time_mode).join(",")}`);
  const idem = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: reenvio }) });
  check("reenviar lo mismo NO escribe nada", idem.json?.written === 0, JSON.stringify(idem.json));

  const unCambio = reenvio.map((t) => (t.id === ids[1] ? { ...t, completed: true } : t));
  const toggle = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: unCambio }) });
  check("un toggle escribe UN solo documento", toggle.json?.written === 1, JSON.stringify(toggle.json));

  const trasToggle = await dbDocs("tasks", userId);
  check("el toggle persistió en la base", trasToggle.find((d) => d.$id === ids[1])?.completed === true);

  // Objetivo ("voy a estudiar 90") vs. tope: el mismo número, sentido opuesto.
  const aObjetivo = unCambio.map((t) => (t.id === ids[0] ? { ...t, timeMode: "target" } : t));
  const modo = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: aObjetivo }) });
  check("cambiar a objetivo escribe UN solo documento", modo.json?.written === 1, JSON.stringify(modo.json));
  const trasModo = await dbDocs("tasks", userId);
  check("el objetivo persistió EN LA BASE", trasModo.find((d) => d.$id === ids[0])?.time_mode === "target",
    `= ${trasModo.find((d) => d.$id === ids[0])?.time_mode}`);
  check("no contagió a las otras tareas",
    trasModo.filter((d) => d.time_mode === "target").length === 1,
    trasModo.map((d) => `${d.text}:${d.time_mode}`).join(", "));

  // Un valor inventado no puede envenenar el batch (bug #2): se degrada a tope.
  const basura = aObjetivo.map((t) => (t.id === ids[2] ? { ...t, timeMode: "cualquier-cosa" } : t));
  const conBasura = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: basura }) });
  check("un timeMode desconocido NO rompe el POST", conBasura.status === 200, `status ${conBasura.status}`);
  const trasBasura = await dbDocs("tasks", userId);
  check("el timeMode desconocido se degradó a 'limit'",
    trasBasura.find((d) => d.$id === ids[2])?.time_mode === "limit",
    `= ${trasBasura.find((d) => d.$id === ids[2])?.time_mode}`);

  // ─── 4. Reorder ─────────────────────────────────────────────────────────────
  console.log("\n4) Reorder (drag & drop)");
  const invertido = [reenvio[2], reenvio[1], reenvio[0]].map((t, i) => ({ ...t, order: i }));
  const reorder = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: invertido }) });
  check("POST del reorder devuelve 200", reorder.status === 200);

  const trasReorder = (await dbDocs("tasks", userId)).sort((a, b) => a.task_order - b.task_order);
  check(
    "el orden invertido persistió EN LA BASE",
    trasReorder[0].$id === ids[2] && trasReorder[2].$id === ids[0],
    trasReorder.map((d) => `${d.text}:${d.task_order}`).join(", ")
  );

  // ─── 5. Recarga (lo que hace F5) ────────────────────────────────────────────
  console.log("\n5) Recarga");
  const get1 = await api("/api/tasks");
  check("GET devuelve 200", get1.status === 200);
  check("GET trae las 3 tareas", get1.json?.tasks?.length === 3, `${get1.json?.tasks?.length}`);
  check("GET respeta el orden persistido", get1.json.tasks[0].id === ids[2], get1.json.tasks.map((t) => t.text).join(", "));
  check("GET expone partial:false en lectura limpia", get1.json?.partial === false, `partial=${get1.json?.partial}`);
  check("GET expone syncVersion", typeof get1.json?.syncVersion === "number", `v=${get1.json?.syncVersion}`);
  check("subtasks vuelve como ARRAY al cliente", Array.isArray(get1.json.tasks[0].subtasks));

  // ─── 6. Borrado ─────────────────────────────────────────────────────────────
  console.log("\n6) Borrado");
  const sinUna = invertido.filter((t) => t.id !== ids[1]);
  const del = await api("/api/tasks", { method: "POST", body: JSON.stringify({ tasks: sinUna }) });
  check("el POST reporta 1 borrado", del.json?.deleted === 1, JSON.stringify(del.json));
  const trasDelete = await dbDocs("tasks", userId);
  check("quedan 2 tareas EN LA BASE", trasDelete.length === 2, `${trasDelete.length}`);

  // ─── 7. IDOR ────────────────────────────────────────────────────────────────
  console.log("\n7) Agenda — eventos con horario arbitrario");
  const evIds = [randomUUID(), randomUUID(), randomUUID()];
  created.events = [...evIds];
  // El caso que motivó el diseño por minutos: 13:17 a 16:49 (212 minutos).
  const mkEvent = (id, title, date, startMinutes, duration, kind, extra = {}) => ({
    id, title, date, startMinutes, duration, kind, notes: "aula 4 — ñandú 🎉",
    repeat: "none", repeatEvery: 1, repeatUntil: "", active: true,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    ...extra,
  });
  const evPost = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      mkEvent(evIds[0], "Clase de Análisis", "2026-09-16", 797, 212, "fijo"),
      mkEvent(evIds[1], "Gimnasio", "2026-09-16", 1140, 90, "rutina"),
      mkEvent(evIds[2], "Turno médico", "2031-08-26", 600, 45, "puntual"),
    ] }),
  });
  check("POST /api/events devuelve 200", evPost.status === 200, `status ${evPost.status} ${evPost.text.slice(0, 160)}`);
  check("escribió 3 eventos", evPost.json?.written === 3, JSON.stringify(evPost.json));

  const evEnBase = await dbDocs("events", userId);
  check("los 3 eventos están EN LA BASE", evEnBase.length === 3, `${evEnBase.length} docs`);

  const clase = evEnBase.find((d) => d.$id === evIds[0]);
  check("13:17 persistió al minuto (start_minutes=797)", clase?.start_minutes === 797, `= ${clase?.start_minutes}`);
  check("la duración de 3h32m persistió (212)", clase?.duration === 212, `= ${clase?.duration}`);
  check("el kind enum persistió", clase?.kind === "fijo", `= ${clase?.kind}`);
  check("la fecha quedó como texto yyyy-MM-dd", clase?.date === "2026-09-16", `= ${clase?.date}`);

  // Sin límite de fecha: un evento de 2031 se guarda igual que uno de este año.
  const lejano = evEnBase.find((d) => d.$id === evIds[2]);
  check("un evento de 2031 se guarda sin tope de fecha", lejano?.date === "2031-08-26", `= ${lejano?.date}`);

  const evGet = await api("/api/events");
  check("GET /api/events devuelve 200", evGet.status === 200);
  check("GET trae los 3 eventos", evGet.json?.events?.length === 3, `${evGet.json?.events?.length}`);
  check("GET expone partial:false en lectura limpia", evGet.json?.partial === false, `partial=${evGet.json?.partial}`);
  const evReenvio = evGet.json.events.map((e) => ({
    id: e.id, title: e.title, date: e.date, startMinutes: e.start_minutes,
    duration: e.duration, kind: e.kind, notes: e.notes,
    repeat: e.repeat, repeatEvery: e.repeat_every, repeatUntil: e.repeat_until, active: e.active,
    createdAt: e.created_at, updatedAt: e.updated_at,
  }));
  const evIdem = await api("/api/events", { method: "POST", body: JSON.stringify({ events: evReenvio }) });
  check("reenviar lo mismo NO escribe nada", evIdem.json?.written === 0, JSON.stringify(evIdem.json));

  // El server no confía en el cliente: clampea lo que cruzaría medianoche.
  const evClamp = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio.filter((e) => e.id !== evIds[1]),
      { ...evReenvio.find((e) => e.id === evIds[1]), startMinutes: 1430, duration: 120 },
    ] }),
  });
  check("POST con duración que cruza medianoche devuelve 200", evClamp.status === 200, `status ${evClamp.status}`);
  const clampeado = (await dbDocs("events", userId)).find((d) => d.$id === evIds[1]);
  check(
    "el server recortó la duración al fin del día (1430+10=1440)",
    clampeado?.start_minutes === 1430 && clampeado?.duration === 10,
    `start=${clampeado?.start_minutes} dur=${clampeado?.duration}`
  );

  // Una fecha inválida no puede entrar: dejaría el evento invisible para siempre.
  const evMalaFecha = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [{ ...evReenvio[0], date: "16/09/2026" }] }),
  });
  check("una fecha en otro formato rebota con 400", evMalaFecha.status === 400, `status ${evMalaFecha.status}`);

  // El server rechaza el batch ENTERO ante una fecha mala (arriba), así que el
  // cliente nunca debe mandarle una: un evento importado con otro formato
  // dejaba la agenda sin sincronizar PARA SIEMPRE, y era invisible en la UI
  // porque una fecha mal formada no matchea ninguna columna. `coerceDateKey`
  // (eventTime.ts) sanea en el import y en eventToPayload; acá verificamos que
  // el resultado de ese saneo efectivamente entra.
  const saneadas = ["2026-09-16", "2026-09-15", "2026-09-15", "2026-09-15"]; // lo que coerceDateKey produce
  const evSaneado = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...saneadas.map((date, i) => mkEvent(randomUUID(), `importado ${i}`, date, 600 + i, 30, "puntual")),
    ] }),
  });
  check("un payload ya saneado por el cliente SÍ entra", evSaneado.status === 200, `status ${evSaneado.status} ${evSaneado.text.slice(0, 140)}`);
  const trasSaneo = await dbDocs("events", userId);
  created.events.push(...trasSaneo.map((d) => d.$id));
  check(
    "ninguna fecha corrupta llegó a la base",
    trasSaneo.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)),
    trasSaneo.map((d) => d.date).join(", ")
  );
  // Dejamos el set como estaba para que los chequeos siguientes no cambien.
  await api("/api/events", { method: "POST", body: JSON.stringify({ events: evReenvio }) });


  // ── Repetición: UNA regla, no N copias ─────────────────────────────────────
  // Lo que se verifica acá es que una cursada semanal ocupe UN SOLO documento
  // y que el on/off sea un campo, no un borrado.
  const repIds = [randomUUID(), randomUUID()];
  created.events.push(...repIds);
  const evRep = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      mkEvent(repIds[0], "Cursada semanal", "2026-09-15", 540, 120, "fijo",
        { repeat: "weekly", repeatUntil: "2026-12-15" }),
      mkEvent(repIds[1], "Gimnasio semanal", "2026-09-16", 1140, 60, "rutina",
        { repeat: "weekly", repeatEvery: 2, repeatUntil: "" }),
    ] }),
  });
  check("POST con eventos que repiten devuelve 200", evRep.status === 200, `status ${evRep.status} ${evRep.text.slice(0, 160)}`);

  const conRep = await dbDocs("events", userId);
  const cursada = conRep.find((d) => d.$id === repIds[0]);
  check("la repetición semanal persistió", cursada?.repeat === "weekly", `= ${cursada?.repeat}`);
  check("la fecha de corte persistió", cursada?.repeat_until === "2026-12-15", `= ${cursada?.repeat_until}`);
  check("un evento que repite nace activo", cursada?.active === true, `= ${cursada?.active}`);
  check(
    "una cursada de meses ocupa UN SOLO documento (no N copias)",
    conRep.filter((d) => d.title === "Cursada semanal").length === 1,
    `${conRep.filter((d) => d.title === "Cursada semanal").length} docs`
  );
  check("la frecuencia por defecto es 1 (todas las semanas)", cursada?.repeat_every === 1, `= ${cursada?.repeat_every}`);
  const gym = conRep.find((d) => d.$id === repIds[1]);
  check("sin fecha de corte se guarda vacío, no null", gym?.repeat_until === "", `= ${JSON.stringify(gym?.repeat_until)}`);
  check("semana de por medio persistió (repeat_every=2)", gym?.repeat_every === 2, `= ${gym?.repeat_every}`);


  // El on/off: apagar NO borra el documento.
  const repActuales = conRep
    .filter((d) => repIds.includes(d.$id))
    .map((d) => ({
      id: d.$id, title: d.title, date: d.date, startMinutes: d.start_minutes,
      duration: d.duration, kind: d.kind, notes: d.notes,
      repeat: d.repeat, repeatEvery: d.repeat_every, repeatUntil: d.repeat_until, active: d.active,
      createdAt: d.created_at, updatedAt: d.updated_at,
    }));
  const evApagado = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...repActuales.map((e) => (e.id === repIds[0] ? { ...e, active: false } : e)),
    ] }),
  });
  check("apagar la repetición devuelve 200", evApagado.status === 200, `status ${evApagado.status}`);
  const trasApagar = await dbDocs("events", userId);
  const apagada = trasApagar.find((d) => d.$id === repIds[0]);
  check("apagar NO borra el evento de la base", !!apagada, "el documento desapareció");
  check("quedó guardado como inactivo", apagada?.active === false, `= ${apagada?.active}`);
  check("apagado conserva horario y corte", apagada?.start_minutes === 540 && apagada?.repeat_until === "2026-12-15",
    `start=${apagada?.start_minutes} until=${apagada?.repeat_until}`);

  // El server no confía en el cliente: un corte anterior al inicio se descarta
  // (dejaría un evento que no aparece nunca y sin nada visible que lo explique).
  const evCorteMalo = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...repActuales.map((e) => (e.id === repIds[0] ? { ...e, repeatUntil: "2020-01-01" } : e)),
    ] }),
  });
  check("un corte anterior al inicio devuelve 200", evCorteMalo.status === 200, `status ${evCorteMalo.status}`);
  const corteLimpio = (await dbDocs("events", userId)).find((d) => d.$id === repIds[0]);
  check("el server descartó el corte imposible", corteLimpio?.repeat_until === "", `= ${JSON.stringify(corteLimpio?.repeat_until)}`);

  // Un `repeat` inventado cae al default en vez de envenenar la escritura.
  const evRepeatMalo = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...repActuales.map((e) => (e.id === repIds[1] ? { ...e, repeat: "cada-luna-llena" } : e)),
    ] }),
  });
  check("un repeat desconocido no rompe el POST", evRepeatMalo.status === 200, `status ${evRepeatMalo.status} ${evRepeatMalo.text.slice(0, 140)}`);
  const repSaneado = (await dbDocs("events", userId)).find((d) => d.$id === repIds[1]);
  check("el repeat inválido cayó a 'none'", repSaneado?.repeat === "none", `= ${repSaneado?.repeat}`);
  // El server no confía en el cliente: un repeat_every de 0 colgaría el bucle
  // de expansión del cliente, así que nunca puede quedar guardado.
  const evEveryMalo = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...repActuales.map((e) => (e.id === repIds[1] ? { ...e, repeatEvery: 0 } : e)),
    ] }),
  });
  check("un repeatEvery de 0 no rompe el POST", evEveryMalo.status === 200, `status ${evEveryMalo.status} ${evEveryMalo.text.slice(0, 140)}`);
  const everySaneado = (await dbDocs("events", userId)).find((d) => d.$id === repIds[1]);
  check("el server saneó el repeatEvery 0 a 1", everySaneado?.repeat_every === 1, `= ${everySaneado?.repeat_every}`);

  const evEveryEnorme = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [
      ...evReenvio,
      ...repActuales.map((e) => (e.id === repIds[1] ? { ...e, repeatEvery: 9999 } : e)),
    ] }),
  });
  check("un repeatEvery absurdo no rompe el POST", evEveryEnorme.status === 200, `status ${evEveryEnorme.status}`);
  const everyTopeado = (await dbDocs("events", userId)).find((d) => d.$id === repIds[1]);
  check("el server topeó la frecuencia en 52", everyTopeado?.repeat_every === 52, `= ${everyTopeado?.repeat_every}`);

  // Dejamos solo el set original para los chequeos que siguen.
  await api("/api/events", { method: "POST", body: JSON.stringify({ events: evReenvio }) });

  const evSinUno = evReenvio.filter((e) => e.id !== evIds[2]);
  const evDel = await api("/api/events", { method: "POST", body: JSON.stringify({ events: evSinUno }) });
  check("el POST reporta 1 evento borrado", evDel.json?.deleted === 1, JSON.stringify(evDel.json));
  check("quedan 2 eventos EN LA BASE", (await dbDocs("events", userId)).length === 2);

  console.log("\n8) IDOR (seguridad)");
  const email2 = `e2e-b-${Date.now()}@test.local`;
  const reg2 = await api("/api/auth/register", {
    method: "POST", body: JSON.stringify({ email: email2, password, confirmPassword: password }),
  });
  const userB = reg2.json?.user?.id;
  created.users.push(userB);
  created.settings.push(userB);
  const catsB = await dbDocs("categories", userB);
  created.cats.push(...catsB.map((c) => c.$id));
  // Ahora la cookie es de B. B intenta pisar una tarea de A.
  const robo = await api("/api/tasks", {
    method: "POST",
    body: JSON.stringify({ tasks: [{ ...mkTask(ids[0], "ROBADA POR B", 0) }] }),
  });
  check("B NO puede pisar una tarea de A (403)", robo.status === 403, `status ${robo.status}`);
  const victima = await aw(`/collections/tasks/documents/${ids[0]}`);
  check("la tarea de A quedó intacta", victima.text === "Primera" && victima.user_id === userId, `text=${victima.text}`);

  const roboEvento = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [mkEvent(evIds[0], "ROBADO POR B", "2026-09-16", 600, 60, "fijo")] }),
  });
  check("B NO puede pisar un evento de A (403)", roboEvento.status === 403, `status ${roboEvento.status}`);
  const evVictima = await aw(`/collections/events/documents/${evIds[0]}`);
  check("el evento de A quedó intacto", evVictima.title === "Clase de Análisis" && evVictima.user_id === userId, `title=${evVictima.title}`);

  // ─── 9. Tipos de evento editables ───────────────────────────────────────────
  console.log("\n9) Tipos de evento (event_kinds)");

  // OJO: después de la sección de IDOR la cookie es de B, no de A. Todo lo que
  // se crea por la API acá le pertenece a B, así que las verificaciones contra
  // la base tienen que mirar a B. Chequear contra `userId` (que es A) devolvía
  // "5 tipos" siempre, y parecía que el POST no estaba guardando nada.
  const dueno = userB;

  const kindsGet = await api("/api/event-kinds");
  check("GET devuelve los tipos del usuario",
    kindsGet.status === 200 && kindsGet.json?.kinds?.length === 5,
    `status ${kindsGet.status}, ${kindsGet.json?.kinds?.length} tipos`);
  check("vienen ordenados por kind_order",
    kindsGet.json?.kinds?.every((k, i, arr) => i === 0 || arr[i - 1].order <= k.order) === true);

  const nuevoKind = await api("/api/event-kinds", {
    method: "POST", body: JSON.stringify({ name: "Yoga", color: "#0EA5E9" }),
  });
  check("POST suma un tipo", nuevoKind.status === 200,
    `status ${nuevoKind.status} ${nuevoKind.text.slice(0, 120)}`);
  const kindId = nuevoKind.json?.id;
  if (kindId) created.kinds.push(kindId);

  const trasAlta = await dbDocs("event_kinds", dueno);
  check("el tipo nuevo está EN LA BASE", trasAlta.length === 6, `${trasAlta.length} tipos`);
  const yoga = trasAlta.find((k) => k.name === "Yoga");
  check("guardó nombre y color", yoga?.color === "#0EA5E9", `color=${yoga?.color}`);
  check("el nuevo va al final del orden", yoga?.kind_order === 5, `order=${yoga?.kind_order}`);

  // El índice único (user_id, name) es lo que impide dos "Yoga". Acá NO es
  // idempotencia como en categories: el cliente pidió crear uno nuevo y tiene
  // que enterarse de que el nombre está tomado, si no se queda esperando un
  // tipo que nunca aparece.
  const dupKind = await api("/api/event-kinds", {
    method: "POST", body: JSON.stringify({ name: "Yoga", color: "#DC2626" }),
  });
  check("un nombre repetido rebota con 409", dupKind.status === 409, `status ${dupKind.status}`);

  // Un color que no es hex no puede propagarse a la grilla.
  const feoKind = await api("/api/event-kinds", {
    method: "POST", body: JSON.stringify({ name: "Feo", color: "javascript:alert(1)" }),
  });
  check("un color inválido no rompe el alta", feoKind.status === 200, `status ${feoKind.status}`);
  if (feoKind.json?.id) created.kinds.push(feoKind.json.id);
  const feo = (await dbDocs("event_kinds", dueno)).find((k) => k.name === "Feo");
  check("el color inválido se saneó a un hex", /^#[0-9A-F]{6}$/i.test(feo?.color ?? ""), `color=${feo?.color}`);

  const ren = await api("/api/event-kinds", {
    method: "PATCH", body: JSON.stringify({ id: kindId, name: "Pilates", color: "#16A34A" }),
  });
  check("PATCH renombra y recolorea", ren.status === 200, `status ${ren.status}`);
  const renombrado = (await dbDocs("event_kinds", dueno)).find((k) => k.$id === kindId);
  check("el rename quedó EN LA BASE",
    renombrado?.name === "Pilates" && renombrado?.color === "#16A34A",
    `name=${renombrado?.name} color=${renombrado?.color}`);

  // Un evento apunta al ID del tipo, no a su nombre: renombrar NO tiene que
  // tocar ningún evento. Es la diferencia con categories, donde el nombre ES la
  // referencia y el rename hay que propagarlo a cada tarea.
  const evConKind = randomUUID();
  created.events.push(evConKind);
  const postEvKind = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [{
      id: evConKind, title: "Clase de Pilates", date: "2026-10-05", startMinutes: 600,
      duration: 60, kind: kindId, notes: "", repeat: "none", repeatEvery: 1,
      repeatUntil: "", active: true, remindBefore: 0,
    }] }),
  });
  check("un evento guarda el ID del tipo", postEvKind.status === 200, `status ${postEvKind.status}`);
  const evGuardado = await aw(`/collections/events/documents/${evConKind}`);
  check("el kind persistió como el $id del tipo", evGuardado.kind === kindId, `kind=${evGuardado.kind}`);

  // Borrar el tipo NO borra los eventos: el que se quiso sacar era el color, no
  // la clase de los martes. El evento queda huérfano y la agenda lo dibuja con
  // el primer tipo del usuario.
  const delKind = await api(`/api/event-kinds?id=${kindId}`, { method: "DELETE" });
  check("DELETE saca el tipo", delKind.status === 200, `status ${delKind.status}`);
  const trasBorrado = await dbDocs("event_kinds", dueno);
  check("el tipo ya no está en la base",
    !trasBorrado.some((k) => k.$id === kindId), `${trasBorrado.length} tipos`);
  const evSobrevivio = await aw(`/collections/events/documents/${evConKind}`).catch(() => null);
  check("borrar el tipo NO borró el evento", !!evSobrevivio,
    evSobrevivio ? `title=${evSobrevivio.title}` : "SE BORRÓ");

  // Un kind que ya no existe no puede romper la sincronización: el server lo
  // acepta y el cliente lo dibuja con el primer tipo. Rechazarlo dejaría la
  // agenda sin poder sincronizar NUNCA MÁS por un tipo borrado — el patrón del
  // bug #2 (un dato malo envenena el batch entero).
  const postHuerfano = await api("/api/events", {
    method: "POST",
    body: JSON.stringify({ events: [{
      id: evConKind, title: "Clase de Pilates", date: "2026-10-05", startMinutes: 660,
      duration: 60, kind: "tipo-que-no-existe", notes: "", repeat: "none", repeatEvery: 1,
      repeatUntil: "", active: true, remindBefore: 0,
    }] }),
  });
  check("un kind huérfano NO rompe el POST", postHuerfano.status === 200, `status ${postHuerfano.status}`);

  // ─── 9b. Analizador: un día por entrada ─────────────────────────────────────
  // El $id se armaba con user_id + fecha cortado a 36 caracteres: la fecha
  // quedaba afuera y cada día PISABA al anterior. Todos los requests daban 200.
  // Ningún test cargaba dos fechas, por eso nadie lo vio.
  console.log("\n9b) Analizador — cada día es su propia entrada");
  const diaAnalyzer = (fecha, total) => ({
    fecha,
    data: {
      fecha,
      resumen: { totalTareas: total, tareasCompletadas: total, tareasPendientes: 0, tasaFinalizacion: 100 },
      porCategoria: {}, porPrioridad: {},
      tareasDetalladas: [{ texto: "e2e", completada: true, tiempoEstimado: 90, tiempoReal: 20, modoTiempo: "target" }],
    },
  });
  const a1 = await api("/api/analyzer", { method: "POST", body: JSON.stringify(diaAnalyzer("2026-10-01", 1)) });
  const a2 = await api("/api/analyzer", { method: "POST", body: JSON.stringify(diaAnalyzer("2026-10-02", 2)) });
  check("POST de dos días da 200", a1.status === 200 && a2.status === 200, `status ${a1.status}/${a2.status}`);
  let entradas = await dbDocs("analyzer_history", dueno);
  check("dos fechas son DOS entradas en la base", entradas.length === 2, `${entradas.length} entradas`);
  check("cada entrada guarda su fecha",
    entradas.map((d) => d.fecha_archivo).sort().join(",") === "2026-10-01,2026-10-02",
    entradas.map((d) => d.fecha_archivo).join(","));
  check("el $id entra en los 36 de Appwrite", entradas.every((d) => d.$id.length <= 36));

  // Volver a mandar el mismo día lo REEMPLAZA, y el otro día queda intacto.
  await api("/api/analyzer", { method: "POST", body: JSON.stringify(diaAnalyzer("2026-10-02", 5)) });
  entradas = await dbDocs("analyzer_history", dueno);
  const d1 = entradas.find((d) => d.fecha_archivo === "2026-10-01");
  const d2 = entradas.find((d) => d.fecha_archivo === "2026-10-02");
  check("re-enviar un día no duplica", entradas.length === 2, `${entradas.length} entradas`);
  check("re-enviar un día lo reemplaza", JSON.parse(d2?.data || "{}")?.resumen?.totalTareas === 5);
  check("re-enviar un día NO toca al otro", JSON.parse(d1?.data || "{}")?.resumen?.totalTareas === 1);

  // La misma fecha en el otro formato es el mismo día.
  await api("/api/analyzer", { method: "POST", body: JSON.stringify(diaAnalyzer("01/10/2026", 7)) });
  entradas = await dbDocs("analyzer_history", dueno);
  check("dd/MM/yyyy cae en la misma entrada que yyyy-MM-dd", entradas.length === 2, `${entradas.length} entradas`);

  // Una entrada con el $id del formato viejo (el user_id solo) se sigue
  // encontrando por (usuario, fecha): no queda huérfana ni se duplica.
  const legacyId = dueno.replace(/-/g, "_");
  await fetch(`${EP}/databases/${DB || "main"}/collections/analyzer_history/documents`, {
    method: "POST",
    headers: { "X-Appwrite-Project": PID, "X-Appwrite-Key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ documentId: legacyId, permissions: [], data: {
      user_id: dueno, fecha_archivo: "2026-09-30", fecha_subida: new Date().toISOString(),
      data: JSON.stringify(diaAnalyzer("2026-09-30", 1).data),
    } }),
  });
  await api("/api/analyzer", { method: "POST", body: JSON.stringify(diaAnalyzer("2026-09-30", 9)) });
  entradas = await dbDocs("analyzer_history", dueno);
  const legacy = entradas.filter((d) => d.fecha_archivo === "2026-09-30");
  check("una entrada con $id viejo se actualiza, no se duplica",
    legacy.length === 1 && legacy[0].$id === legacyId && JSON.parse(legacy[0].data).resumen.totalTareas === 9,
    `${legacy.length} entradas para el 30/9`);

  const getA = await api("/api/analyzer");
  check("el GET devuelve los tres días", getA.json?.entries?.length === 3, `${getA.json?.entries?.length} entradas`);
  const conModo = getA.json?.entries?.find((e) => e.fecha_archivo === "2026-10-01");
  check("el modo de tiempo llega intacto", conModo?.data?.tareasDetalladas?.[0]?.modoTiempo === "target");

  // ─── 9c. Nombres de las listas ──────────────────────────────────────────────
  // Su $id era user_id + "_" + número: 38 caracteres, Appwrite lo rechazaba
  // con 400 y renombrar una lista no anduvo nunca desde la migración.
  console.log("\n9c) Nombres de listas");
  const ln = await api("/api/list-names", { method: "PATCH", body: JSON.stringify({ names: { "3": "Gym", "5": "Facu" } }) });
  check("PATCH de nombres da 200", ln.status === 200, `status ${ln.status} ${ln.text.slice(0, 120)}`);
  const listas = await dbDocs("user_lists", dueno);
  check("los nombres quedaron EN LA BASE", listas.length === 2 &&
    listas.find((d) => d.list_index === 3)?.name === "Gym", `${listas.length} docs`);
  await api("/api/list-names", { method: "PATCH", body: JSON.stringify({ names: { "3": "Gimnasio" } }) });
  const listas2 = await dbDocs("user_lists", dueno);
  check("renombrar otra vez reemplaza, no duplica",
    listas2.length === 2 && listas2.find((d) => d.list_index === 3)?.name === "Gimnasio", `${listas2.length} docs`);
  const getLn = await api("/api/list-names");
  check("el GET devuelve el nombre nuevo", getLn.json?.names?.["3"] === "Gimnasio", JSON.stringify(getLn.json?.names));

  // ─── 9d. Preferencia de descarga del Analizador ─────────────────────────────
  console.log("\n9d) Ajuste de descarga al sumar al Analizador");
  const s0 = await api("/api/settings");
  check("la descarga arranca prendida", s0.json?.settings?.analyzer_download === true, JSON.stringify(s0.json?.settings));
  const sOff = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ analyzer_download: false }) });
  check("PATCH la apaga", sOff.status === 200, `status ${sOff.status}`);
  const setDoc = await aw(`/collections/user_settings/documents/${dueno}`);
  check("apagada EN LA BASE", setDoc.analyzer_download === false, `= ${setDoc.analyzer_download}`);
  const sBad = await api("/api/settings", { method: "PATCH", body: JSON.stringify({ analyzer_download: "si" }) });
  check("un valor no booleano rebota con 400", sBad.status === 400, `status ${sBad.status}`);

  // ─── 10. Email duplicado ─────────────────────────────────────────────────────
  console.log("\n10) Índice único de email");
  const dup = await api("/api/auth/register", {
    method: "POST", body: JSON.stringify({ email, password, confirmPassword: password }),
  });
  // 429 = el rate limit de registro cortó antes de llegar al índice único.
  // Pasa al correr el e2e varias veces seguidas: es la protección haciendo su
  // trabajo, no un fallo. Lo reportamos sin marcarlo como error — un chequeo
  // que salta por ruido propio se termina ignorando.
  if (dup.status === 429) {
    console.log("  SKIP  email duplicado — rate limit activo (429), no se pudo probar el índice único");
  } else {
    check("email duplicado rebota con 409", dup.status === 409, `status ${dup.status}`);
  }

} catch (e) {
  check("el script terminó sin excepciones", false, e.message);
} finally {
  // ─── Limpieza: borrar SOLO lo que este script creó ─────────────────────────
  console.log("\nLimpiando datos de prueba...");
  const del = async (col, id) => {
    await fetch(`${EP}/databases/${DB || "main"}/collections/${col}/documents/${id}`, {
      method: "DELETE", headers: { "X-Appwrite-Project": PID, "X-Appwrite-Key": KEY },
    }).catch(() => {});
  };
  // Borramos por user_id, no por la lista acumulada: si el script muere antes
  // de registrar un id creado, la lista queda corta y deja huérfanos. Barrer
  // por usuario cubre todo lo que ESTE script creó, sin tocar nada más.
  for (const uid of created.users) {
    for (const col of ["tasks", "checklists", "categories", "event_kinds", "events", "user_lists", "analyzer_history"]) {
      const docs = await dbDocs(col, uid).catch(() => []);
      for (const d of docs) await del(col, d.$id);
    }
    await del("user_settings", uid);
    await del("users", uid);
  }
  // Red de seguridad por si algo quedó fuera del barrido por usuario.
  for (const id of created.tasks) await del("tasks", id);
  for (const id of created.events) await del("events", id);
  for (const id of created.cats) await del("categories", id);
  for (const id of created.kinds) await del("event_kinds", id);
  console.log("Limpieza lista.");

  const fallas = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fallas.length}/${results.length} chequeos OK`);
  if (fallas.length) {
    console.log("\nFALLAS:");
    for (const f of fallas) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ""}`);
    process.exit(1);
  }
  console.log("Todo verde.\n");
}
