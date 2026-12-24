/**
 * Normaliza valores que deberían ser ISO 8601 antes de mandarlos a Postgres.
 *
 * Postgres rechaza con 500 cualquier string que no sea ISO válido en columnas
 * timestamptz. Si una tarea quedó en localStorage con formato local (e.g.
 * "13/5/2026, 1:01:30" producido por toLocaleString), el upsert falla y
 * envenena el batch entero.
 *
 * Esta función acepta cualquier entrada y garantiza un ISO string válido.
 */
export function toIsoOrNow(value: unknown): string {
  if (typeof value === "string" && value.length > 0) {
    const d = new Date(value);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  return new Date().toISOString();
}

/** Variante que preserva null/undefined (para campos opcionales como completedAt). */
export function toIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  return null;
}
