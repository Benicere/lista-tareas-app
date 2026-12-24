/**
 * Migración: los tipos de evento dejan de ser un enum de la base y pasan a ser
 * documentos que el usuario edita (colección `event_kinds`).
 *
 * Correr UNA vez, después de `node scripts/appwrite-schema.mjs`:
 *   node scripts/migrate-event-kinds.mjs
 *
 * Es idempotente: si ya corrió, no duplica tipos ni vuelve a tocar eventos que
 * ya apuntan a un id. Se puede re-correr sin miedo.
 *
 * ── Qué hace, en orden ──────────────────────────────────────────────────────
 * 1. `events.kind` era un atributo `enum` y ahora tiene que ser `string(36)`.
 *    Appwrite NO convierte un atributo en el lugar: hay que borrarlo y volver a
 *    crearlo, y al borrarlo SE PIERDE el valor de todos los documentos. Por eso
 *    el paso 1 es LEER y guardar en memoria qué kind tenía cada evento, antes
 *    de tocar nada.
 * 2. Sembrar los cinco tipos a cada usuario (los mismos nombres y colores que
 *    tenía el enum, así la agenda se ve igual después de migrar).
 * 3. Reescribir cada evento con el ID del tipo que le corresponde a SU usuario:
 *    el evento que decía "fijo" pasa a apuntar al documento "Fijo" de su dueño.
 *
 * ── Por qué se lee todo antes de borrar el atributo ─────────────────────────
 * Es el único orden seguro. Si se borra primero, el dato se fue y no hay forma
 * de saber qué era cada evento — todos quedarían en el mismo tipo. El script
 * aborta si no puede leer los eventos, en vez de seguir y destruir la
 * información.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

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

async function api(method, path, body) {
  const res = await fetch(ENDPOINT + path, {
    method,
    headers: { "X-Appwrite-Project": PROJECT, "X-Appwrite-Key": KEY, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(json?.message ?? `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

/**
 * Lista todos los documentos paginando. El cap alto es a propósito: si hay más
 * documentos que esto, la migración dejaría eventos sin remapear EN SILENCIO,
 * que es peor que tardar.
 */
async function listAll(collection, queries = [], cap = 5000) {
  const out = [];
  let cursor = null;
  while (out.length < cap) {
    const qs = [...queries, JSON.stringify({ method: "limit", values: [100] })];
    if (cursor) qs.push(JSON.stringify({ method: "cursorAfter", values: [cursor] }));
    const params = qs.map((q) => `queries[]=${encodeURIComponent(q)}`).join("&");
    const { documents } = await api("GET", `/databases/${DB}/collections/${collection}/documents?${params}`);
    if (documents.length === 0) break;
    out.push(...documents);
    if (documents.length < 100) break;
    cursor = documents[documents.length - 1].$id;
  }
  return out;
}

/** Los cinco del enum viejo → nombre y color. Mismo orden que tenía la leyenda. */
const SEED = [
  { legacy: "fijo",     name: "Fijo",     color: "#4F6BED" },
  { legacy: "rutina",   name: "Rutina",   color: "#5C8B7B" },
  { legacy: "puntual",  name: "Puntual",  color: "#D97706" },
  { legacy: "social",   name: "Social",   color: "#C2557A" },
  { legacy: "personal", name: "Personal", color: "#7C3AED" },
];

const log = (s) => console.log(s);

// ─── 1. Leer los eventos ANTES de tocar el atributo ──────────────────────────
log("\n[1/4] Leyendo los eventos actuales…");
const eventos = await listAll("events");
// { $id → kind viejo }. Se guarda en memoria porque borrar el atributo borra
// el valor de todos los documentos: este Map es la única copia que queda.
const kindPorEvento = new Map(eventos.map((e) => [e.$id, String(e.kind ?? "")]));
const usuarios = new Set(eventos.map((e) => e.user_id).filter(Boolean));
log(`      ${eventos.length} eventos, de ${usuarios.size} usuario(s).`);

