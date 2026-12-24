/**
 * Tipos del dominio "tareas".
 * Single source of truth: si tocas un campo, tocas aqui.
 */

export type Priority = "baja" | "media" | "alta" | "critica";

export type ListType = "hoy" | "mañana" | "1" | "2" | "3" | "4" | "5" | "6" | "7";

/**
 * Que significa `estimatedTime`:
 *   "limit"  — tope: "que no me lleve mas de 90". Terminar antes es GANAR.
 *   "target" — objetivo: "voy a estudiar 90". Terminar antes es INCUMPLIR.
 * Default "limit" (lo que significo siempre). Ver utils/taskTimeGoal.ts.
 */
export type TimeMode = "limit" | "target";

/** Lista activa de la UI. Incluye "checklists" como pseudo-lista. */
export type ActiveList = ListType | "checklists";

export interface SubTask {
  id: string;
  text: string;
  completed: boolean;
  createdAt?: string;
}

export interface Task {
  id: string;
  text: string;
  completed: boolean;
  failed: boolean;
  category: string;
  priority: Priority;
  dueDate: string | null;
  notes: string;
  createdAt: string;
  completedAt?: string | null;
  subtasks: SubTask[];
  expanded?: boolean;
  order?: number;
  listType: ListType;
  // Tracking de tiempo
  estimatedTime?: number;
  actualTime?: number;
  timeMode?: TimeMode;
  timeTracking?: boolean;
  timeStart?: string | null;
}

export type TaskStatus = "todas" | "completadas" | "pendientes" | "vencidas" | "fallidas";
export type SortBy = "fecha" | "prioridad" | "alfabético" | "dueDate" | null;
export type SortDirection = "asc" | "desc";

export interface TaskFilters {
  status: TaskStatus;
  category: string | null;
  priority: Priority | null;
  searchTerm: string;
  sortBy: SortBy;
  sortDirection: SortDirection;
}

export interface TaskStats {
  total: number;
  completed: number;
  /** Completadas ponderadas: una meta hecha a medias cuenta su fraccion. */
  completedWeighted: number;
  pending: number;
  overdue: number;
  completionRate: number;
  categoryDistribution: Record<string, number>;
  priorityDistribution: Record<Priority, number>;
}

/** Payload para crear una tarea. */
export interface NewTaskInput {
  text: string;
  priority?: Priority;
  dueDate?: string | null;
  category?: string;
  notes?: string;
  estimatedTime?: number;
  timeMode?: TimeMode;
}
