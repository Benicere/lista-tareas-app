/**
 * Generación de IDs server-side.
 *
 * Los UUID v4 que ya tienen tasks/checklists/categories se usan como $id del
 * documento en Appwrite (36 chars, entra justo en el límite de Appwrite).
 * Mantenemos el mismo formato para que los datos migrados y los nuevos sean
 * indistinguibles, y para no romper el `ensureUuid` del cliente
 * (useTaskSync.ts) que regenera cualquier id que no matchee UUID v4.
 */

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (id: unknown): id is string =>
  typeof id === "string" && UUID_RE.test(id);

export const generateId = (): string => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};