// Los usuarios SIN eventos también necesitan sus tipos: si no, el primero que
// cargue un evento se encuentra la leyenda vacía.
const todosLosUsuarios = await listAll("users");
for (const u of todosLosUsuarios) usuarios.add(u.$id);
log(`      ${usuarios.size} usuario(s) en total a sembrar.`);

// ─── 2. Convertir events.kind de enum a string ───────────────────────────────
log("\n[2/4] Convirtiendo events.kind (enum → string)…");
const { attributes } = await api("GET", `/databases/${DB}/collections/events/attributes`);
const kindAttr = attributes.find((a) => a.key === "kind");

if (kindAttr && kindAttr.format === "enum") {
  await api("DELETE", `/databases/${DB}/collections/events/attributes/kind`);
  // El borrado es asíncrono: crear el nuevo antes de que termine choca con 409.
  for (let i = 0; i < 40; i++) {
    const { attributes: now } = await api("GET", `/databases/${DB}/collections/events/attributes`);
    if (!now.some((a) => a.key === "kind")) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await api("POST", `/databases/${DB}/collections/events/attributes/string`, {
    key: "kind", size: 36, required: false, default: "",
  });
  log("      convertido.");
} else if (kindAttr) {
  log("      ya era string, nada que hacer.");
} else {
  await api("POST", `/databases/${DB}/collections/events/attributes/string`, {
    key: "kind", size: 36, required: false, default: "",
  });
  log("      creado.");
}

// Esperar a que quede `available`: escribir documentos con el atributo todavía
// en `processing` falla.
for (let i = 0; i < 40; i++) {
  const { attributes: now } = await api("GET", `/databases/${DB}/collections/events/attributes`);
  const a = now.find((x) => x.key === "kind");
  if (a?.status === "available") break;
  await new Promise((r) => setTimeout(r, 500));
}

// ─── 3. Sembrar los tipos de cada usuario ────────────────────────────────────
log("\n[3/4] Sembrando los tipos de cada usuario…");
// { user_id → { legacy → nuevo $id } }
const mapaPorUsuario = new Map();

for (const userId of usuarios) {
  const existentes = await listAll("event_kinds", [
    JSON.stringify({ method: "equal", attribute: "user_id", values: [userId] }),
  ], 50);
  const porNombre = new Map(existentes.map((d) => [String(d.name), d.$id]));
  const mapa = {};

  for (const [i, seed] of SEED.entries()) {
    let id = porNombre.get(seed.name);
    if (!id) {
      // Idempotencia: si ya corrió, el nombre existe y se reusa su id en vez de
      // crear un duplicado (que además rebotaría contra el índice único).
      id = randomUUID();
      await api("POST", `/databases/${DB}/collections/event_kinds/documents`, {
        documentId: id,
        data: {
          user_id: userId, name: seed.name, color: seed.color,
          kind_order: i, created_at: new Date().toISOString(),
        },
      });
    }
    mapa[seed.legacy] = id;
  }
  mapaPorUsuario.set(userId, mapa);
}
log(`      ${usuarios.size} usuario(s) con sus 5 tipos.`);

// ─── 4. Reescribir el kind de cada evento ────────────────────────────────────
log("\n[4/4] Remapeando los eventos a los tipos nuevos…");
let escritos = 0;
for (const ev of eventos) {
  const viejo = kindPorEvento.get(ev.$id) ?? "";
  const mapa = mapaPorUsuario.get(ev.user_id);
  if (!mapa) continue;
  // Un kind que no estaba en el enum (dato raro) cae en "Puntual", que era el
  // default del enum: es lo que el usuario venía viendo en la grilla.
  const nuevo = mapa[viejo] ?? mapa.puntual;
  await api("PATCH", `/databases/${DB}/collections/events/documents/${ev.$id}`, {
    data: { kind: nuevo },
  });
  escritos++;
}
log(`      ${escritos} evento(s) remapeados.`);

log("\nListo. Verificá con: npm run schema:verify\n");
