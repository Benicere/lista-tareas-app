/**
 * Repara los eventos cuyo `kind` quedó con el valor del enum viejo
 * ("fijo", "puntual", …) en vez del $id del tipo en `event_kinds`.
 *
 *   node scripts/fix-legacy-event-kinds.mjs          (informa, no escribe)
 *   node scripts/fix-legacy-event-kinds.mjs --apply  (escribe)
 *
 * Es idempotente y seguro de re-correr.
 *
 * ── Por qué hace falta aunque migrate-event-kinds.mjs ya corrió ─────────────
 * La migración arregla lo que hay en la base EN ESE MOMENTO. Restaurar un
 * backup anterior al 2026-09-21 vuelve a meter el string muerto, porque el
 * archivo lo trae adentro. El fix de raíz está en el cliente
 * (`migrateLegacyKind`, invariante 10undecies-bis); este script es para
 * limpiar lo que ya quedó escrito.
 *
 * ── Qué NO toca ────────────────────────────────────────────────────────────
 * Un `kind` que apunta a un id inexistente y NO es del enum viejo se deja
 * como está: es un tipo borrado, y pisarlo perdería la intención original si
 * el usuario vuelve a crearlo (invariante 10undecies).
 */
import { readFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

const ENDPOINT = process.env.APPWRITE_ENDPOINT;
const PROJECT = process.env.APPWRITE_PROJECT_ID;
const KEY = process.env.APPWRITE_API_KEY;
const DB = process.env.APPWRITE_DATABASE_ID || "main";
const APPLY = process.argv.includes("--apply");

for (const [k, v] of Object.entries({ APPWRITE_ENDPOINT: ENDPOINT, APPWRITE_PROJECT_ID: PROJECT, APPWRITE_API_KEY: KEY })) {
  if (!v) throw new Error(`${k} no configurada en .env.local`);
}

const HEADERS = { "X-Appwrite-Project": PROJECT, "X-Appwrite-Key": KEY, "Content-Type": "application/json" };

async function api(method, path, body) {
  const res = await fetch(ENDPOINT + path, { method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(json?.message ?? `HTTP ${res.status}`);
  return json;
}

/** Pagina hasta el cap: un cap bajo dejaría eventos sin reparar EN SILENCIO. */
async function listAll(collection, cap = 5000) {
  const out = [];
  let cursor = null;
  while (out.length < cap) {
    const qs = [JSON.stringify({ method: "limit", values: [100] })];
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

/** Enum viejo → nombre del tipo sembrado que lo reemplazó. Formato muerto, no crece. */
const LEGACY = { fijo: "Fijo", rutina: "Rutina", puntual: "Puntual", social: "Social", personal: "Personal" };

const kinds = await listAll("event_kinds");
const events = await listAll("events");

const idsValidos = new Set(kinds.map((k) => k.$id));
// { user_id → { nombre_lower → $id } }
const porUsuario = new Map();
for (const k of kinds) {
  if (!porUsuario.has(k.user_id)) porUsuario.set(k.user_id, new Map());
  porUsuario.get(k.user_id).set(String(k.name).toLowerCase(), k.$id);
}

let ok = 0, reparados = 0, huerfanos = 0;

for (const ev of events) {
  if (idsValidos.has(ev.kind)) { ok++; continue; }

  const nombre = LEGACY[String(ev.kind ?? "").toLowerCase()];
  const destino = nombre ? porUsuario.get(ev.user_id)?.get(nombre.toLowerCase()) : null;

  if (!destino) {
    huerfanos++;
    console.log(`  · se deja como está: "${ev.title}" (kind=${JSON.stringify(ev.kind)})`);
    continue;
  }

  if (APPLY) {
    await api("PATCH", `/databases/${DB}/collections/events/documents/${ev.$id}`, { data: { kind: destino } });
  }
  console.log(`  ${APPLY ? "✓" : "→"} "${ev.title}": ${JSON.stringify(ev.kind)} → ${nombre} (${destino})`);
  reparados++;
}

console.log(`\nya correctos: ${ok} | ${APPLY ? "reparados" : "a reparar"}: ${reparados} | sin tocar: ${huerfanos}`);
if (!APPLY && reparados > 0) console.log("\nNada se escribió. Para aplicar: node scripts/fix-legacy-event-kinds.mjs --apply");
