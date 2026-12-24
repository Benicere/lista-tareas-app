/**
 * Validación de un archivo de tareas importado.
 *
 * Vivía adentro de ImportExportButtons, así que el import del menú mobile
 * (Navbar) no podía usarla y hacía `JSON.parse` a secas: un archivo con el
 * formato equivocado no agregaba nada y no decía por qué. Dos caminos para la
 * misma acción, y el que menos validaba era el del celular.
 *
 * Es pura y sin React a propósito (el cálculo va separado del I/O): la usan el
 * componente de escritorio y el menú mobile, y se puede testear sin DOM.
 */

/** Una tarea del archivo tiene, como mínimo, estos campos con estos tipos. */
export function isValidTaskArray(data: unknown): data is Record<string, unknown>[] {
  if (!Array.isArray(data)) return false;
  return data.every(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.text === "string" &&
      typeof item.completed === "boolean" &&
      typeof item.category === "string" &&
      typeof item.priority === "string" &&
      Array.isArray(item.subtasks)
  );
}

export interface ParsedImport {
  ok: boolean;
  tasks?: Record<string, unknown>[];
  /** Mensaje listo para mostrarle al usuario. Nunca vacío si `ok` es false. */
  error?: string;
}

/**
 * Texto de un archivo → tareas validadas, o el motivo del rechazo.
 *
 * Distingue "no es JSON" de "es JSON pero no son tareas": son dos errores que
 * el usuario arregla distinto, y colapsarlos en "archivo inválido" obliga a
 * adivinar cuál de los dos fue.
 */
export function parseTasksFile(text: string): ParsedImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "El archivo no es un JSON válido." };
  }
  if (!isValidTaskArray(data)) {
    return {
      ok: false,
      error: "El archivo no tiene el formato de una lista de tareas exportada.",
    };
  }
  return { ok: true, tasks: data };
}
