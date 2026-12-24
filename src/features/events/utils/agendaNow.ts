/**
 * La linea del momento presente en la agenda.
 *
 * Es la referencia que contesta "¿dónde estoy parado?" sin leer el eje de
 * horas: cruza la columna de HOY a la altura de la hora actual.
 *
 * Funcion pura: entra un Date, sale la fecha local y el minuto. El Date se
 * recibe de afuera y NO se llama a `new Date()` aca adentro — es el mismo
 * criterio que dueReminders (invariante 10septies): la hora local entra como
 * dato, asi se puede testear a cualquier hora del dia sin congelar el reloj.
 */

import { toDateKey, MINUTES_IN_DAY } from "./eventTime";

export interface NowMark {
  /** Fecha local yyyy-MM-dd de ese instante. */
  dateKey: string;
  /** Minutos desde medianoche, 0..1439. */
  minutes: number;
  /** Donde cae en la columna, 0..1. Es lo que consume el `top` del CSS. */
  fraction: number;
}

/**
 * El instante actual, listo para dibujar.
 *
 * `getHours`/`getMinutes` y no una cuenta sobre el timestamp: en los dias con
 * cambio de horario el dia NO dura 1440 minutos, y restar medianoche del
 * timestamp correria la linea una hora. Los getters locales dan la hora de
 * pared, que es la que muestra el eje de la grilla.
 */
export function nowMark(now: Date): NowMark {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return {
    dateKey: toDateKey(now),
    minutes,
    fraction: minutes / MINUTES_IN_DAY,
  };
}

/**
 * Cada cuanto se refresca la linea, en ms.
 *
 * Un minuto: es la resolucion con la que se dibuja (la grilla no distingue
 * segundos), asi que actualizar mas seguido serian re-renders de la agenda
 * entera que no cambian un pixel.
 */
export const NOW_TICK_MS = 60_000;

/**
 * Ms hasta el proximo cambio de minuto.
 *
 * Existe para que el primer tick caiga EN el cambio de minuto y no 60s despues
 * de que se monto la agenda. Sin esto, abriendo a las 18:40:59 la linea se
 * queda mostrando las 18:40 hasta las 18:41:59 — casi un minuto de atraso
 * permanente, justo en lo unico que esta linea tiene que hacer bien.
 */
export function msUntilNextMinute(now: Date): number {
  return NOW_TICK_MS - (now.getSeconds() * 1000 + now.getMilliseconds());
}
