import { Task, TaskFilters, ActiveList } from "../types";
import { isTaskOverdue } from "./taskOverdue";
import { sortTasks } from "./taskSort";

/**
 * Aplica filtros + ordenamiento a una lista de tareas.
 * Funcion pura: testeable sin React.
 */
export const applyTaskFilters = (
  tasks: Task[],
  filters: TaskFilters,
  activeList: ActiveList
): Task[] => {
  let result = tasks;

  // 1) Lista activa (no aplica si estamos en checklists)
  if (activeList !== "checklists") {
    result = result.filter((t) => t.listType === activeList);
  }

  // 2) Estado
  switch (filters.status) {
    case "completadas":
      result = result.filter((t) => t.completed);
      break;
    case "pendientes":
      result = result.filter((t) => !t.completed && !t.failed);
      break;
    case "vencidas":
      result = result.filter((t) => !t.completed && isTaskOverdue(t));
      break;
    case "fallidas":
      result = result.filter((t) => t.failed);
      break;
    // "todas" -> sin filtro
  }

  // 3) Categoria. "sin-categoria" es el marcador de UI para "sin categoría
  // asignada" (la representación interna es el string vacío).
  if (filters.category === "sin-categoria") {
    result = result.filter((t) => !t.category);
  } else if (filters.category) {
    result = result.filter((t) => t.category === filters.category);
  }

  // 4) Prioridad
  if (filters.priority) {
    result = result.filter((t) => t.priority === filters.priority);
  }

  // 5) Search
  const term = filters.searchTerm.trim().toLowerCase();
  if (term) {
    result = result.filter(
      (t) =>
        t.text.toLowerCase().includes(term) ||
        (t.notes || "").toLowerCase().includes(term) ||
        (t.category || "").toLowerCase().includes(term)
    );
  }

  // 6) Sort
  if (filters.sortBy) {
    result = sortTasks(result, filters.sortBy, filters.sortDirection);
  }

  return result;
};
