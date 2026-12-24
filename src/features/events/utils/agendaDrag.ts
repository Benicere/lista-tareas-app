/**
 * Arrastrar en la grilla de la agenda — la parte que se puede calcular.
 *
 * Dos gestos distintos que comparten la misma aritmetica:
 * - Arrastrar sobre una franja VACIA crea un evento, y lo que se arrastra es
 *   su duracion.
 * - Arrastrar un evento EXISTENTE lo mueve de dia y de hora.
 *
 * Funciones puras, sin DOM ni React: entra la posicion del puntero ya
 * convertida a fraccion de la columna, sale el minuto. Asi la regla del snap y
 * los limites del dia se testean sin montar la agenda (el calculo va separado
 * del I/O, igual que agendaScroll.ts).
 *
 * Decision: el snap es de 15 minutos. Es el paso con el que la gente piensa
 * una agenda ("y media", "y cuarto") y hace que arrastrar de al pedo un pixel
 * no deje un evento de 13:07 a 14:23. Un evento que YA existe con minutos
 * finos (13:17, cargado a mano) no se redondea salvo que lo arrastren: mover
 * es cuando el usuario dice "ponelo acá", y ahí el snap es una ayuda.
 */

import { MINUTES_IN_DAY } from "./eventTime";

/** Paso del snap, en minutos. */
export const SNAP_MINUTES = 15;

/** Duracion minima de un evento creado arrastrando: un paso del snap. */
export const MIN_DRAG_DURATION = SNAP_MINUTES;

/**
 * Cuanto hay que arrastrar (en px) antes de considerar que es un arrastre y no
 * un click. Sin este umbral, un click con la mano temblorosa crea un evento de
 * 15 minutos en vez de abrir el modal.
 */
export const DRAG_THRESHOLD_PX = 4;

/**
 * Redondea al paso del snap, sin salirse del dia.
 *
 * Un NaN cae a 0 y un infinito SATURA en el borde que corresponde, en vez de
 * colapsar los dos a medianoche: `Infinity` viene de una division por un alto
 * todavia sin medir, y ahi lo honesto es "el dedo esta abajo de todo", no "el
 * dedo esta a las 00:00" — que mandaria el evento al otro extremo del dia.
 */
export function snapMinutes(minutes: number, step = SNAP_MINUTES): number {
  if (Number.isNaN(minutes)) return 0;
  if (minutes === Infinity) return MINUTES_IN_DAY;
  if (minutes === -Infinity) return 0;
  const snapped = Math.round(minutes / step) * step;
  return Math.max(0, Math.min(MINUTES_IN_DAY, snapped));
}

/**
 * Fraccion vertical de la columna (0 = 00:00, 1 = 24:00) → minuto del dia.
 *
 * Se recibe la fraccion ya calculada y no el `clientY` crudo: leer el rect del
 * DOM es I/O, y mezclarlo aca volveria la regla imposible de testear.
 */
export function minutesFromFraction(fraction: number): number {
  if (!Number.isFinite(fraction)) return 0;
  const clamped = Math.max(0, Math.min(1, fraction));
  return clamped * MINUTES_IN_DAY;
}

export interface DragRange {
  /** Minuto donde empieza, ya redondeado. */
  startMinutes: number;
  /** Duracion en minutos, >= MIN_DRAG_DURATION y sin cruzar medianoche. */
  duration: number;
}

/**
 * Los dos extremos de un arrastre sobre una franja vacia → el evento a crear.
 *
 * Arrastrar HACIA ARRIBA vale igual que hacia abajo: el usuario puede empezar
 * en la hora de fin y subir. Se ordenan los extremos en vez de exigir que el
 * segundo sea mayor, porque exigirlo seria una regla que el dedo no conoce.
 *
 * Nunca devuelve duracion 0: un arrastre de dos pixeles que cae en el mismo
 * paso del snap da un evento del paso minimo, que es lo que el usuario queria
 * al apoyar el dedo ahi. Un evento de 0 minutos no se puede ni ver ni tocar.
 */
export function dragRange(anchorMinutes: number, currentMinutes: number): DragRange {
  const a = snapMinutes(anchorMinutes);
  const b = snapMinutes(currentMinutes);
  const desde = Math.min(a, b);
  const hasta = Math.max(a, b);

  // El arranque no puede ser el ultimo instante del dia: no quedaria lugar para
  // ninguna duracion.
  const startMinutes = Math.min(desde, MINUTES_IN_DAY - MIN_DRAG_DURATION);
  const duration = Math.max(MIN_DRAG_DURATION, Math.min(MINUTES_IN_DAY - startMinutes, hasta - startMinutes));

  return { startMinutes, duration };
}

/**
 * Mover un evento existente: a donde va su INICIO.
 *
 * El evento se agarra desde un punto cualquiera de su cuerpo, asi que lo que se
 * mueve es ese punto — y el inicio va donde estaba en relacion a el. Sin esto,
 * agarrar un evento de 2hs por el medio lo dejaria arrancando donde esta el
 * dedo y el bloque saltaria una hora hacia abajo al empezar a arrastrar.
 *
 * `grabOffset` son los minutos entre el inicio del evento y el punto agarrado.
 *
 * La duracion NO cambia al mover: si el evento no entra hasta el final del dia,
 * se apoya contra las 24:00 en vez de recortarse. Recortarlo seria perder datos
 * por un gesto que decia "movelo", no "acortalo".
 */
export function movedStart(pointerMinutes: number, grabOffset: number, duration: number): number {
  const crudo = pointerMinutes - grabOffset;
  const snapped = snapMinutes(crudo);
  const maxStart = Math.max(0, MINUTES_IN_DAY - Math.max(1, Math.round(duration)));
  return Math.max(0, Math.min(maxStart, snapped));
}

/**
 * En que columna cae el puntero, dado el ancho de una columna.
 *
 * `offsetX` es la distancia desde el borde izquierdo del AREA DE COLUMNAS (ya
 * sin el eje de horas, que el caller resta al leer el rect). Satura en los
 * bordes: arrastrar hacia afuera de la grilla deja el evento en el primer o
 * ultimo dia visible en vez de mandarlo a un indice que no existe.
 */
export function columnAt(offsetX: number, columnWidth: number, count: number): number {
  if (!Number.isFinite(offsetX) || columnWidth <= 0 || count <= 0) return 0;
  const idx = Math.floor(offsetX / columnWidth);
  return Math.max(0, Math.min(count - 1, idx));
}
