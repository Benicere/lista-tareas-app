import { Task, SortDirection } from "../types";
import { parseTaskDate } from "../../../shared/lib/dates";

const PRIORITY_VALUES: Record<string, number> = { critica: 4, alta: 3, media: 2, baja: 1 };

/**
 * Ordena tareas segun el criterio dado. NO muta el array de entrada.
 * Soporta los criterios viejos en espanol y los nuevos en ingles para compat.
 */
export const sortTasks = (
  tasks: Task[],
  criterio: string | null,
  direction: SortDirection
): Task[] => {
  if (!criterio) return tasks;
  const dirFactor = direction === "asc" ? 1 : -1;

  return [...tasks].sort((a, b) => {
    if (criterio === "alfabético" || criterio === "alphabetical") {
      return a.text.toLowerCase().localeCompare(b.text.toLowerCase()) * dirFactor;
    }

    if (criterio === "prioridad" || criterio === "priority") {
      const va = PRIORITY_VALUES[a.priority] || 0;
      const vb = PRIORITY_VALUES[b.priority] || 0;
      return (va - vb) * dirFactor;
    }

    if (criterio === "fecha" || criterio === "dueDate") {
      const da = parseTaskDate(a.dueDate);
      const db = parseTaskDate(b.dueDate);
      // tareas sin fecha al final
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return (da.getTime() - db.getTime()) * dirFactor;
    }

    if (criterio === "createdAt") {
      return (
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dirFactor
      );
    }

    return 0;
  });
};
