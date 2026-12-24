import { DailyScore } from "../types";
import { dayNumber, trailingCalendarRun } from "./dayKey";
import { PRODUCTIVE_THRESHOLD } from "./computeScore";

/**
 * Racha actual y máxima de días productivos SEGUIDOS EN EL CALENDARIO.
 *
 * Antes contaba cargas consecutivas, no días: si no cargabas nada durante una
 * semana, la racha "de días seguidos" seguía viva. Ahora un día sin cargar
 * corta la racha, igual que un día malo.
 *
 * La actual es la que termina en la última carga, y solo si esa carga es de
 * hoy o de ayer: si la última es de hace una semana, hoy no hay racha. Ayer
 * cuenta porque el día de hoy todavía no terminó y no se cargó.
 *
 * `todayKey` entra como dato (yyyy-MM-dd local), como la hora en la línea de
 * ahora de la agenda: así se testea cualquier día sin congelar el reloj.
 */
export const computeStreak = (
  dailyScores: DailyScore[],
  todayKey: string,
  threshold = PRODUCTIVE_THRESHOLD
): { rachaActual: number; rachaMaxima: number } => {
  const dias = dailyScores
    .map((d) => ({ n: dayNumber(d.fecha), ok: d.score >= threshold }))
    .filter((d) => !isNaN(d.n))
    .sort((a, b) => a.n - b.n);

  let rachaMaxima = 0;
  let rachaTemp = 0;
  dias.forEach((d, i) => {
    if (i > 0 && d.n - dias[i - 1].n > 1) rachaTemp = 0;
    rachaTemp = d.ok ? rachaTemp + 1 : 0;
    rachaMaxima = Math.max(rachaMaxima, rachaTemp);
  });

  return { rachaActual: trailingCalendarRun(dias, dayNumber(todayKey)), rachaMaxima };
};
