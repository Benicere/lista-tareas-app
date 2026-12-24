/**
 * Fechas de día del Analizador. Un archivo es UN día del calendario local,
 * sin hora: todo lo de acá trabaja con año/mes/día sueltos.
 */

/** Año, mes y día de "yyyy-MM-dd" o "dd/MM/yyyy". null si no es una fecha. */
const partsOf = (fecha: string): [number, number, number] | null => {
  if (!fecha) return null;
  const s = String(fecha).trim();
  let y: number, m: number, d: number;
  if (s.includes("/")) {
    [d, m, y] = s.split("/").map((n) => parseInt(n, 10));
  } else {
    [y, m, d] = s.slice(0, 10).split("-").map((n) => parseInt(n, 10));
  }
  if (!y || !m || !d || m > 12 || d > 31) return null;
  return [y, m, d];
};

/**
 * Medianoche LOCAL del día. Antes se armaba con `new Date("2026-10-02")`, que
 * JavaScript lee como medianoche UTC: en Argentina eso es las 21hs del día
 * ANTERIOR, y todos los días de la semana del Analizador salían corridos uno
 * para atrás (el viernes figuraba como jueves).
 */
export const parseFecha = (fecha: string): Date => {
  const p = partsOf(fecha);
  return p ? new Date(p[0], p[1] - 1, p[2]) : new Date(0);
};

/** "yyyy-MM-dd", o null si no es una fecha válida. Es la clave de cada día en
 *  el historial: "01/10/2026" y "2026-10-01" son el mismo día y tienen que
 *  caer en la misma entrada. */
export const toDayKey = (fecha: string): string | null => {
  const p = partsOf(fecha);
  if (!p) return null;
  return `${p[0]}-${String(p[1]).padStart(2, "0")}-${String(p[2]).padStart(2, "0")}`;
};

/** Número de día corrido. La resta de dos da los días entre fechas, sin que el
 *  cambio de horario lo corra (por eso Date.UTC y no la hora local). */
export const dayNumber = (fecha: string): number => {
  const p = partsOf(fecha);
  return p ? Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86_400_000) : NaN;
};

/**
 * Largo de la racha de `ok` que termina en el último punto, contando días
 * SEGUIDOS del calendario. 0 si el último punto no es ok, si hay un día sin
 * cargar en el medio, o si el último punto es anterior a ayer (una racha que
 * terminó hace una semana no es "actual").
 *
 * Es la única regla de "días seguidos" del Analizador: la usan la racha de
 * días productivos y las faltas seguidas de la rutina. Escrita dos veces, las
 * dos copias se separaban en cuanto una cambiaba.
 */
export const trailingCalendarRun = (points: { n: number; ok: boolean }[], hoy: number): number => {
  const p = [...points].sort((a, b) => a.n - b.n);
  if (p.length === 0 || hoy - p[p.length - 1].n > 1) return 0;
  let run = 0;
  for (let i = p.length - 1; i >= 0 && p[i].ok; i--) {
    if (i < p.length - 1 && p[i + 1].n - p[i].n !== 1) break;
    run++;
  }
  return run;
};
