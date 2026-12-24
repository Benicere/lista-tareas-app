/**
 * Decision del gesto de swipe.
 *
 * Lo que se protege: que deslizar el dedo para BAJAR por la agenda no cambie
 * de tramo. La grilla son 24 horas de scroll vertical, y un swipe demasiado
 * sensible le roba el scroll al dedo — peor que no tener swipe.
 */
import { describe, it, expect } from "vitest";
import {
  decideSwipe,
  swipeOffset,
  SWIPE_MIN_DISTANCE,
  SWIPE_RATIO,
} from "../../shared/lib/swipe";
import { swipeStartPoint, swipeEndDirection } from "../../shared/hooks/useSwipe";

/** TouchEvent mínimo: lo único que el hook mira. */
const touch = (points: { x: number; y: number }[], changed = points) => ({
  touches: points.map((p) => ({ clientX: p.x, clientY: p.y })),
  changedTouches: changed.map((p) => ({ clientX: p.x, clientY: p.y })),
});

describe("swipe horizontal", () => {
  it("arrastrar a la izquierda trae el tramo siguiente", () => {
    // Como pasar la hoja de un calendario de papel.
    expect(decideSwipe(300, 400, 100, 400).direction).toBe("left");
    expect(swipeOffset("left")).toBe(1);
  });

  it("arrastrar a la derecha vuelve al anterior", () => {
    expect(decideSwipe(100, 400, 300, 400).direction).toBe("right");
    expect(swipeOffset("right")).toBe(-1);
  });

  it("un swipe con algo de diagonal sigue contando", () => {
    // Nadie desliza en línea perfectamente recta.
    expect(decideSwipe(300, 400, 100, 430).direction).toBe("left");
  });
});

describe("no le roba el scroll a la grilla", () => {
  it("un gesto vertical NO cambia de tramo", () => {
    // El caso que importa: bajar por las 24hs de la agenda.
    const d = decideSwipe(200, 500, 200, 200);
    expect(d.direction).toBeNull();
    expect(d.isHorizontal).toBe(false);
  });

  it("una diagonal a 45° se trata como scroll, no como swipe", () => {
    // Con ratio 1.0 esto contaría como swipe y se comería el scroll.
    const d = decideSwipe(300, 400, 100, 200);
    expect(d.direction).toBeNull();
    expect(d.isHorizontal).toBe(false);
  });

  it("un gesto mayormente vertical con algo de deriva sigue siendo scroll", () => {
    expect(decideSwipe(200, 500, 240, 300).direction).toBeNull();
  });

  it("swipeOffset de null no mueve nada", () => {
    expect(swipeOffset(null)).toBe(0);
  });
});

describe("umbral de distancia", () => {
  it("un tap no dispara swipe", () => {
    expect(decideSwipe(200, 400, 202, 401).direction).toBeNull();
  });

  it("un movimiento corto horizontal tampoco", () => {
    // La mano temblando mientras se toca un evento.
    expect(decideSwipe(200, 400, 200 - (SWIPE_MIN_DISTANCE - 5), 400).direction).toBeNull();
  });

  it("justo en el umbral sí cuenta", () => {
    expect(decideSwipe(200, 400, 200 - SWIPE_MIN_DISTANCE, 400).direction).toBe("left");
  });

  it("marca isHorizontal antes de llegar a la distancia mínima", () => {
    // Para poder frenar el scroll apenas el gesto se inclina, sin esperar a
    // que recorra todo: si no, la página pega un tirón al empezar cada swipe.
    const corto = decideSwipe(200, 400, 180, 402);
    expect(corto.isHorizontal).toBe(true);
    expect(corto.direction).toBeNull();
  });
});

describe("el ratio está declarado donde se lee", () => {
  it("exige más horizontal que vertical", () => {
    expect(SWIPE_RATIO).toBeGreaterThan(1);
  });

  it("un gesto justo arriba del ratio califica y justo abajo no", () => {
    const dy = 50;
    const apenasMas = Math.ceil(dy * SWIPE_RATIO) + 1;
    const apenasMenos = Math.floor(dy * SWIPE_RATIO) - 1;
    expect(decideSwipe(0, 0, apenasMas, dy).isHorizontal).toBe(true);
    expect(decideSwipe(0, 0, apenasMenos, dy).isHorizontal).toBe(false);
  });
});

describe("casos degenerados", () => {
  it("no moverse no es un swipe", () => {
    const d = decideSwipe(200, 400, 200, 400);
    expect(d.direction).toBeNull();
    expect(d.isHorizontal).toBe(false);
  });

  it("coordenadas negativas (pantalla rotada, offsets raros) no rompen", () => {
    expect(decideSwipe(-50, -100, -300, -105).direction).toBe("left");
  });
});

describe("cableado del gesto táctil", () => {
  it("un dedo arranca el gesto", () => {
    expect(swipeStartPoint(touch([{ x: 300, y: 400 }]))).toEqual({ x: 300, y: 400 });
  });

  it("dos dedos son un pinch-zoom, no un swipe", () => {
    // Sin esto, hacer zoom sobre la agenda cambiaría de tramo.
    expect(swipeStartPoint(touch([{ x: 100, y: 200 }, { x: 300, y: 400 }]))).toBeNull();
  });

  it("lee el final del gesto de changedTouches, no de touches", () => {
    // EL error fácil: en touchend `touches` viene VACÍO porque el dedo ya se
    // levantó. Leerlo de ahí haría que el swipe no funcionara nunca.
    const fin = { touches: [], changedTouches: [{ clientX: 100, clientY: 405 }] };
    expect(swipeEndDirection({ x: 300, y: 400 }, fin)).toBe("left");
  });

  it("sin punto de inicio no hay swipe", () => {
    // El gesto empezó con dos dedos: el final no debe inventar una dirección.
    expect(swipeEndDirection(null, touch([{ x: 100, y: 400 }]))).toBeNull();
  });

  it("un touchend sin toques no rompe", () => {
    expect(swipeEndDirection({ x: 300, y: 400 }, { touches: [], changedTouches: [] })).toBeNull();
  });

  it("el gesto completo de deslizar para atrás devuelve right", () => {
    const from = swipeStartPoint(touch([{ x: 80, y: 500 }]));
    expect(swipeEndDirection(from, { touches: [], changedTouches: [{ clientX: 290, clientY: 495 }] })).toBe("right");
  });

  it("deslizar en vertical no dispara navegación", () => {
    const from = swipeStartPoint(touch([{ x: 200, y: 600 }]));
    expect(swipeEndDirection(from, { touches: [], changedTouches: [{ clientX: 205, clientY: 250 }] })).toBeNull();
  });
});
