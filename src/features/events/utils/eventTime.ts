/**
 * Logica pura de tiempo de la agenda. Sin I/O, sin React (ver "el calculo va
 * separado del I/O" en health.test.ts).
 *
 * Decision clave: el tiempo se modela en MINUTOS DESDE MEDIANOCHE (0..1439),
 * no en celdas de hora. Por eso un evento de 13:17 a 16:49 se dibuja exacto:
 * el bloque se posiciona con `top = start * escala` y alto `duration * escala`.
 * Las lineas de hora son solo fondo, no contenedores.
 *
 * Las fechas son strings yyyy-MM-dd en hora LOCAL. NUNCA toISOString() para
 * derivar el dia (ver punto 10 de CLAUDE.md: despues de las 21:00 ART el UTC
 * ya es el dia siguiente y etiqueta mal).
 */

export const MINUTES_IN_DAY = 1440;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Date → "yyyy-MM-dd" usando los getters LOCALES. */
export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * "yyyy-MM-dd" → Date local a medianoche. Devuelve null si no parsea.
 * Ojo: `new Date("2026-08-26")` lo interpreta como UTC y en ART cae el dia
 * anterior — por eso construimos con el constructor de 3 argumentos.
 */
export function fromDateKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  // Rebote de fechas inexistentes (31/02 → 03/03).
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

export function isValidDateKey(key: string): boolean {
  return fromDateKey(key) !== null;
}

/**
 * Normaliza una fecha que viene de afuera (un backup importado, un dato viejo)
 * a un yyyy-MM-dd valido. Si no se puede, cae a `fallback` (hoy por defecto).
 *
 * Existe porque `date` es la unica parte del evento que el server NO puede
 * arreglar: rechaza el POST entero con 400 si el formato no matchea. Un solo
 * evento con "16/09/2026" (o con la fecha de otro locale) dejaba la agenda sin
 * poder sincronizar NUNCA MAS — y el evento culpable era invisible en la UI,
 * porque una fecha mal formada no matchea ninguna columna. Es el patron del
 * bug #2 (una fila mala envenena el batch entero) aplicado a la agenda.
 *
 * Preferimos degradar a una fecha valida antes que perder todo lo demas, igual
 * que jsonField.ts degrada a array vacio.
 */
export function coerceDateKey(value: unknown, fallback?: string): string {
  if (typeof value === "string") {
    if (isValidDateKey(value)) return value;
    // dd/MM/yyyy — el formato que usa el resto de la app (tasks.due_date) y el
    // error mas probable en un archivo armado a mano.
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (m) {
      const candidate = `${m[3]}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}`;
      if (isValidDateKey(candidate)) return candidate;
    }
  }
  return fallback && isValidDateKey(fallback) ? fallback : toDateKey(new Date());
}

/** "HH:mm" → minutos desde medianoche. null si el string no es una hora valida. */
export function parseTime(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutos desde medianoche → "HH:mm". Satura en el rango valido. */
export function formatTime(minutes: number): string {
  const m = Math.max(0, Math.min(MINUTES_IN_DAY - 1, Math.round(minutes)));
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/**
 * Igual que formatTime pero para el FIN de un evento, donde 1440 es un valor
 * legitimo y se muestra "24:00".
 *
 * formatTime satura en 23:59 a proposito: representa un INSTANTE del dia, y
 * las 24:00 ya son el dia siguiente. Pero el fin de un evento es un LIMITE, no
 * un instante: un evento de 23:00 a medianoche termina en 1440. Sin esta
 * distincion se mostraba "23:00 – 23:59" y, peor, al editar ese evento el
 * formulario leia 23:59 y le recortaba un minuto en silencio.
 */
export function formatEndTime(minutes: number): string {
  const m = Math.round(minutes);
  if (m >= MINUTES_IN_DAY) return "24:00";
  return formatTime(m);
}

/** "13:17 – 16:49" para mostrar en el bloque y en la lista. */
export function formatRange(startMinutes: number, duration: number): string {
  return `${formatTime(startMinutes)} – ${formatEndTime(Math.min(MINUTES_IN_DAY, startMinutes + duration))}`;
}

/** "3h 32m" / "45m" / "2h". Para el detalle del evento. */
export function formatDuration(duration: number): string {
  const total = Math.max(0, Math.round(duration));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Domingo de la semana que contiene a `date`. La semana de la agenda va de
 * domingo a sabado (pedido explicito de Augusto).
 */
export function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

/** Los 7 dias (domingo..sabado) de la semana que arranca en `weekStart`. */
export function weekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate());
    d.setDate(d.getDate() + i);
    return d;
  });
}

/**
 * Corre `offset` dias. Sin limite de rango a proposito: setDate normaliza el
 * desborde de mes y anio, asi que sirve tanto para 1998 como para 2031.
 */
export function addDays(date: Date, offset: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + offset);
  return d;
}

/** Corre la semana `offset` semanas. */
export function addWeeks(weekStart: Date, offset: number): Date {
  return addDays(weekStart, offset * 7);
}

export const DAY_LABELS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export const DAY_LABELS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTH_LABELS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** "26 de agosto de 2031" — para el encabezado del buscador. */
export function formatLongDate(d: Date): string {
  return `${d.getDate()} de ${MONTH_LABELS[d.getMonth()]} de ${d.getFullYear()}`;
}

/** "24 ago – 30 ago 2031" / "28 dic 2031 – 3 ene 2032" — titulo de la semana. */
export function formatRangeOfDays(days: Date[]): string {
  if (days.length === 0) return "";
  const from = days[0];
  const to = days[days.length - 1];
  const shortMonth = (d: Date) => MONTH_LABELS[d.getMonth()].slice(0, 3);
  if (from.getTime() === to.getTime()) {
    return `${from.getDate()} ${shortMonth(from)} ${from.getFullYear()}`;
  }
  const sameYear = from.getFullYear() === to.getFullYear();
  const left = `${from.getDate()} ${shortMonth(from)}${sameYear ? "" : ` ${from.getFullYear()}`}`;
  const right = `${to.getDate()} ${shortMonth(to)} ${to.getFullYear()}`;
  return `${left} – ${right}`;
}

export function formatWeekRange(weekStart: Date): string {
  return formatRangeOfDays(weekDays(weekStart));
}

/**
 * Sanea un evento que viene del server o del formulario para que SIEMPRE sea
 * dibujable: start dentro del dia y duracion que no cruza medianoche.
 * Un evento de 23:50 con 2h se recorta a 23:50–24:00 en vez de desbordar la
 * columna (o peor, dibujarse con alto negativo).
 */
export function clampToDay(startMinutes: number, duration: number): { startMinutes: number; duration: number } {
  const start = Math.max(0, Math.min(MINUTES_IN_DAY - 1, Math.round(startMinutes || 0)));
  const raw = Math.round(duration || 0);
  const dur = Math.max(1, Math.min(MINUTES_IN_DAY - start, raw));
  return { startMinutes: start, duration: dur };
}
