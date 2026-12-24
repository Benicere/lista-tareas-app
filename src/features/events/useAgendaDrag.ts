"use client";
/**
 * El puente entre los eventos del puntero y la aritmetica de agendaDrag.ts.
 *
 * Todo lo que se puede calcular vive en el modulo puro; aca queda lo que
 * necesita el DOM: leer el rect de la grilla, escuchar pointermove hasta que
 * se suelta, y decidir si el gesto fue un click o un arrastre.
 *
 * Pointer events y no mouse+touch por separado: un solo camino de codigo para
 * el mouse, el dedo y el lapiz.
 *
 * Los listeners de move/up van en `window` y no en el elemento: al arrastrar un
 * evento hasta el borde el dedo se sale de la grilla, y ahi el elemento deja de
 * recibirlos — el arrastre se quedaria pegado a mitad de camino, esperando un
 * "solte" que nunca llega.
 */
import { useState, useRef, useCallback, useEffect } from "react";
import { AgendaEvent } from "./types";
import {
  dragRange, movedStart, minutesFromFraction, columnAt, snapMinutes,
  DRAG_THRESHOLD_PX, MIN_DRAG_DURATION,
} from "./utils/agendaDrag";

/** Lo que se esta arrastrando, listo para dibujar el fantasma. */
export interface DragPreview {
  /** "create" = franja vacia; "move" = un evento existente. */
  mode: "create" | "move";
  /** Indice de la columna visible donde cae. */
  dayIndex: number;
  startMinutes: number;
  duration: number;
  /** Solo en "move": el evento que se esta corriendo. */
  event?: AgendaEvent;
}

interface Options {
  /** El contenedor de la grilla (el div con las columnas). */
  gridRef: React.RefObject<HTMLDivElement | null>;
  /** Ancho del eje de horas, en px: hay que restarlo para ubicar la columna. */
  axisWidth: number;
  /** Cuantas columnas hay en pantalla. */
  dayCount: number;
  /** Alto de las 24hs en px. */
  dayHeight: number;
  /** Arrastre sobre vacio terminado: abre el modal con ese borrador. */
  onCreate: (dayIndex: number, startMinutes: number, duration: number) => void;
  /** Un evento se solto en otro lado. */
  onMove: (event: AgendaEvent, dayIndex: number, startMinutes: number) => void;
  /** Click limpio (sin arrastre) sobre vacio. */
  onClickEmpty: (dayIndex: number, startMinutes: number) => void;
  /** Click limpio sobre un evento: abre su detalle. */
  onClickEvent: (event: AgendaEvent, dateKey: string) => void;
  /** Si false, el gesto no hace nada (mobile: ahi el dedo navega). */
  enabled: boolean;
}

export interface AgendaDragApi {
  preview: DragPreview | null;
  /** Se pone en el contenedor de columnas. */
  onPointerDownEmpty: (e: React.PointerEvent, dayIndex: number) => void;
  /** Se pone en cada bloque de evento. */
  onPointerDownEvent: (e: React.PointerEvent, event: AgendaEvent, dateKey: string, dayIndex: number) => void;
  /** true mientras hay un gesto activo: la grilla apaga el hover y el scroll. */
  dragging: boolean;
}

interface Gesture {
  mode: "create" | "move";
  pointerId: number;
  /** Coordenadas donde arranco, para el umbral click-vs-arrastre. */
  originX: number;
  originY: number;
  /** Minuto donde se apoyo (create) o el offset dentro del evento (move). */
  anchorMinutes: number;
  grabOffset: number;
  dayIndex: number;
  event?: AgendaEvent;
  dateKey?: string;
  /** Ya paso el umbral: a partir de aca es arrastre y no click. */
  moved: boolean;
}

