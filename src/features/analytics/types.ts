import { z } from "zod";

// ─── Zod schemas (validación al cargar archivos) ─────────────────────────────

export const TaskDetailSchema = z.object({
  texto: z.string(),
  completada: z.boolean(),
  fallida: z.boolean().default(false),
  categoria: z.string().default(""),
  prioridad: z.enum(["critica", "alta", "media", "baja"]).default("media"),
  fechaLimite: z.string().default(""),
  notas: z.string().default(""),
  subtareas: z.number().default(0),
  subtareasCompletadas: z.number().default(0),
  tiempoEstimado: z.number().default(0),
  tiempoReal: z.number().default(0),
  // string y no enum, a proposito: un valor desconocido se lee como tope
  // (timeModeOf), igual que en la base. Antes este campo no estaba en el
  // schema y Zod lo BORRABA al subir el archivo a mano: el mismo dia quedaba
  // distinto segun se cargara por archivo o con "+ al Analizador".
  modoTiempo: z.string().default("limit"),
  // Derivado, para leer. El Analizador NO lo usa: recalcula desde los datos
  // crudos de arriba. Esta para que el archivo descargado se entienda solo.
  cumplimiento: z.number().nullable().optional(),
});

/**
 * El resumen es para LEER, no para calcular: el Analizador recalcula todo
 * desde `tareasDetalladas`. Si un numero del resumen se usara en el score, un
 * archivo viejo (con la formula de entonces) puntuaria distinto que uno nuevo
 * con las mismas tareas.
 */
export const ResumenSchema = z.object({
  totalTareas: z.number(),
  tareasCompletadas: z.number(),
  tareasFallidas: z.number().default(0),
  tareasPendientes: z.number(),
  tasaFinalizacion: z.number(),
  tareasConFecha: z.number().default(0),
  tareasVencidas: z.number().default(0),
  tareasConSubtareas: z.number().default(0),
  subtareasTotales: z.number().default(0),
  subtareasCompletadas: z.number().default(0),
  tasaSubtareas: z.number().default(0),
  horasEstimadas: z.number().default(0),
  horasCompletadas: z.number().default(0),
  horasFallidas: z.number().default(0),
  horasPendientes: z.number().default(0),
  // null cuando ninguna tarea del dia tiene tiempo para juzgar.
  cumplimientoPlan: z.number().nullable().optional(),
  tareasCompletadasPonderadas: z.number().optional(),
});

export const DayStatsSchema = z.object({
  fecha: z.string(),
  resumen: ResumenSchema,
  porCategoria: z.record(z.string(), z.number()),
  porPrioridad: z.object({
    critica: z.number().default(0),
    alta: z.number().default(0),
    media: z.number().default(0),
    baja: z.number().default(0),
  }),
  tareasDetalladas: z.array(TaskDetailSchema).default([]),
});

export const HistorialEntrySchema = z.object({
  // string desde la migración a Appwrite: el id era un bigint autoincremental
  // en Postgres y ahora es el $id del documento. Se trata como opaco.
  id: z.string(),
  data: DayStatsSchema,
  fechaSubida: z.string(),
  fechaArchivo: z.string(),
});

// ─── TypeScript types (inferidos de los schemas) ─────────────────────────────

export type TaskDetail = z.infer<typeof TaskDetailSchema>;
export type Resumen = z.infer<typeof ResumenSchema>;
export type DayStats = z.infer<typeof DayStatsSchema>;
export type HistorialEntry = z.infer<typeof HistorialEntrySchema>;

// ─── Tipo de salida del análisis ─────────────────────────────────────────────

export type Trend = "mejorando" | "empeorando" | "estable";

export interface DailyScore {
  fecha: string;
  score: number;
}

export interface CategoryStats {
  categoria: string;
  tareasTotal: number;
  tareasCompletadas: number;
  tasaCompletion: number;
}

export interface RoutineTaskStats {
  /** Nombre sin horarios, como aparece la última vez. */
  nombre: string;
  /** Días en que se tildó, de los días en que estuvo en la lista. */
  hechas: number;
  dias: number;
  /** Días SEGUIDOS del calendario sin tildarla, hasta ayer. 0 si la última
   *  falta es vieja o si hay un día sin cargar en el medio. */
  faltasSeguidas: number;
}

export interface WeekdayStats {
  dia: string;
  avgScore: number;
  dias: number;
}

export interface PerformanceAnalysis {
  totalDias: number;
  periodo: string;
  // Tiempo. cumplimientoPlan es null si ninguna tarea del período tiene
  // tiempo para juzgar (mostrar 0% acusaría de algo que no se midió).
  cumplimientoPlan: number | null;
  tiempoTotalEstimado: number;
  tiempoTotalReal: number;
  // Tareas
  exitoTareas: number;
  /** Las tareas sin tiempo (desayunar, el ejercicio): la parte rutina del
   *  score de cada día, acá sumada en el período. tasa es null si no hubo. */
  rutina: { hechas: number; total: number; tasa: number | null };
  /** Cada tarea de rutina en el período (ver computeRoutineStats). */
  rutinaPorTarea: RoutineTaskStats[];
  diasProductivos: number;
  diasNoProductivos: number;
  // Score
  score: number;
  nivel: string;
  tier: string;
  evaluacion: string;
  // Consistencia
  consistencia: number | null;
  consistenciaDescripcion: string;
  // Racha
  rachaActual: number;
  rachaMaxima: number;
  // Tendencia
  tendencia: Trend;
  // Categorías
  categorias: CategoryStats[];
  categoriaMasUsada: string;
  categoriaMejorTasa: string;
  categoriaPeorTasa: string;
  // Días de la semana
  mejorDiaSemana: string;
  peorDiaSemana: string;
  // Scores por día (para gráfico)
  dailyScores: DailyScore[];
  // Recomendaciones
  recomendaciones: string[];
}
