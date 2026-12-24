/**
 * Lee la config REAL de Appwrite y la compara contra lo que declara
 * appwrite-schema.mjs (fuente de verdad del schema desde que se eliminó
 * database.types.ts con la migración a Appwrite, 2026-09-11).
 *
 * Regla del proyecto: verificar contra la base, no contra la pantalla.
 *
 * Correr con: node scripts/appwrite-verify.mjs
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

const api = async (path) => {
  const res = await fetch(ENDPOINT + path, {
    headers: { "X-Appwrite-Project": PROJECT, "X-Appwrite-Key": KEY },
  });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
};

// Lo esperado. Fuente de verdad del schema (antes vivía en database.types.ts,
// eliminado al salir de Supabase el 2026-09-11).
const EXPECTED = {
  users: {
    attrs: { email: "string:320", password_hash: "string:255", created_at: "datetime" },
    indexes: { email_unique: "unique:email" },
  },
  user_settings: {
    attrs: {
      user_id: "string:36", dark_mode: "boolean", accent: "string:32", density: "string:32",
      updated_at: "datetime", sync_version: "integer", sync_writing: "boolean",
      analyzer_download: "boolean",
    },
    indexes: { user_id_unique: "unique:user_id" },
  },
  categories: {
    attrs: { user_id: "string:36", name: "string:100", created_at: "datetime" },
    indexes: { user_name_unique: "unique:user_id,name" },
  },
  event_kinds: {
    attrs: {
      user_id: "string:36", name: "string:60", color: "string:9",
      kind_order: "integer", created_at: "datetime",
    },
    indexes: { user_order: "key:user_id,kind_order", user_name_unique: "unique:user_id,name" },
  },
  tasks: {
    attrs: {
      user_id: "string:36", text: "string:1000", completed: "boolean", failed: "boolean",
      category: "string:100", priority: "enum", due_date: "string:20", notes: "string:5000",
      list_type: "string:20", estimated_time: "integer", actual_time: "integer",
      time_mode: "string:10", time_tracking: "boolean", time_start: "datetime", subtasks: "string:100000",
      task_order: "integer", expanded: "boolean", created_at: "datetime", completed_at: "datetime",
    },
    indexes: {
      user_order: "key:user_id,task_order",
      user_id_idx: "key:user_id",
      user_list: "key:user_id,list_type",
    },
  },
  checklists: {
    attrs: {
      user_id: "string:36", title: "string:500", description: "string:2000",
      color: "string:32", items: "string:100000", created_at: "datetime", updated_at: "datetime",
    },
    indexes: { user_id_idx: "key:user_id" },
  },
  events: {
    attrs: {
      user_id: "string:36", title: "string:300", date: "string:10",
      start_minutes: "integer", duration: "integer", kind: "string:36",
      notes: "string:2000", repeat: "enum", repeat_every: "integer", repeat_until: "string:10",
      active: "boolean", remind_before: "integer",
      created_at: "datetime", updated_at: "datetime",
    },
    indexes: { user_date: "key:user_id,date", user_id_idx: "key:user_id" },
  },
  push_subscriptions: {
    attrs: {
      user_id: "string:36", endpoint: "string:1000", endpoint_hash: "string:64",
      p256dh: "string:200", auth: "string:100", label: "string:120",
      created_at: "datetime", last_seen: "datetime",
    },
    indexes: { user_id_idx: "key:user_id", endpoint_hash_unique: "unique:endpoint_hash" },
  },
  event_reminders_sent: {
    attrs: {
      user_id: "string:36", event_id: "string:36",
      occurrence_date: "string:10", sent_at: "datetime",
    },
    indexes: { user_id_idx: "key:user_id", sent_at_idx: "key:sent_at" },
  },
  user_lists: {
    attrs: { user_id: "string:36", list_index: "integer", name: "string:100" },
    indexes: { user_index_unique: "unique:user_id,list_index" },
  },
  analyzer_history: {
    attrs: { user_id: "string:36", fecha_archivo: "string:20", fecha_subida: "datetime", data: "string:1000000" },
    indexes: { user_fecha_unique: "unique:user_id,fecha_archivo" },
  },
};

// Appwrite modela los enum como type:"string" con format:"enum" (sin `size`).
const sig = (a) => {
  if (a.format === "enum") return "enum";
  return a.type === "string" ? `string:${a.size}` : a.type;
};

const diffs = [];
const note = (s) => diffs.push(s);

const { collections } = await api(`/databases/${DB}/collections`);
const byId = Object.fromEntries(collections.map((c) => [c.$id, c]));

console.log(`\nColecciones en la base: ${collections.length}\n`);

for (const [colId, exp] of Object.entries(EXPECTED)) {
  const col = byId[colId];
  if (!col) {
    note(`FALTA la colección ${colId}`);
    continue;
  }

  // deny-all: permisos vacíos + documentSecurity off
  const perms = col.$permissions ?? [];
  if (perms.length !== 0) note(`${colId}: permisos NO vacíos → ${JSON.stringify(perms)}`);
  if (col.documentSecurity !== false) note(`${colId}: documentSecurity = ${col.documentSecurity} (esperado false)`);
  if (col.enabled !== true) note(`${colId}: enabled = ${col.enabled}`);

  const real = Object.fromEntries((col.attributes ?? []).map((a) => [a.key, a]));

  for (const [key, expSig] of Object.entries(exp.attrs)) {
    const a = real[key];
    if (!a) { note(`${colId}.${key}: FALTA`); continue; }
    if (sig(a) !== expSig) note(`${colId}.${key}: tipo ${sig(a)} (esperado ${expSig})`);
    if (a.status !== "available") note(`${colId}.${key}: status ${a.status}`);
    if (a.required !== false) note(`${colId}.${key}: required=true (esperado false)`);
  }
  for (const key of Object.keys(real)) {
    if (!exp.attrs[key]) note(`${colId}.${key}: atributo de MÁS en la base`);
  }

  // priority: enum con los 4 valores y default media
  if (colId === "tasks" && real.priority) {
    const els = (real.priority.elements ?? []).join(",");
    if (els !== "critica,alta,media,baja") note(`tasks.priority: elements = ${els}`);
    if (real.priority.default !== "media") note(`tasks.priority: default = ${real.priority.default}`);
  }

  const realIdx = Object.fromEntries((col.indexes ?? []).map((i) => [i.key, i]));
  for (const [key, expSig] of Object.entries(exp.indexes)) {
    const i = realIdx[key];
    if (!i) { note(`${colId} index ${key}: FALTA`); continue; }
    const got = `${i.type}:${i.attributes.join(",")}`;
    if (got !== expSig) note(`${colId} index ${key}: ${got} (esperado ${expSig})`);
    if (i.status !== "available") note(`${colId} index ${key}: status ${i.status}`);
  }
  for (const key of Object.keys(realIdx)) {
    if (!exp.indexes[key]) note(`${colId} index ${key}: índice de MÁS en la base`);
  }

  const nAttr = Object.keys(exp.attrs).length;
  const nIdx = Object.keys(exp.indexes).length;
  console.log(`  ${colId.padEnd(18)} ${nAttr} attrs, ${nIdx} índices, permisos [] , docSecurity off`);
}

for (const id of Object.keys(byId)) {
  if (!EXPECTED[id]) note(`Colección de MÁS en la base: ${id}`);
}

console.log("");
if (diffs.length === 0) {
  console.log("Sin diferencias: la base coincide con el schema esperado.\n");
} else {
  console.log(`DIFERENCIAS (${diffs.length}):`);
  for (const d of diffs) console.log(`  - ${d}`);
  console.log("");
  process.exit(1);
}
