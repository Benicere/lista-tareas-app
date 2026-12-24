/**
 * Decision de un gesto de swipe. Funcion pura: entran dos puntos, sale que
 * hacer. Sin DOM, sin React — el hook que la usa solo traduce eventos tactiles
 * (ver shared/hooks/useSwipe.ts).
 *
 * El problema real: la grilla de la agenda YA scrollea vertical. Un swipe mal
 * detectado le roba el scroll al dedo y la agenda deja de poder bajarse, que
 * es peor que no tener swipe. Por eso la decision tiene tres salidas y no dos:
 * puede ser horizontal, vertical, o *todavia no se sabe*.
 */

export type SwipeDirection = "left" | "right" | null;

export interface SwipeDecision {
  /** Hacia donde, o null si el gesto no llego a ser un swipe horizontal. */
  direction: SwipeDirection;
  /**
   * El gesto es claramente horizontal: quien escucha debe prevenir el scroll
   * para que la pagina no se mueva mientras el dedo arrastra de costado.
   */
  isHorizontal: boolean;
}

/**
 * Minimo recorrido para contar como swipe, en px. Por debajo de esto es un tap
 * con la mano temblando, no un gesto: 45px es cerca de 8mm en pantalla tipica,
 * suficiente para no dispararse solo y poco para no exigir un manotazo.
 */
export const SWIPE_MIN_DISTANCE = 45;

/**
 * Cuanto mas horizontal que vertical tiene que ser. Con 1.0 un movimiento en
 * diagonal a 45 grados ya contaria como swipe y le comeria el scroll a la
 * grilla; exigir 1.4 deja una banda muerta donde el gesto sigue siendo scroll,
 * que es lo que el dedo espera cuando baja por una agenda de 24 horas.
 */
export const SWIPE_RATIO = 1.4;

/**
 * Que hacer con un gesto que fue de (startX, startY) a (endX, endY).
 *
 * `isHorizontal` se vuelve true antes que `direction`: apenas el gesto se
 * inclina de costado conviene frenar el scroll, aunque todavia no haya
 * recorrido lo suficiente para cambiar de tramo. Si se esperara a la distancia
 * minima, la pagina daria un tiron vertical al empezar cada swipe.
 */
export function decideSwipe(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): SwipeDecision {
  const dx = endX - startX;
  const dy = endY - startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  const isHorizontal = absX > absY * SWIPE_RATIO;
  if (!isHorizontal || absX < SWIPE_MIN_DISTANCE) {
    return { direction: null, isHorizontal };
  }
  // Arrastrar hacia la izquierda trae lo que viene DESPUES, como pasar la hoja
  // de un calendario de papel.
  return { direction: dx < 0 ? "left" : "right", isHorizontal };
}

/** Cuantos tramos correr segun la direccion. left = adelante. */
export function swipeOffset(direction: SwipeDirection): number {
  if (direction === "left") return 1;
  if (direction === "right") return -1;
  return 0;
}
