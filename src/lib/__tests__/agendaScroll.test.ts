/**
 * Tests de a que altura abre la agenda.
 *
 * El caso que motivo la funcion: un tramo cuyos eventos estan a las 18:00 se
 * veia vacio al abrir, porque la grilla arrancaba fija a las 06:00 y en
 * pantalla entran ~10hs. Navegando con el dedo era facil pasarlo de largo.
 */
import { describe, it, expect } from "vitest";
import { scrollTargetMinutes, DEFAULT_START_HOUR } from "../../features/events/utils/agendaScroll";

const H = (h: number) => h * 60;
/** Alto tipico de la grilla en pantalla: ~10hs. */
const VISTA = H(10);

describe("scrollTargetMinutes", () => {
  it("sin eventos abre en la hora por defecto", () => {
    expect(scrollTargetMinutes({ startMinutes: [], viewportMinutes: VISTA }))
      .toBe(H(DEFAULT_START_HOUR));
  });

  it("con un evento a la tarde, lo deja a la vista", () => {
    // Es EL caso del bug: antes esto abria en 06:00 y no se veia nada.
    const top = scrollTargetMinutes({ startMinutes: [H(18)], viewportMinutes: VISTA });
    expect(top).toBeLessThanOrEqual(H(18));
    expect(top + VISTA).toBeGreaterThan(H(18));
    expect(top).toBeGreaterThan(H(DEFAULT_START_HOUR));
  });

  it("deja aire arriba del primer evento", () => {
    // Pegado al borde parece cortado: se ve que arriba no hay nada.
    // Con vista de 6hs el tope del día no interfiere y el margen se respeta.
    expect(scrollTargetMinutes({ startMinutes: [H(18)], viewportMinutes: H(6) })).toBe(H(17));
  });

  it("un evento temprano no scrollea a negativo", () => {
    expect(scrollTargetMinutes({ startMinutes: [H(0)], viewportMinutes: VISTA })).toBe(0);
    expect(scrollTargetMinutes({ startMinutes: [30], viewportMinutes: VISTA })).toBe(0);
  });

  it("con varios eventos apunta al mas temprano", () => {
    const top = scrollTargetMinutes({ startMinutes: [H(14), H(9), H(11)], viewportMinutes: VISTA });
    expect(top).toBe(H(8));
  });

  it("si todos entran en pantalla, los muestra a todos", () => {
    // 08:00 y 16:00 con 10hs de vista: entran los dos si se corre un poco.
    const top = scrollTargetMinutes({ startMinutes: [H(8), H(16)], viewportMinutes: VISTA });
    expect(top + VISTA).toBeGreaterThanOrEqual(H(16));
    expect(top).toBeLessThanOrEqual(H(8));
  });

  it("si no entran todos, prioriza el primero", () => {
    // 07:00 y 23:00 no entran juntos en 10hs: se muestra el de la mañana.
    const top = scrollTargetMinutes({ startMinutes: [H(7), H(23)], viewportMinutes: VISTA });
    expect(top).toBeLessThanOrEqual(H(7));
    expect(top + VISTA).toBeGreaterThan(H(7));
  });

  it("nunca scrollea mas alla del final del dia", () => {
    const top = scrollTargetMinutes({ startMinutes: [H(23) + 45], viewportMinutes: VISTA });
    expect(top).toBeLessThanOrEqual(24 * 60 - VISTA);
    // Y el evento sigue viendose.
    expect(top + VISTA).toBeGreaterThan(H(23) + 45);
  });

  it("aguanta una pantalla mas alta que el dia entero", () => {
    expect(scrollTargetMinutes({ startMinutes: [H(18)], viewportMinutes: H(30) })).toBe(0);
  });

  it("ignora valores corruptos sin romper", () => {
    const top = scrollTargetMinutes({
      startMinutes: [NaN, Infinity, H(15)],
      viewportMinutes: VISTA,
    });
    expect(Number.isFinite(top)).toBe(true);
    expect(top).toBe(H(14));
  });

  it("si todos los valores son basura, cae al default", () => {
    expect(scrollTargetMinutes({ startMinutes: [NaN, Infinity], viewportMinutes: VISTA }))
      .toBe(H(DEFAULT_START_HOUR));
  });
});
