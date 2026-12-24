import { DailyScore, WeekdayStats } from "../types";
import { parseFecha } from "./dayKey";

/**
 * Gap mínimo (en puntos de avgScore) para reportar un mejor/peor día en la
 * grilla de patrones. Por debajo, todos los días rinden parecido y mostrar
 * "Lunes mejor que Martes" por 1 punto sería ruido.
 *
 * Es un umbral DISTINTO al de generateRecommendations (regla 10, gap >= 15 y
 * >= 7 días): aquel decide si vale escribir una recomendación accionable;
 * este, más laxo, solo decide qué texto poner en el chip de la grilla. Dos
 * consumidores, dos propósitos. Ver AUDITORIA.md §F2.
 */
const WEEKDAY_GAP_MIN = 5;

/**
 * Agrupa scores por día de la semana y calcula promedio.
 * Devuelve mejor y peor día, solo si hay diferencia real (>= WEEKDAY_GAP_MIN).
 */
export const computeWeekdayStats = (
  dailyScores: DailyScore[]
): { stats: WeekdayStats[]; mejorDia: string; peorDia: string } => {
  const buckets: Record<string, number[]> = {};

  for (const { fecha, score } of dailyScores) {
    const date = parseFecha(fecha);
    if (isNaN(date.getTime())) continue;
    const dia = date.toLocaleDateString("es-ES", { weekday: "long" });
    if (!buckets[dia]) buckets[dia] = [];
    buckets[dia].push(score);
  }

  const stats: WeekdayStats[] = Object.entries(buckets).map(([dia, scores]) => ({
    dia,
    avgScore: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
    dias: scores.length,
  })).sort((a, b) => b.avgScore - a.avgScore);

  if (stats.length === 0) return { stats, mejorDia: "N/A", peorDia: "N/A" };
  if (stats.length === 1) return { stats, mejorDia: stats[0].dia, peorDia: stats[0].dia };

  const mejorDia = stats[0].dia;
  const peorDia = stats[stats.length - 1].dia;

  // Solo reportar diferencia si hay gap real (evita "Lunes es mejor que Martes por 1 punto")
  const gap = stats[0].avgScore - stats[stats.length - 1].avgScore;
  if (gap < WEEKDAY_GAP_MIN) return { stats, mejorDia: "Similar todos los días", peorDia: "Similar todos los días" };

  return { stats, mejorDia, peorDia };
};
