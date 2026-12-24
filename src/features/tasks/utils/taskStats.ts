import { Task, TaskStats, Priority } from "../types";
import { isTaskOverdue } from "./taskOverdue";
import { completionWeightOf } from "./taskTimeGoal";

/** Calcula estadisticas agregadas para una lista de tareas. */
export const computeTaskStats = (tasks: Task[]): TaskStats => {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  // Una meta cumplida a medias no vale una tarea entera: 20 de 90 cuenta 0.25.
  // El peso sale de actualTime/estimatedTime, no de un campo nuevo.
  const completedWeighted = tasks.reduce((a, t) => a + completionWeightOf(t), 0);
  const pending = tasks.filter((t) => !t.completed && !t.failed).length;
  const overdue = tasks.filter((t) => !t.completed && isTaskOverdue(t)).length;
  const completionRate = total > 0 ? Math.round((completedWeighted / total) * 100) : 0;

  const categoryDistribution: Record<string, number> = {};
  const priorityDistribution: Record<Priority, number> = { critica: 0, alta: 0, media: 0, baja: 0 };

  for (const t of tasks) {
    if (t.category) {
      categoryDistribution[t.category] = (categoryDistribution[t.category] || 0) + 1;
    }
    priorityDistribution[t.priority] = (priorityDistribution[t.priority] || 0) + 1;
  }

  return {
    total,
    completed,
    completedWeighted: Math.round(completedWeighted * 100) / 100,
    pending,
    overdue,
    completionRate,
    categoryDistribution,
    priorityDistribution,
  };
};
