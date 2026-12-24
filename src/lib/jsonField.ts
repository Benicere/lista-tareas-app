/**
 * Serialización de campos JSON.
 *
 * Appwrite no tiene jsonb: subtasks, items y data van como String con JSON
 * serializado. El serializar/deserializar vive acá (lo usan los endpoints),
 * así el cliente sigue recibiendo arrays/objetos reales y no se entera.
 *
 * Defensivo a propósito: un campo corrupto NO debe tumbar el request entero.
 * Con Postgres una sola fila mal formada envenenaba el batch completo con 500
 * (bug #2 de DEBUGGING_SYNC.md). Acá preferimos degradar a un valor vacío
 * antes que perder todo lo demás.
 */

/** Objeto/array → string para guardar en Appwrite. */
export function serializeJson(value: unknown, fallback = "[]"): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "string") {
    // Ya viene serializado (ej. un re-save de datos leídos de la DB).
    // Validamos que sea JSON parseable para no guardar basura.
    try {
      JSON.parse(value);
      return value;
    } catch {
      return fallback;
    }
  }
  try {
    return JSON.stringify(value);
  } catch {
    // Referencias circulares u objetos no serializables.
    return fallback;
  }
}

/** String de Appwrite → array. Nunca tira: ante duda, array vacío. */
export function parseJsonArray<T = unknown>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== "string" || value === "") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** String de Appwrite → objeto/valor arbitrario. Nunca tira. */
export function parseJsonValue<T = unknown>(value: unknown, fallback: T): T {
  if (typeof value !== "string") {
    return value === undefined || value === null ? fallback : (value as T);
  }
  if (value === "") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/**
 * Tope de tamaño de documento en Appwrite. El límite real ronda 1MB; dejamos
 * margen para el resto de los atributos y el overhead del documento.
 */
export const MAX_JSON_FIELD_BYTES = 900_000;

export function jsonFieldTooLarge(serialized: string): boolean {
  return Buffer.byteLength(serialized, "utf8") > MAX_JSON_FIELD_BYTES;
}
