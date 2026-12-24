import { Task, Priority } from "../../tasks/types";
import { completionWeightOf, hasTime, timeComplianceOf, timeModeOf, timeScoreOf } from "../../tasks/utils/taskTimeGoal";

/**
 * Los números del día, de una lista de tareas. Los usan la tarjeta de
 * Estadísticas, el JSON que va al Analizador y el CSV: antes la tarjeta los
 * calculaba en el componente y el JSON los repetía al lado, y cualquier
 * cambio había que hacerlo en los dos lugares.
 *
 * `isOverdue` entra como dato: "vencida" depende de qué día es hoy, y así se
 * puede reconstruir un día pasado con su propio "hoy".
 */
export const computeDayMetrics = (tasks: Task[], isOverdue: (t: Task) => boolean) => {
  const total     = tasks.length;
  const completed = tasks.filter(t => t.completed).length;
  const failed    = tasks.filter(t => t.failed).length;
  // Ponderado: una meta cumplida a medias cuenta su fracción (20 de 90 = 0.25).
  const completedWeighted = Math.round(tasks.reduce((a, t) => a + completionWeightOf(t), 0) * 100) / 100;

  const byPriority: Record<Priority, number> = { critica: 0, alta: 0, media: 0, baja: 0 };
  for (const t of tasks) byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;

  const withTime = tasks.filter(hasTime);
  const subtasksTotal     = tasks.reduce((a, t) => a + (t.subtasks?.length || 0), 0);
  const subtasksCompleted = tasks.reduce((a, t) => a + (t.subtasks?.filter(s => s.completed).length || 0), 0);
  const minutesEstimated  = withTime.reduce((a, t) => a + (t.estimatedTime || 0), 0);
  const minutesCompleted  = withTime.filter(t => t.completed).reduce((a, t) => a + (t.actualTime || 0), 0);
  const minutesFailed     = withTime.filter(t => t.failed).reduce((a, t) => a + (t.actualTime || 0), 0);

  return {
    total, completed, failed, completedWeighted,
    pending: total - completed - failed,
    completionRate: total > 0 ? Math.round((completedWeighted / total) * 100) : 0,
    byPriority,
    withoutCategory: tasks.filter(t => !t.category).length,
    withDueDate: tasks.filter(t => t.dueDate).length,
    overdue: tasks.filter(isOverdue).length,
    withSubtasks: tasks.filter(t => t.subtasks?.length > 0).length,
    subtasksTotal, subtasksCompleted,
    subtasksRate: subtasksTotal > 0 ? Math.round((subtasksCompleted / subtasksTotal) * 100) : 0,
    withTime: withTime.length,
    minutesEstimated,
    minutesActual: withTime.reduce((a, t) => a + (t.actualTime || 0), 0),
    minutesCompleted, minutesFailed,
    // El mismo "Cumplimiento" que el Analizador: promedio por tarea, con tope
    // y objetivo leídos cada uno a su manera. Antes era minutos hechos sobre
    // fijados, sin techo (el doble de tiempo daba 200%).
    timeCompliance: timeComplianceOf(tasks),
  };
};

/** El JSON de un día para el Analizador (y para descargar). */
export const buildDayStats = (
  tasks: Task[],
  opts: { fecha: string; categories: string[]; isOverdue: (t: Task) => boolean }
) => {
  const m = computeDayMetrics(tasks, opts.isOverdue);
  const porCategoria = opts.categories.reduce((acc, cat) => {
    acc[cat] = tasks.filter(t => t.category === cat).length;
    return acc;
  }, {} as Record<string, number>);

  return {
    fecha: opts.fecha,
    resumen: {
      totalTareas: m.total,
      tareasCompletadas: m.completed,
      tareasCompletadasPonderadas: m.completedWeighted,
      tareasFallidas: m.failed,
      tareasPendientes: m.pending,
      tasaFinalizacion: m.completionRate,
      tareasConFecha: m.withDueDate,
      tareasVencidas: m.overdue,
      tareasConSubtareas: m.withSubtasks,
      subtareasTotales: m.subtasksTotal,
      subtareasCompletadas: m.subtasksCompleted,
      tasaSubtareas: m.subtasksRate,
      horasEstimadas: Math.round(m.minutesEstimated / 60),
      horasCompletadas: Math.round(m.minutesCompleted / 60),
      horasFallidas: Math.round(m.minutesFailed / 60),
      horasPendientes: Math.round((m.minutesEstimated - m.minutesCompleted - m.minutesFailed) / 60),
      cumplimientoPlan: m.timeCompliance,
    },
    porCategoria,
    porPrioridad: m.byPriority,
    tareasDetalladas: tasks.map(t => ({
      texto: t.text,
      completada: t.completed,
      fallida: t.failed,
      categoria: t.category || "",
      prioridad: t.priority,
      fechaLimite: t.dueDate || "",
      notas: t.notes || "",
      subtareas: t.subtasks?.length || 0,
      subtareasCompletadas: t.subtasks?.filter(s => s.completed).length || 0,
      tiempoEstimado: t.estimatedTime || 0,
      tiempoReal: t.actualTime || 0,
      modoTiempo: timeModeOf(t),
      cumplimiento: timeScoreOf(t)?.quarters ?? null,
    })),
  };
};