export function useAgendaDrag(opts: Options): AgendaDragApi {
  // Solo estos dos se leen en el render; el resto se consume por `optsRef`
  // dentro de los listeners, que tienen que ver siempre lo ultimo.
  const { gridRef, enabled } = opts;

  const [preview, setPreview] = useState<DragPreview | null>(null);
  const gestureRef = useRef<Gesture | null>(null);

  /**
   * La misma vista previa, en un ref. El handler de `pointerup` la necesita
   * para saber que se solto, y leerla del estado lo obligaria a estar en las
   * dependencias del efecto — es decir, a re-registrar los listeners en CADA
   * movimiento del dedo, y a que el handler registrado vea el valor del render
   * en que se registro. Con el ref, los listeners se ponen una vez y siempre
   * leen lo ultimo.
   */
  const previewRef = useRef<DragPreview | null>(null);
  const showPreview = useCallback((next: DragPreview | null) => {
    previewRef.current = next;
    setPreview(next);
  }, []);

  // Las opciones en un ref: los listeners se registran una sola vez por gesto y
  // no queremos re-registrarlos porque el padre re-renderizo y paso callbacks
  // nuevos. Sin esto, soltar el dedo llamaria a un callback viejo con datos de
  // la semana anterior.
  const optsRef = useRef(opts);
  optsRef.current = opts;

  /** Coordenadas del puntero → columna y minuto del dia. */
  const readPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = gridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const width = optsRef.current.axisWidth;
      const cols = Math.max(1, optsRef.current.dayCount);
      const columnWidth = (rect.width - width) / cols;
      const dayIndex = columnAt(clientX - rect.left - width, columnWidth, cols);
      // El alto del contenido, no el del viewport: la grilla puede scrollear.
      const fraction = (clientY - rect.top) / Math.max(1, optsRef.current.dayHeight);
      return { dayIndex, minutes: minutesFromFraction(fraction) };
    },
    [gridRef]
  );

  /**
   * Cierra el gesto. Vive en un efecto y no en handlers de React porque los
   * listeners se ponen en `window`: si el dedo sale de la grilla (o el
   * navegador cancela el gesto), React no se entera y el arrastre se quedaria
   * pegado.
   */
  useEffect(() => {
    const onMoveEvt = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.pointerId) return;

      if (!g.moved) {
        const dx = Math.abs(e.clientX - g.originX);
        const dy = Math.abs(e.clientY - g.originY);
        if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return;
        g.moved = true;
      }

      const pos = readPointer(e.clientX, e.clientY);
      if (!pos) return;

      if (g.mode === "create") {
        // Crear NO cambia de columna: el evento nace en el día donde se apoyó
        // el dedo, y lo que se arrastra es la duración. Dejarlo saltar de día a
        // mitad del gesto haría que estirar hacia abajo cerca del borde
        // cambiara la fecha sin que nadie lo pidiera.
        const { startMinutes, duration } = dragRange(g.anchorMinutes, pos.minutes);
        showPreview({ mode: "create", dayIndex: g.dayIndex, startMinutes, duration });
      } else if (g.event) {
        const start = movedStart(pos.minutes, g.grabOffset, g.event.duration);
        showPreview({
          mode: "move", dayIndex: pos.dayIndex, startMinutes: start,
          duration: g.event.duration, event: g.event,
        });
      }
    };

    const finish = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.pointerId) return;
      gestureRef.current = null;
      const vista = previewRef.current;
      showPreview(null);

      const cb = optsRef.current;

      // Sin pasar el umbral es un click, no un arrastre.
      if (!g.moved) {
        if (g.mode === "move" && g.event && g.dateKey) cb.onClickEvent(g.event, g.dateKey);
        else if (g.mode === "create") cb.onClickEmpty(g.dayIndex, snapMinutes(g.anchorMinutes));
        return;
      }

      if (!vista) return;
      if (vista.mode === "create") {
        cb.onCreate(vista.dayIndex, vista.startMinutes, Math.max(MIN_DRAG_DURATION, vista.duration));
      } else if (vista.event) {
        cb.onMove(vista.event, vista.dayIndex, vista.startMinutes);
      }
    };

    const cancel = () => { gestureRef.current = null; showPreview(null); };

    window.addEventListener("pointermove", onMoveEvt);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", onMoveEvt);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [showPreview, readPointer]);

  const onPointerDownEmpty = useCallback(
    (e: React.PointerEvent, dayIndex: number) => {
      if (!enabled || e.button !== 0) return;
      const pos = readPointer(e.clientX, e.clientY);
      if (!pos) return;
      gestureRef.current = {
        mode: "create", pointerId: e.pointerId,
        originX: e.clientX, originY: e.clientY,
        anchorMinutes: pos.minutes, grabOffset: 0, dayIndex, moved: false,
      };
    },
    [enabled, readPointer]
  );

  const onPointerDownEvent = useCallback(
    (e: React.PointerEvent, event: AgendaEvent, dateKey: string, dayIndex: number) => {
      if (!enabled || e.button !== 0) return;
      // Sin esto, apoyar el dedo en un evento también empieza un "create" en la
      // columna de atrás y al soltar quedan dos acciones.
      e.stopPropagation();
      const pos = readPointer(e.clientX, e.clientY);
      if (!pos) return;
      gestureRef.current = {
        mode: "move", pointerId: e.pointerId,
        originX: e.clientX, originY: e.clientY,
        anchorMinutes: pos.minutes,
        // Dónde se agarró el evento: el inicio va a quedar a esa distancia del
        // dedo, así el bloque no salta al empezar a arrastrar.
        grabOffset: pos.minutes - event.startMinutes,
        dayIndex, event, dateKey, moved: false,
      };
    },
    [enabled, readPointer]
  );

  return { preview, onPointerDownEmpty, onPointerDownEvent, dragging: preview !== null };
}
