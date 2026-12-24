/**
 * Expansion de eventos repetidos. Funcion pura: entran eventos y un rango de
 * fechas, salen las apariciones concretas. Sin React, sin I/O.
 *
 * Por que expandir al vuelo y no materializar copias en la base:
 * una cursada de 4 meses son ~16 apariciones; una que se repite "para siempre"
 * son infinitas. Guardarlas seria el mismo dato en N lugares (cambiar el aula
 * = 16 escrituras), rompe el diff sync, y el on/off tendria que borrar de a
 * uno. Con una regla, mover el horario es UNA escritura y apagarla es un bool.
 *
 * El costo es trivial: la agenda solo expande la ventana visible (7 dias), asi
 * que se recorren los eventos una vez por render y se emiten a lo sumo 7
 * apariciones por evento.
 */
import { AgendaEvent, EventOccurrence } from "../types";
import { toDateKey, fromDateKey, addDays } from "./eventTime";

/** Tope de la frecuencia. 52 semanas ya es "una vez por anio". */
export const MAX_REPEAT_EVERY = 52;

/**
 * Cada cuantas semanas cae, saneado. UN solo lugar donde se decide: un 0
 * colgaria el bucle de expansion, y un dato viejo (sin el campo) vale 1.
 */
export function repeatEveryOf(e: Pick<AgendaEvent, "repeatEvery">): number {
  const raw = Math.round(Number(e.repeatEvery));
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.min(MAX_REPEAT_EVERY, raw);
}

/**
 * Un evento aporta apariciones a la agenda si no repite, o si repite y esta
 * activo. Un evento puntual NUNCA se oculta por `active`: apagarlo lo volveria
 * invisible sin forma de encontrarlo desde la grilla.
 */
export function isEventVisible(e: AgendaEvent): boolean {
  return e.repeat !== "weekly" || e.active !== false;
}

/** Repite de verdad: semanal y prendido. */
export function isRecurring(e: AgendaEvent): boolean {
  return e.repeat === "weekly";
}

/**
 * Apariciones de UN evento dentro de [fromKey, toKey] (ambos inclusive).
 *
 * Comparar strings yyyy-MM-dd alcanza y sobra: el formato es lexicograficamente
 * ordenable, asi que no hace falta parsear a Date para acotar el rango. Solo se
 * parsea para saltar de semana en semana.
 */
export function expandEvent(e: AgendaEvent, fromKey: string, toKey: string): EventOccurrence[] {
  if (!isEventVisible(e)) return [];

  if (e.repeat !== "weekly") {
    return e.date >= fromKey && e.date <= toKey ? [{ event: e, date: e.date }] : [];
  }

  const start = fromDateKey(e.date);
  if (!start) return [];

  // El corte efectivo: el menor entre el fin del rango pedido y el fin de la
  // repeticion. `repeatUntil` vacio = sin corte.
  const until = e.repeatUntil && e.repeatUntil >= e.date ? e.repeatUntil : "";
  const hardEnd = until && until < toKey ? until : toKey;
  if (hardEnd < e.date) return [];

  const every = repeatEveryOf(e);

  // Primera aparicion dentro del rango: se salta de a `every` semanas desde
  // `date` en vez de iterar dia por dia (mismo dia de semana por definicion).
  //
  // Se redondea HACIA ARRIBA a un multiplo del ciclo: con semana de por medio,
  // si el rango arranca en una semana "sin", la primera aparicion es la
  // siguiente del ciclo. `date` es el ancla — la paridad se cuenta desde ahi,
  // no desde el lunes del rango.
  let cursor = start;
  let key = toDateKey(cursor);
  if (key < fromKey) {
    const from = fromDateKey(fromKey);
    if (!from) return [];
    const diffDays = Math.round((from.getTime() - cursor.getTime()) / 86400000);
    const cycles = Math.ceil(diffDays / (7 * every));
    cursor = addDays(cursor, cycles * 7 * every);
    key = toDateKey(cursor);
  }

  const out: EventOccurrence[] = [];
  // Cota dura: la ventana de la agenda son 7 dias, pero un llamado con un rango
  // grande no puede colgar el render.
  for (let guard = 0; guard < 400 && key <= hardEnd; guard++) {
    out.push({ event: e, date: key });
    cursor = addDays(cursor, 7 * every);
    key = toDateKey(cursor);
  }
  return out;
}

/**
 * Apariciones de TODOS los eventos en el rango, agrupadas por fecha.
 * Es lo que consume la grilla: una pasada, un Map listo para pintar columnas.
 */
export function occurrencesByDate(
  events: AgendaEvent[],
  fromKey: string,
  toKey: string
): Map<string, EventOccurrence[]> {
  const map = new Map<string, EventOccurrence[]>();
  for (const e of events) {
    for (const occ of expandEvent(e, fromKey, toKey)) {
      const list = map.get(occ.date);
      if (list) list.push(occ);
      else map.set(occ.date, [occ]);
    }
  }
  return map;
}

/**
 * Proxima aparicion de un evento desde `fromKey` (inclusive), o null si ya no
 * vuelve a pasar. Para ordenar la lista de "Proximos eventos" sin expandir un
 * rango arbitrario.
 */
export function nextOccurrence(e: AgendaEvent, fromKey: string): string | null {
  if (!isEventVisible(e)) return null;

  if (e.repeat !== "weekly") return e.date >= fromKey ? e.date : null;

  const start = fromDateKey(e.date);
  if (!start) return null;

  const every = repeatEveryOf(e);
  let key = e.date;
  if (key < fromKey) {
    const from = fromDateKey(fromKey);
    if (!from) return null;
    const diffDays = Math.round((from.getTime() - start.getTime()) / 86400000);
    key = toDateKey(addDays(start, Math.ceil(diffDays / (7 * every)) * 7 * every));
  }

  const until = e.repeatUntil && e.repeatUntil >= e.date ? e.repeatUntil : "";
  if (until && key > until) return null;
  return key;
}

/**
 * "Todos los martes" / "Un martes de por medio" / "Cada 3 martes" — para la UI.
 *
 * El caso N=2 tiene su propia frase porque "cada 2 martes" en rioplatense es
 * ambiguo (se lee como "dos martes juntos"); "de por medio" no lo es.
 */
export function repeatSummary(e: AgendaEvent, dayLabels: string[]): string {
  if (e.repeat !== "weekly") return "";
  const d = fromDateKey(e.date);
  const day = d ? dayLabels[d.getDay()].toLowerCase() : "";
  const every = repeatEveryOf(e);
  if (!day) {
    if (every === 1) return "Cada semana";
    if (every === 2) return "Una semana de por medio";
    return `Cada ${every} semanas`;
  }
  if (every === 1) return `Todos los ${day}`;
  if (every === 2) return `Un ${day} de por medio`;
  return `Cada ${every} ${day}`;
}
