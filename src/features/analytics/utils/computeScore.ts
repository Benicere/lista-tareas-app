import { DayStats, DailyScore, HistorialEntry, TaskDetail, Trend } from "../types";
import {
  ScorableTask, completionWeightOf, doneFractionOf, hasTime,
} from "../../tasks/utils/taskTimeGoal";
import { dayNumber } from "./dayKey";

/**
 * Una tarea del JSON del día, en la forma que entienden las funciones de
 * tiempo de la lista. El Analizador puntúa con LAS MISMAS funciones que la
 * app: si cada lado tuviera su fórmula, el tope/objetivo se podía arreglar en
 * uno y quedar viejo en el otro, que es justo lo que pasó.
 */
export const detailToTask = (d: TaskDetail): ScorableTask => ({
  completed: !!d.completada,
  estimatedTime: d.tiempoEstimado || 0,
  actualTime: d.tiempoReal || 0,
  timeMode: d.modoTiempo === "target" ? "target" : "limit",
});

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Todas las tareas del período, en la forma de la lista. */
export const periodTasks = (days: DayStats[]): ScorableTask[] =>
  days.flatMap((d) => d.tareasDetalladas || []).map(detailToTask);

/**
 * La RUTINA: las tareas sin tiempo. Lo diario que no se mide en minutos pero
 * importa (desayunar, el ejercicio). Se mide en hecho o no hecho.
 */
export const routineOf = (tareas: ScorableTask[]): { hechas: number; total: number } => {
  const rutina = tareas.filter((t) => !hasTime(t));
  return { hechas: rutina.filter((t) => t.completed).length, total: rutina.length };
};

/** Parte TIEMPO del día, 0-100: minutos hechos sobre minutos planeados, solo
 *  con las tareas con tiempo. null si no hay ninguna. "Parte hecha" es
 *  `doneFractionOf`: en un objetivo los minutos reales (tildado o no), en un
 *  tope 1 si lo terminaste sin pasarte y tope/real si te pasaste. */
const timePartOf = (tareas: ScorableTask[]): number | null => {
  const conTiempo = tareas.filter(hasTime);
  if (conTiempo.length === 0) return null;
  const planeado = conTiempo.reduce((a, t) => a + (t.estimatedTime as number), 0);
  const hecho = conTiempo.reduce((a, t) => a + (t.estimatedTime as number) * doneFractionOf(t), 0);
  return (hecho / planeado) * 100;
};

/** Parte RUTINA del día, 0-100: tareas sin tiempo tildadas. null si no hay. */
const routinePartOf = (tareas: ScorableTask[]): number | null => {
  const { hechas, total } = routineOf(tareas);
  return total > 0 ? (hechas / total) * 100 : null;
};

/**
 * Score de UN día, 0-100: el promedio de las dos partes, con el mismo peso.
 *
 *   tiempo: lo que se planeó en minutos (la facultad), minutos hechos sobre
 *           planeados.
 *   rutina: lo que se cumple sin medir tiempo (desayunar, el ejercicio),
 *           tildadas sobre total.
 *
 * Si el día no tiene una de las dos, el score es la otra. Cada cosa se mide
 * en lo suyo y ninguna tarea recibe una duración inventada. El 50/50 es una
 * elección, no un dato: es la que no pone una parte por encima de la otra.
 *
 * Historia, para no volver atrás (todo el 2026-10-03):
 *   - "60% tiempo + 40% tareas" castigaba terminar antes un tope, restaba dos
 *     veces un objetivo a medias, y estimar UNA tarea cambiaba la fórmula.
 *   - Promedio simple por tarea: permisivo, el desayuno pesaba lo mismo que
 *     cinco horas de facultad (0 de 420 minutos de estudio daba 67).
 *   - Tareas sin tiempo como 5 minutos: una duración inventada.
 *   - Solo tiempo, rutina aparte: el desayuno y el ejercicio dejaban de
 *     contar, y para Augusto tildarlos es haber hecho bien las cosas.
 *
 * Un archivo sin detalle de tareas (muy viejo) cae a la tasa del resumen,
 * que es lo único que trae.
 */
