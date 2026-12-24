/**
 * Arrastrar en la agenda: crear con el gesto y mover un evento.
 *
 * Lo que se testea es la aritmetica, no el DOM — es justamente por eso que la
 * regla vive en un modulo puro. Los casos que importan son los bordes: el
 * arrastre hacia arriba, el que no llega a moverse, y el que se pasa de
 * medianoche.
 */
import { describe, it, expect } from "vitest";
import {
  snapMinutes, minutesFromFraction, dragRange, movedStart, columnAt,
  SNAP_MINUTES, MIN_DRAG_DURATION,
} from "../../features/events/utils/agendaDrag";
import { MINUTES_IN_DAY } from "../../features/events/utils/eventTime";
import { nowMark, msUntilNextMinute, NOW_TICK_MS } from "../../features/events/utils/agendaNow";

describe("snap de 15 minutos", () => {
  it("redondea al cuarto de hora mas cercano", () => {
    expect(snapMinutes(0)).toBe(0);
    expect(snapMinutes(7)).toBe(0);
    expect(snapMinutes(8)).toBe(15);
    expect(snapMinutes(973)).toBe(975); // 16:13 → 16:15
  });

  it("no se sale del dia", () => {
    expect(snapMinutes(-40)).toBe(0);
    expect(snapMinutes(99999)).toBe(MINUTES_IN_DAY);
  });

  it("un valor basura no propaga NaN a la posicion del bloque", () => {
    expect(snapMinutes(NaN)).toBe(0);
    expect(snapMinutes(Infinity)).toBe(MINUTES_IN_DAY);
  });
});

describe("fraccion de la columna → minuto", () => {
  it("mapea los extremos del dia", () => {
    expect(minutesFromFraction(0)).toBe(0);
    expect(minutesFromFraction(1)).toBe(MINUTES_IN_DAY);
    expect(minutesFromFraction(0.5)).toBe(720);
  });

  it("satura fuera de la grilla en vez de dar un minuto imposible", () => {
    // El dedo puede salirse de la columna hacia arriba o hacia abajo.
    expect(minutesFromFraction(-0.3)).toBe(0);
    expect(minutesFromFraction(2)).toBe(MINUTES_IN_DAY);
  });
});

describe("dragRange — crear arrastrando sobre una franja vacia", () => {
  it("de 14:00 a 15:30 da un evento de hora y media", () => {
    expect(dragRange(840, 930)).toEqual({ startMinutes: 840, duration: 90 });
  });

  it("arrastrar HACIA ARRIBA vale igual que hacia abajo", () => {
    // El dedo puede empezar en la hora de fin y subir: exigir que el segundo
    // extremo sea mayor seria una regla que la mano no conoce.
    expect(dragRange(930, 840)).toEqual({ startMinutes: 840, duration: 90 });
  });

  it("un arrastre minimo da el paso del snap, nunca un evento de 0 minutos", () => {
    // Un bloque de duracion 0 no se puede ni ver ni volver a tocar.
    const r = dragRange(600, 602);
    expect(r.duration).toBe(MIN_DRAG_DURATION);
    expect(r.startMinutes).toBe(600);
  });

  it("los extremos caen en el snap", () => {
    const r = dragRange(607, 668); // 10:07 → 11:08
    expect(r.startMinutes % SNAP_MINUTES).toBe(0);
    expect(r.duration % SNAP_MINUTES).toBe(0);
  });

  it("no cruza medianoche: arrastrar hasta el fondo se apoya en las 24:00", () => {
    const r = dragRange(1400, MINUTES_IN_DAY + 500);
    expect(r.startMinutes + r.duration).toBeLessThanOrEqual(MINUTES_IN_DAY);
  });

  it("apoyarse en el ultimo instante del dia deja lugar para la duracion minima", () => {
    // Si el arranque fuera 1440 no quedaria lugar para ningun evento.
    const r = dragRange(MINUTES_IN_DAY, MINUTES_IN_DAY);
    expect(r.startMinutes).toBe(MINUTES_IN_DAY - MIN_DRAG_DURATION);
    expect(r.duration).toBe(MIN_DRAG_DURATION);
  });
});

describe("movedStart — mover un evento existente", () => {
  it("respeta DONDE se agarro el evento", () => {
    // Un evento de 10:00 agarrado por su minuto 30 (las 10:30) y soltado a las
    // 14:30 arranca a las 14:00, no a las 14:30. Sin esto el bloque salta.
    expect(movedStart(870, 30, 120)).toBe(840);
  });

  it("cae en el snap", () => {
    expect(movedStart(877, 0, 60) % SNAP_MINUTES).toBe(0);
  });

  it("no empuja el evento fuera del dia: se apoya contra las 24:00", () => {
    // La duracion NO se recorta al mover: el gesto decia "movelo", no
    // "acortalo".
    const start = movedStart(MINUTES_IN_DAY, 0, 120);
    expect(start).toBe(MINUTES_IN_DAY - 120);
  });

  it("no lo saca por arriba tampoco", () => {
    expect(movedStart(10, 60, 60)).toBe(0);
  });

  it("un evento larguisimo no da un arranque negativo", () => {
    expect(movedStart(600, 0, MINUTES_IN_DAY * 2)).toBe(0);
  });
});

describe("columnAt — en que dia cayo el dedo", () => {
  it("ubica la columna por el ancho", () => {
    expect(columnAt(0, 100, 7)).toBe(0);
    expect(columnAt(250, 100, 7)).toBe(2);
    expect(columnAt(699, 100, 7)).toBe(6);
  });

  it("arrastrar fuera de la grilla satura en el primer o ultimo dia visible", () => {
    expect(columnAt(-500, 100, 7)).toBe(0);
    expect(columnAt(5000, 100, 7)).toBe(6);
  });

  it("no divide por cero si todavia no se midio el ancho", () => {
    expect(columnAt(300, 0, 7)).toBe(0);
    expect(columnAt(300, 100, 0)).toBe(0);
  });
});

describe("la linea del momento presente", () => {
  it("usa la hora LOCAL de pared, no una cuenta sobre el timestamp", () => {
    // En los dias con cambio de horario el dia no dura 1440 minutos: restar
    // medianoche del timestamp correria la linea una hora entera.
    const d = new Date(2026, 8, 21, 18, 40, 30);
    const m = nowMark(d);
    expect(m.minutes).toBe(18 * 60 + 40);
    expect(m.dateKey).toBe("2026-09-21");
    expect(m.fraction).toBeCloseTo((18 * 60 + 40) / MINUTES_IN_DAY, 10);
  });

  it("la medianoche queda arriba de todo y las 23:59 abajo", () => {
    expect(nowMark(new Date(2026, 8, 21, 0, 0, 0)).fraction).toBe(0);
    expect(nowMark(new Date(2026, 8, 21, 23, 59, 0)).fraction).toBeLessThan(1);
  });

  it("el primer tick se alinea al cambio de minuto", () => {
    // Sin esto, abriendo a las 18:40:59 la linea se queda en 18:40 hasta las
    // 18:41:59: casi un minuto de atraso permanente.
    expect(msUntilNextMinute(new Date(2026, 8, 21, 18, 40, 59, 0))).toBe(1000);
    expect(msUntilNextMinute(new Date(2026, 8, 21, 18, 40, 0, 0))).toBe(NOW_TICK_MS);
  });
});
