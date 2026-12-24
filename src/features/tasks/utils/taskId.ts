/**
 * Genera un UUID v4. Se usa como $id del documento en Appwrite,
 * así que necesitamos el formato canónico (no un string arbitrario).
 *
 * El parámetro `prefix` se ignora — se mantiene por compatibilidad con
 * los call sites existentes (subtareas, etc.). Todos los IDs son ahora UUIDs.
 */
export const generateTaskId = (_prefix?: string): string => {
  void _prefix;
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback para entornos sin crypto.randomUUID (muy raro hoy en día)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};
