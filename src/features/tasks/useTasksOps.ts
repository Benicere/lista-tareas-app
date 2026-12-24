import { Dispatch, SetStateAction } from "react";
import { Task, SubTask, Priority, ListType, NewTaskInput } from "./types";
import { generateTaskId } from "./utils/taskId";
import { formatTaskDate } from "../../shared/lib/dates";
import { timeModeOf } from "./utils/taskTimeGoal";

const PRIORITIES: Priority[] = ["critica", "alta", "media", "baja"];

/**
 * Encapsula todas las operaciones sobre tareas individuales y sus subtareas.
 * Acepta un callback opcional `afterMutation` (ej. saveToHistory).
 *
 * Diseno: cada metodo recibe el estado previo via setTasks((prev) => ...)
 * para evitar staleness en closures.
 */
export const useTasksOps = (
  setTasks: Dispatch<SetStateAction<Task[]>>,
  afterMutation?: () => void
) => {
  const mutate = (fn: (prev: Task[]) => Task[]) => {
    setTasks(fn);
    afterMutation?.();
  };

  // ---------- CRUD ----------

  const addTask = (input: NewTaskInput & { listType?: ListType }, fallbackList: ListType): void => {
    if (!input.text.trim()) return;
    let formattedDueDate: string | null = null;
    if (input.dueDate) {
      formattedDueDate =
        typeof input.dueDate === "string" ? input.dueDate : formatTaskDate(input.dueDate);
    }
    const newTask: Task = {
      id: generateTaskId(),
      text: input.text,
      completed: false,
      failed: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
      category: input.category || "",
      priority: input.priority || "media",
      dueDate: formattedDueDate,
      notes: input.notes || "",
      subtasks: [],
      expanded: false,
      listType: input.listType || fallbackList,
      estimatedTime: input.estimatedTime || 0,
      actualTime: 0,
      timeMode: input.timeMode === "target" ? "target" : "limit",
      timeTracking: false,
      timeStart: null,
    };
    mutate((prev) => [...prev, { ...newTask, order: prev.length }]);
  };

  const toggleTask = (id: string): void => {
    mutate((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? new Date().toISOString() : null,
            }
          : t
      )
    );
  };

  const updateTask = (task: Task): void => {
    mutate((prev) => prev.map((t) => (t.id === task.id ? task : t)));
  };

  const editTask = (
    id: string,
    field: keyof Task,
    value: string | boolean | Priority | SubTask[] | null
  ): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [field]: value } : t))
    );
  };

  const removeTask = (id: string): void => {
    mutate((prev) => prev.filter((t) => t.id !== id));
  };

  const clearCompletedTasks = (): void => {
    mutate((prev) => prev.filter((t) => !t.completed));
  };

  /**
   * Marca como completadas todas las tareas pendientes de la lista activa.
   * Respeta las tareas marcadas como "failed" (no las pisa).
   */
  const markAllInList = (activeList: ListType): void => {
    const stamp = new Date().toISOString();
    mutate((prev) =>
      prev.map((t) => {
        if (t.listType !== activeList) return t;
        if (t.failed) return t;
        if (t.completed) return t;
        return { ...t, completed: true, completedAt: stamp };
      })
    );
  };

  /**
   * Resetea TODAS las tareas de la lista activa a pendientes:
   * limpia `completed` y `failed`. Útil para volver a empezar el día/lista.
   */
  const unmarkAllInList = (activeList: ListType): void => {
    mutate((prev) =>
      prev.map((t) => {
        if (t.listType !== activeList) return t;
        if (!t.completed && !t.failed) return t;
        return { ...t, completed: false, failed: false, completedAt: null };
      })
    );
  };

  const toggleExpanded = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, expanded: !t.expanded } : t))
    );
  };

  const toggleTaskPriority = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const idx = PRIORITIES.indexOf(t.priority);
        return { ...t, priority: PRIORITIES[(idx + 1) % PRIORITIES.length] };
      })
    );
  };

  const toggleTaskFailed = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const failed = !t.failed;
        // Fallida y completada son estados excluyentes: marcar fallida limpia
        // completed (antes una tarea completada podía quedar en ambos estados
        // a la vez y ensuciaba stats y filtros).
        return failed
          ? { ...t, failed, completed: false, completedAt: null }
          : { ...t, failed };
      })
    );
  };

  const changeTaskListType = (id: string, newListType: ListType): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, listType: newListType } : t))
    );
  };

  // ---------- Listas ----------

  /** Intercambia todas las tareas entre 'hoy' y 'mañana'. */
  const swapAllTasks = (): void => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.listType === "hoy") return { ...t, listType: "mañana" };
        if (t.listType === "mañana") return { ...t, listType: "hoy" };
        return t;
      })
    );
  };

  /**
   * Reordena las tareas dentro de una lista activa.
   *
   * Importante: reasignamos `order` 0..N a las tareas de la lista, no solo
   * cambiamos su posición en el array. Sin esto, el sync mandaba al server
   * los `task_order` viejos y el siguiente GET (que ordena por `task_order`)
   * devolvía el orden anterior, revirtiendo el drag & drop.
   */
  const reorderTasks = (activeList: ListType, startIndex: number, endIndex: number): void => {
    mutate((prev) => {
      const inList = prev.filter((t) => t.listType === activeList);
      const others = prev.filter((t) => t.listType !== activeList);
      const reordered = Array.from(inList);
      const [removed] = reordered.splice(startIndex, 1);
      reordered.splice(endIndex, 0, removed);
      const reindexed = reordered.map((t, i) => ({ ...t, order: i }));
      return [...others, ...reindexed];
    });
  };

  // ---------- Tracking de tiempo ----------

  const startTimeTracking = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, timeTracking: true, timeStart: new Date().toISOString() } : t
      )
    );
  };

  const stopTimeTracking = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id || !t.timeTracking || !t.timeStart) return t;
        const minutes = Math.floor(
          (Date.now() - new Date(t.timeStart).getTime()) / 60000
        );
        return {
          ...t,
          timeTracking: false,
          actualTime: (t.actualTime || 0) + minutes,
          timeStart: null,
        };
      })
    );
  };

  const updateEstimatedTime = (id: string, time: number): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, estimatedTime: time } : t))
    );
  };

  const updateActualTime = (id: string, time: number): void => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, actualTime: time } : t)));
  };

  /** Alterna entre tope ("limit") y objetivo ("target"). Ver taskTimeGoal.ts. */
  const toggleTimeMode = (id: string): void => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, timeMode: timeModeOf(t) === "target" ? "limit" : "target" } : t
      )
    );
  };

  // ---------- Subtareas ----------

  const updateSubtasks = (
    taskId: string,
    fn: (subs: SubTask[]) => SubTask[]
  ): void => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, subtasks: fn(t.subtasks || []) } : t))
    );
  };

  const addSubTask = (taskId: string, text: string): void => {
    if (!text.trim()) return;
    updateSubtasks(taskId, (subs) => [
      ...subs,
      { id: generateTaskId("subtask"), text, completed: false },
    ]);
  };

  const toggleSubTask = (taskId: string, subTaskId: string): void => {
    updateSubtasks(taskId, (subs) =>
      subs.map((s) => (s.id === subTaskId ? { ...s, completed: !s.completed } : s))
    );
  };

  const updateSubTask = (taskId: string, subTaskId: string, text: string): void => {
    updateSubtasks(taskId, (subs) =>
      subs.map((s) => (s.id === subTaskId ? { ...s, text } : s))
    );
  };

  const removeSubTask = (taskId: string, subTaskId: string): void => {
    updateSubtasks(taskId, (subs) => subs.filter((s) => s.id !== subTaskId));
  };

  return {
    addTask,
    toggleTask,
    updateTask,
    editTask,
    removeTask,
    clearCompletedTasks,
    markAllInList,
    unmarkAllInList,
    toggleExpanded,
    toggleTaskPriority,
    toggleTaskFailed,
    changeTaskListType,
    swapAllTasks,
    reorderTasks,
    startTimeTracking,
    stopTimeTracking,
    updateEstimatedTime,
    updateActualTime,
    toggleTimeMode,
    addSubTask,
    toggleSubTask,
    updateSubTask,
    removeSubTask,
  };
};