export const computeDailyScore = (day: DayStats): number => {
  const tareas = (day.tareasDetalladas || []).map(detailToTask);
  if (tareas.length === 0) return clamp(Math.round(day.resumen?.tasaFinalizacion || 0), 0, 100);
  const partes = [timePartOf(tareas), routinePartOf(tareas)].filter((p): p is number => p !== null);
  return Math.round(mean(partes)); // las dos partes ya están en 0-100
};

/** Tasa de finalización del día, 0-100, con metas a medias por su fracción.
 *  Es la misma cuenta que "Finalización" en Estadísticas, recalculada desde
 *  las tareas para que los días viejos (sin ponderar) sumen igual que los
 *  nuevos. */
export const dayCompletionRate = (day: DayStats): number => {
  const tareas = day.tareasDetalladas || [];
  if (tareas.length === 0) return clamp(Math.round(day.resumen?.tasaFinalizacion || 0), 0, 100);
  return Math.round(mean(tareas.map((t) => completionWeightOf(detailToTask(t)))) * 100);
};

/** Scores por día ordenados cronológicamente (para gráfico y análisis). */
export const computeDailyScores = (historial: HistorialEntry[]): DailyScore[] =>
  [...historial]
    .sort((a, b) => dayNumber(a.fechaArchivo) - dayNumber(b.fechaArchivo))
    .map((entry) => ({ fecha: entry.fechaArchivo, score: computeDailyScore(entry.data) }));

/**
 * Score del período: media de los días, más dos ajustes chicos.
 *
 *   consistencia: hasta ±5, PROPORCIONAL a la media. Antes premiaba la
 *     regularidad sola, y diez días con 10 se llevaban el bonus máximo: ser
 *     parejamente malo no es un mérito.
 *   tendencia: ±4 si mejora o empeora.
 *
 * Los ajustes entran DE A POCO: nada con 2 días, entero desde el 7mo. Antes
 * se prendían de golpe al tercer día y el score podía saltar sin que
 * cambiara nada. El bonus por "más días buenos que malos" se fue: lo dice ya
 * la media, y contarlo aparte era sumar dos veces lo mismo.
 */
export const computeAggregateScore = (
  dailyScores: number[],
  consistencia: number | null,
  tendencia: Trend
): number => {
  if (dailyScores.length === 0) return 0;
  const base = mean(dailyScores);
  const peso = clamp((dailyScores.length - 2) / 5, 0, 1);

  const consistenciaBonus = clamp(((consistencia ?? 50) - 50) / 10, -5, 5) * (base / 100);
  const tendenciaBonus = tendencia === "mejorando" ? 4 : tendencia === "empeorando" ? -4 : 0;

  return clamp(Math.round(base + peso * (consistenciaBonus + tendenciaBonus)), 0, 100);
};

/** Umbral de "día productivo". Lo usan la racha, el conteo de días y las
 *  recomendaciones: un solo número para que no se desincronicen. */
export const PRODUCTIVE_THRESHOLD = 50;

/**
 * 5 tiers tipo gaming (S/A/B/C/D) + etiqueta descriptiva.
 * El número es la fuente de verdad; el tier es un marcador rápido de calidad.
 */
export const scoreToNivel = (
  score: number
): { nivel: string; tier: string; evaluacion: string } => {
  if (score >= 80) return { nivel: "Excelente", tier: "S", evaluacion: "Rendimiento muy alto" };
  if (score >= 60) return { nivel: "Bueno",     tier: "A", evaluacion: "Rendimiento sólido" };
  if (score >= 40) return { nivel: "Regular",   tier: "B", evaluacion: "Rendimiento medio" };
  if (score >= 20) return { nivel: "Bajo",      tier: "C", evaluacion: "Rendimiento por debajo de lo habitual" };
  return              { nivel: "Muy bajo",  tier: "D", evaluacion: "Rendimiento muy reducido" };
};
