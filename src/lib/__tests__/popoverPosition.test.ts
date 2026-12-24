/**
 * El detalle de un evento sale AL LADO del bloque que se toco, no centrado.
 *
 * Lo que hay que proteger son los bordes: el evento del sabado (ultima columna)
 * y el de las 23hs (abajo de todo) son los que revelan si el globito se sale de
 * la pantalla. Se testea la regla sin montar la agenda, que es justamente por
 * lo que la ubicacion vive en un modulo puro.
 */
import { describe, it, expect } from "vitest";
import { placePopover } from "../../features/events/utils/popoverPosition";

const VIEWPORT = { width: 1400, height: 900 };
const GLOBO = { width: 352, height: 260 };

/** Un bloque de evento cualquiera en la grilla. */
const bloque = (over: Partial<{ top: number; left: number; width: number; height: number }> = {}) => ({
  top: over.top ?? 300,
  left: over.left ?? 500,
  width: over.width ?? 160,
  height: over.height ?? 80,
});

describe("donde se para el detalle del evento", () => {
  it("por defecto va a la DERECHA del bloque, con aire", () => {
    const p = placePopover(bloque(), GLOBO, VIEWPORT);
    expect(p.side).toBe("right");
    // Arranca despues de donde termina el evento.
    expect(p.left).toBeGreaterThan(500 + 160);
  });

  it("se alinea con el TOPE del evento", () => {
    // Alinear con el tope es lo que lo hace leer como "el detalle de ESE
    // bloque". Centrarlo contra el evento lo despega cuando el evento es largo.
    const p = placePopover(bloque({ top: 300 }), GLOBO, VIEWPORT);
    expect(p.top).toBe(300);
  });

  it("el evento del sabado (ultima columna) abre hacia la IZQUIERDA", () => {
    // A la derecha no hay lugar: sin esta regla el globito se saldria de la
    // pantalla y la mitad del detalle quedaria sin poder leerse.
    const p = placePopover(bloque({ left: 1200, width: 160 }), GLOBO, VIEWPORT);
    expect(p.side).toBe("left");
    expect(p.left).toBeLessThan(1200);
    expect(p.left).toBeGreaterThanOrEqual(0);
  });

  it("nunca se sale por la derecha", () => {
    for (const left of [0, 400, 900, 1200, 1390]) {
      const p = placePopover(bloque({ left }), GLOBO, VIEWPORT);
      expect(p.left + GLOBO.width).toBeLessThanOrEqual(VIEWPORT.width);
    }
  });

  it("nunca se sale por la izquierda", () => {
    for (const left of [0, 5, 200, 1390]) {
      const p = placePopover(bloque({ left }), GLOBO, VIEWPORT);
      expect(p.left).toBeGreaterThanOrEqual(0);
    }
  });

  it("un evento de las 23hs sube para entrar en la ventana", () => {
    // El bloque esta abajo de todo: alineado con su tope, el globito se saldria
    // por abajo. Se corre hacia arriba lo justo.
    const p = placePopover(bloque({ top: 820 }), GLOBO, VIEWPORT);
    expect(p.top + GLOBO.height).toBeLessThanOrEqual(VIEWPORT.height);
    expect(p.top).toBeLessThan(820);
  });

  it("un evento de las 00:00 no se va por arriba", () => {
    const p = placePopover(bloque({ top: 0 }), GLOBO, VIEWPORT);
    expect(p.top).toBeGreaterThanOrEqual(0);
  });

  it("en una ventana angosta se apoya contra un borde en vez de desbordar", () => {
    // Mobile: no entra ni a la derecha ni a la izquierda. Preferimos que tape un
    // poco el evento antes que salirse de la pantalla.
    const chico = { width: 400, height: 720 };
    const p = placePopover(bloque({ left: 150, width: 120 }), { width: 352, height: 300 }, chico);
    expect(p.left).toBeGreaterThanOrEqual(0);
    expect(p.left + 352).toBeLessThanOrEqual(chico.width);
  });

  it("un globito mas ancho que la ventana no da una posicion negativa", () => {
    // Caso degenerado, pero un left negativo dejaria el detalle inalcanzable.
    const p = placePopover(bloque(), { width: 2000, height: 260 }, { width: 400, height: 720 });
    expect(p.left).toBeGreaterThanOrEqual(0);
  });

  it("un globito mas alto que la ventana no da un top negativo", () => {
    const p = placePopover(bloque({ top: 600 }), { width: 352, height: 2000 }, VIEWPORT);
    expect(p.top).toBeGreaterThanOrEqual(0);
  });
});
