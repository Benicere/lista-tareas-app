/**
 * A que altura tiene que abrir la grilla de la agenda.
 *
 * El problema real: la grilla son 24hs pero en pantalla entran ~10. Abriendo
 * siempre a una hora fija, un tramo cuyos eventos estan a las 18:00 se ve
 * VACIO — y navegando con el dedo en mobile es facil pasarlo de largo creyendo
 * que no hay nada. La vista tiene que mostrar donde esta la actividad, no una
 * hora elegida de antemano.
 *
 * Funcion pura, sin DOM: entra a que minuto empieza cada evento del tramo
 * visible, sale a que minuto hay que scrollear. Asi se puede testear la regla
 * sin montar la agenda (el calculo va separado del I/O).
 */

import { MINUTES_IN_DAY } from "./eventTime";

/** Hora por defecto cuando el tramo visible no tiene ningun evento. */
export const DEFAULT_START_HOUR = 6;

/**
 * Aire que se deja ARRIBA del primer evento, en minutos. Sin esto el evento
 * queda pegado al borde de arriba y no se ve que no hay nada antes — da la
 * sensacion de estar cortado.
 */
const PADDING_MINUTES = 60;

export interface ScrollTargetInput {
  /** Minuto de inicio de cada evento del tramo visible (puede venir vacio). */
  startMinutes: number[];
  /** Alto visible de la grilla, en minutos de agenda. */
  viewportMinutes: number;
}

/**
 * Minuto del dia al que hay que scrollear.
 *
 * Reglas, en orden:
 * - Sin eventos: la hora por defecto, como antes.
 * - Con eventos: se apunta al mas temprano menos un margen, para que se vea
 *   que arriba no hay nada.
 * - Si TODOS los eventos entran en la pantalla, se prioriza mostrarlos a
 *   todos antes que respetar el margen: con un evento a las 08:00 y otro a
 *   las 16:00 en una pantalla de 10hs, conviene correrse hasta que entren los
 *   dos en vez de dejar el de la tarde afuera.
 * - Nunca se pasa del final del dia: scrollear mas alla de las 24hs deja media
 *   pantalla en blanco.
 */
export function scrollTargetMinutes({ startMinutes, viewportMinutes }: ScrollTargetInput): number {
  const vista = Math.max(1, Math.round(viewportMinutes));
  // El scroll no puede pasar de donde termina el dia menos lo que se ve.
  const maxScroll = Math.max(0, MINUTES_IN_DAY - vista);

  const validos = startMinutes
    .filter((m) => Number.isFinite(m))
    .map((m) => Math.max(0, Math.min(MINUTES_IN_DAY - 1, Math.round(m))));

  if (validos.length === 0) {
    return Math.min(DEFAULT_START_HOUR * 60, maxScroll);
  }

  const primero = Math.min(...validos);
  const ultimo = Math.max(...validos);

  // Punto ideal: un poco antes del primer evento.
  let objetivo = primero - PADDING_MINUTES;

  // Si el ultimo evento se saldria de la pantalla, correrse hacia abajo lo
  // justo para que entre — pero nunca mas alla del primero, que es el que no
  // se puede perder de vista.
  const finVisible = objetivo + vista;
  if (ultimo > finVisible) {
    objetivo = Math.min(primero, ultimo - vista + PADDING_MINUTES);
  }

  return Math.max(0, Math.min(objetivo, maxScroll));
}
