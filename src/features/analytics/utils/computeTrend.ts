import { DailyScore, Trend } from "../types";
import { dayNumber } from "./dayKey";

/**
 * Tendencia por regresión lineal (mínimos cuadrados) del score contra la
 * FECHA. Antes el eje era el número de carga: dos días cargados con un mes de
 * diferencia contaban como consecutivos, y el umbral "puntos por día" en
 * realidad era "puntos por carga".
 *
 * Umbral: ±0.5 puntos por día del calendario para declarar tendencia.
 */
export const computeTrend = (dailyScores: DailyScore[]): Trend => {
  const puntos = dailyScores
    .map((d) => ({ x: dayNumber(d.fecha), y: d.score }))
    .filter((p) => !isNaN(p.x));
  if (puntos.length < 3) return "estable";

  const n = puntos.length;
  const x0 = Math.min(...puntos.map((p) => p.x));
  const xs = puntos.map((p) => p.x - x0);
  const ys = puntos.map((p) => p.y);

  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((acc, x, i) => acc + x * ys[i], 0);
  const sumXX = xs.reduce((acc, x) => acc + x * x, 0);

  const den = n * sumXX - sumX * sumX;
  if (den === 0) return "estable";
  const slope = (n * sumXY - sumX * sumY) / den;

  if (slope > 0.5) return "mejorando";
  if (slope < -0.5) return "empeorando";
  return "estable";
};
