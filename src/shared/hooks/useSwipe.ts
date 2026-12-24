"use client";
/**
 * Swipe horizontal sobre un elemento. Devuelve los handlers para enchufar en
 * el JSX; el calculo de que gesto fue vive aparte y puro (shared/lib/swipe.ts).
 *
 * Por que handlers de React y no un listener manual: el unico caso donde hace
 * falta `addEventListener` es para pasar `{ passive: false }` y poder frenar el
 * scroll. Acá NO hace falta — no prevenimos el scroll del browser, sino que
 * dejamos que gane el eje que el dedo eligio (ver `touch-action` abajo).
 *
 * `touch-action: pan-y pinch-zoom` en el elemento es la otra mitad del truco:
 * le dice al browser "el scroll vertical y el zoom son tuyos, el horizontal lo
 * manejo yo". Sin eso, en iOS el swipe horizontal dispara el gesto de "volver
 * atras" del navegador y el usuario se va de la app.
 *
 * `pinch-zoom` es obligatorio en la lista: con `pan-y` a secas el usuario
 * pierde el zoom de dos dedos sobre el elemento. Este hook NO debe usarse con
 * un touch-action que lo omita.
 */
import { useRef, useCallback } from "react";
import { decideSwipe, SwipeDirection } from "../lib/swipe";

/** Lo minimo de un TouchEvent que mira este hook. Facilita testear sin DOM. */
export interface TouchLike {
  touches: ArrayLike<{ clientX: number; clientY: number }>;
  changedTouches: ArrayLike<{ clientX: number; clientY: number }>;
}

export type SwipePoint = { x: number; y: number } | null;

/**
 * Punto de inicio de un gesto, o null si no hay que seguirlo.
 * Multi-touch es un pinch-zoom, no un swipe: se descarta entero.
 */
export function swipeStartPoint(e: TouchLike): SwipePoint {
  if (e.touches.length !== 1) return null;
  const t = e.touches[0];
  return { x: t.clientX, y: t.clientY };
}

/**
 * Direccion de un gesto que termina, o null.
 *
 * Lee `changedTouches` y NO `touches`: en touchend el dedo ya se levanto, asi
 * que `touches` viene vacio y el gesto se perderia entero. Es el error facil
 * de cometer acá, por eso vive en una funcion con test propio.
 */
export function swipeEndDirection(from: SwipePoint, e: TouchLike): SwipeDirection {
  if (!from) return null;
  const t = e.changedTouches[0];
  if (!t) return null;
  return decideSwipe(from.x, from.y, t.clientX, t.clientY).direction;
}

interface SwipeHandlers {
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
}

/**
 * @param onSwipe se llama con la direccion cuando el gesto califica.
 * @param enabled en false devuelve handlers que no hacen nada (desktop).
 */
export function useSwipe(
  onSwipe: (direction: SwipeDirection) => void,
  enabled = true
): SwipeHandlers {
  const start = useRef<SwipePoint>(null);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled) return;
      start.current = swipeStartPoint(e);
    },
    [enabled]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!enabled) return;
      const direction = swipeEndDirection(from, e);
      if (direction) onSwipe(direction);
    },
    [enabled, onSwipe]
  );

  return { onTouchStart, onTouchEnd };
}
