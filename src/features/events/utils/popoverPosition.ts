/**
 * Donde se para el globito del detalle de un evento.
 *
 * El detalle sale AL LADO del evento que se toco, como en cualquier calendario
 * de escritorio: centrarlo en la pantalla obliga a buscar con la vista a donde
 * salto el contenido y rompe la conexion entre el bloque tocado y lo que se
 * abre. El bloque queda a la vista, y el globito al lado dice "esto es de ese".
 *
 * Funcion pura: entra el rectangulo del evento y el tamano de la ventana, sale
 * la posicion en px. Sin DOM, para que las reglas de "no se sale de la
 * pantalla" se testeen sin montar la agenda (el calculo va separado del I/O,
 * igual que agendaDrag.ts y agendaScroll.ts).
 */

/** Aire entre el globito y el bloque del evento, en px. */
const GAP = 10;

/** Aire minimo contra el borde de la ventana: pegado se ve cortado. */
const MARGIN = 8;

export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface PopoverPlacement {
  top: number;
  left: number;
  /** De que lado del evento quedo. Lo usa el test y sirve para la animacion. */
  side: "right" | "left";
}

/**
 * Ubica un globito de `popover` (ancho × alto) al lado de `anchor`.
 *
 * Reglas, en orden:
 * - Por defecto va a la DERECHA del evento. Se lee de izquierda a derecha, asi
 *   que el detalle "sigue" al bloque.
 * - Si a la derecha no entra, va a la izquierda. Y si no entra de ningun lado
 *   (ventana angosta), se apoya contra el borde con su margen en vez de
 *   desbordar: preferimos que tape un poco el evento antes que salirse.
 * - Verticalmente arranca alineado con el tope del evento y se corre hacia
 *   arriba lo justo para entrar. Alinear con el tope es lo que hace que se lea
 *   como "el detalle de ESE bloque"; centrarlo contra el evento lo despega
 *   cuando el evento es largo.
 */
export function placePopover(
  anchor: Rect,
  popover: { width: number; height: number },
  viewport: Viewport
): PopoverPlacement {
  const anchorRight = anchor.left + anchor.width;

  // ── Horizontal ──
  const cabeDerecha = anchorRight + GAP + popover.width + MARGIN <= viewport.width;
  const cabeIzquierda = anchor.left - GAP - popover.width - MARGIN >= 0;

  let left: number;
  let side: "right" | "left";
  if (cabeDerecha) {
    left = anchorRight + GAP;
    side = "right";
  } else if (cabeIzquierda) {
    left = anchor.left - GAP - popover.width;
    side = "left";
  } else {
    // No entra de ningun lado: se apoya del lado donde hay mas espacio.
    const espacioDerecha = viewport.width - anchorRight;
    side = espacioDerecha >= anchor.left ? "right" : "left";
    left = side === "right"
      ? viewport.width - popover.width - MARGIN
      : MARGIN;
  }
  // Red de seguridad: con un popover mas ancho que la ventana, el clamp de
  // arriba daria un left negativo.
  left = Math.max(MARGIN, Math.min(left, Math.max(MARGIN, viewport.width - popover.width - MARGIN)));

  // ── Vertical ──
  // Arranca en el tope del evento y sube lo justo para entrar abajo.
  let top = anchor.top;
  if (top + popover.height + MARGIN > viewport.height) {
    top = viewport.height - popover.height - MARGIN;
  }
  top = Math.max(MARGIN, top);

  return { top, left, side };
}
