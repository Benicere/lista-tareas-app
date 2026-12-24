/**
 * Layout de los bloques dentro de la columna de un dia.
 *
 * El problema: dos eventos que se pisan en el tiempo (13:00–15:00 y 14:30–16:00)
 * ocuparian el mismo rectangulo y uno taparia al otro. La solucion estandar de
 * calendario: agrupar los eventos que se solapan en "clusters", repartir cada
 * cluster en columnas, y darle a cada bloque 1/N del ancho.
 *
 * Funcion pura: entra una lista de eventos de UN dia, sale la geometria en
 * porcentajes (0..100). El componente solo traduce a CSS.
 */
import { AgendaEvent, EventOccurrence } from "../types";
import { MINUTES_IN_DAY, clampToDay } from "./eventTime";

export interface PositionedEvent {
  event: AgendaEvent;
  /**
   * Fecha de ESTA aparicion. Para un evento que repite no coincide con
   * event.date (que es la primera): la grilla necesita saber en que columna
   * cayo para no confundir dos apariciones del mismo evento.
   */
  date: string;
  /** % desde el tope de la columna. */
  top: number;
  /** % de alto de la columna. */
  height: number;
  /** % de ancho dentro de la columna. */
  width: number;
  /** % desde el borde izquierdo de la columna. */
  left: number;
  /** Indice de columna dentro del cluster (para el z-index y el detalle). */
  column: number;
}

const endOf = (o: EventOccurrence) => {
  const { startMinutes, duration } = clampToDay(o.event.startMinutes, o.event.duration);
  return startMinutes + duration;
};

/**
 * Ordena por hora de inicio y, a igualdad, por el mas largo primero (el bloque
 * grande queda a la izquierda, que es como se lee mejor una agenda).
 */
export function sortDayEvents(occurrences: EventOccurrence[]): EventOccurrence[] {
  return [...occurrences].sort((a, b) => {
    const sa = clampToDay(a.event.startMinutes, a.event.duration).startMinutes;
    const sb = clampToDay(b.event.startMinutes, b.event.duration).startMinutes;
    if (sa !== sb) return sa - sb;
    const da = endOf(a) - sa;
    const db = endOf(b) - sb;
    if (da !== db) return db - da;
    return a.event.title.localeCompare(b.event.title, "es");
  });
}

/**
 * Reparte los eventos de un dia en columnas y devuelve la geometria en %.
 *
 * Los clusters se cortan cuando aparece un hueco: un evento que arranca despues
 * de que TODOS los anteriores del cluster terminaron abre un cluster nuevo y
 * vuelve a usar el ancho completo.
 */
export function layoutDayEvents(occurrences: EventOccurrence[]): PositionedEvent[] {
  const sorted = sortDayEvents(occurrences);
  const out: PositionedEvent[] = [];

  let cluster: EventOccurrence[] = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length === 0) return;

    // Asignacion greedy: cada evento va a la primera columna libre, donde
    // "libre" = la ultima del carril ya termino.
    const laneEnds: number[] = [];
    const laneOf = new Map<string, number>();

    for (const o of cluster) {
      const { startMinutes } = clampToDay(o.event.startMinutes, o.event.duration);
      let lane = laneEnds.findIndex((end) => end <= startMinutes);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = endOf(o);
      laneOf.set(o.event.id, lane);
    }

    const lanes = laneEnds.length;
    for (const o of cluster) {
      const { startMinutes, duration } = clampToDay(o.event.startMinutes, o.event.duration);
      const lane = laneOf.get(o.event.id) ?? 0;
      out.push({
        event: o.event,
        date: o.date,
        top: (startMinutes / MINUTES_IN_DAY) * 100,
        height: (duration / MINUTES_IN_DAY) * 100,
        width: 100 / lanes,
        left: (100 / lanes) * lane,
        column: lane,
      });
    }

    cluster = [];
    clusterEnd = -1;
  };

  for (const o of sorted) {
    const { startMinutes } = clampToDay(o.event.startMinutes, o.event.duration);
    if (cluster.length > 0 && startMinutes >= clusterEnd) flush();
    cluster.push(o);
    clusterEnd = Math.max(clusterEnd, endOf(o));
  }
  flush();

  return out;
}

/**
 * Agrupa los eventos por su fecha de origen (yyyy-MM-dd).
 *
 * OJO: NO expande repeticiones. Para dibujar la agenda va occurrencesByDate
 * (utils/eventRecurrence.ts), que es el que sabe de `repeat`. Este sigue acá
 * para agrupar el set crudo (backups, conteos por fecha de alta).
 */
export function groupByDate(events: AgendaEvent[]): Map<string, AgendaEvent[]> {
  const map = new Map<string, AgendaEvent[]>();
  for (const e of events) {
    const list = map.get(e.date);
    if (list) list.push(e);
    else map.set(e.date, [e]);
  }
  return map;
}
