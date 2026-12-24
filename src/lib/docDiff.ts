/**
 * Comparación de documentos para el diff sync.
 *
 * Los tres endpoints que sincronizan sets completos (tasks, checklists, events)
 * necesitan la misma pregunta: "¿este documento cambió respecto de lo que ya
 * está en la base?". Si no cambió, se saltea la escritura — que es lo que
 * mantiene cerrada la ventana de inconsistencia (ver syncVersion.ts).
 *
 * Vive acá y no en cada route porque estaba copiado en los tres (y una cuarta
 * vez dentro de su propio test, que es peor: un test que verifica su propia
 * copia pasa en verde aunque producción se rompa). Principio 1 de la lista de
 * alpha_bot: un dato en un solo lugar — incluso cuando el "dato" es una regla
 * de comparación.
 */

/**
 * Campos cuyo valor es un instante y hay que comparar como tal, no como string.
 * Appwrite devuelve las datetime normalizadas ("+00:00" en vez de "Z"), así que
 * comparar el texto crudo marcaría como "cambiado" un documento idéntico y el
 * diff sync reescribiría todo en cada flush.
 */
const isTimestampKey = (key: string): boolean => key.endsWith("_at") || key === "time_start";

/**
 * True si `next` no aporta ningún cambio sobre `existing`.
 *
 * Sólo mira las claves de `next`: los campos que Appwrite agrega por su cuenta
 * ($id, $createdAt, permisos) no cuentan como diferencia.
 */
export function unchanged(
  existing: Record<string, unknown>,
  next: Record<string, unknown>
): boolean {
  for (const [k, v] of Object.entries(next)) {
    const cur = existing[k];
    if (isTimestampKey(k)) {
      const a = v ? new Date(v as string).getTime() : null;
      const b = cur ? new Date(cur as string).getTime() : null;
      if (a !== b) return false;
      continue;
    }
    if (cur !== v) return false;
  }
  return true;
}
