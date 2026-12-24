/**
 * Repeticion de eventos. Lo que se protege aca es la decision de fondo: un
 * evento semanal es UNA regla que se expande al dibujar, no N copias en la
 * base. Si alguna vez alguien "optimiza" materializando apariciones, estos
 * tests dejan de tener sentido y hay que discutirlo, no borrarlos.
 */
import { describe, it, expect } from "vitest";
import {
  expandEvent,
  occurrencesByDate,
  nextOccurrence,
  isEventVisible,
  repeatSummary,
  repeatEveryOf,
  MAX_REPEAT_EVERY,
} from "../../features/events/utils/eventRecurrence";
import { DAY_LABELS } from "../../features/events/utils/eventTime";
import { AgendaEvent } from "../../features/events/types";

// 2026-09-15 es martes.
const ev = (over: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id: over.id ?? "e1",
  title: over.title ?? "Clase de Análisis",
  date: over.date ?? "2026-09-15",
  startMinutes: over.startMinutes ?? 540,
  duration: over.duration ?? 120,
  kind: over.kind ?? "fijo",
  notes: over.notes ?? "",
  repeat: over.repeat ?? "none",
  repeatEvery: over.repeatEvery ?? 1,
  repeatUntil: over.repeatUntil ?? "",
  active: over.active ?? true,
  remindBefore: over.remindBefore ?? 0,
  createdAt: over.createdAt ?? "2026-09-15T00:00:00.000Z",
  updatedAt: over.updatedAt ?? "2026-09-15T00:00:00.000Z",
});

const dates = (list: { date: string }[]) => list.map((o) => o.date);

describe("expansión de eventos que no repiten", () => {
  it("aparece una sola vez, y solo si cae en el rango", () => {
    const e = ev({ date: "2026-09-15" });
    expect(dates(expandEvent(e, "2026-09-13", "2026-09-19"))).toEqual(["2026-09-15"]);
    expect(expandEvent(e, "2026-09-16", "2026-09-19")).toEqual([]);
    expect(expandEvent(e, "2026-09-01", "2026-09-14")).toEqual([]);
  });

  it("los bordes del rango son inclusivos", () => {
    const e = ev({ date: "2026-09-15" });
    expect(expandEvent(e, "2026-09-15", "2026-09-15")).toHaveLength(1);
  });
});

describe("expansión semanal", () => {
  it("una clase de los martes cae todos los martes", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15" });
    expect(dates(expandEvent(e, "2026-09-13", "2026-10-10"))).toEqual([
      "2026-09-15", "2026-09-22", "2026-09-29", "2026-10-06",
    ]);
  });

  it("no aparece antes de la primera fecha", () => {
    // La cursada arranca en septiembre: en agosto no hay clase.
    const e = ev({ repeat: "weekly", date: "2026-09-15" });
    expect(expandEvent(e, "2026-08-01", "2026-09-14")).toEqual([]);
  });

  it("deja de aparecer después del corte", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatUntil: "2026-09-29" });
    expect(dates(expandEvent(e, "2026-09-01", "2026-12-31"))).toEqual([
      "2026-09-15", "2026-09-22", "2026-09-29",
    ]);
  });

  it("el corte incluye el mismo día en que cae la última aparición", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatUntil: "2026-09-22" });
    expect(dates(expandEvent(e, "2026-09-01", "2026-12-31"))).toEqual(["2026-09-15", "2026-09-22"]);
  });

  it("sin corte sigue apareciendo años después", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15" });
    // 2031-09-16 es martes.
    expect(dates(expandEvent(e, "2031-09-14", "2031-09-20"))).toEqual(["2031-09-16"]);
  });

  it("cruza el cambio de mes y de año sin correrse de día de semana", () => {
    const e = ev({ repeat: "weekly", date: "2026-12-29" }); // martes
    const out = dates(expandEvent(e, "2026-12-28", "2027-01-20"));
    expect(out).toEqual(["2026-12-29", "2027-01-05", "2027-01-12", "2027-01-19"]);
  });

  it("un rango que empieza justo en una aparición la incluye", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15" });
    expect(dates(expandEvent(e, "2026-09-22", "2026-09-28"))).toEqual(["2026-09-22"]);
  });
});

describe("frecuencia — cada N semanas", () => {
  it("semana de por medio saltea una", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2 });
    expect(dates(expandEvent(e, "2026-09-13", "2026-10-31"))).toEqual([
      "2026-09-15", "2026-09-29", "2026-10-13", "2026-10-27",
    ]);
  });

  it("cada 3 semanas", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 3 });
    expect(dates(expandEvent(e, "2026-09-13", "2026-11-30"))).toEqual([
      "2026-09-15", "2026-10-06", "2026-10-27", "2026-11-17",
    ]);
  });

  it("la fase se cuenta desde `date`, no desde el borde del rango", () => {
    // EL test que importa: con semana de por medio, una ventana que arranca en
    // una semana "sin" no debe inventar una aparición ahí. Si la cuenta se
    // hiciera desde el inicio del rango, esta semana traería la clase.
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2 });
    expect(expandEvent(e, "2026-09-20", "2026-09-26")).toEqual([]);
    expect(dates(expandEvent(e, "2026-09-27", "2026-10-03"))).toEqual(["2026-09-29"]);
  });

  it("mantiene la fase al saltar meses adelante", () => {
    // 2026-09-15 + 26 ciclos de 2 semanas = 2027-09-14.
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2 });
    expect(dates(expandEvent(e, "2027-09-12", "2027-09-18"))).toEqual(["2027-09-14"]);
    // La semana intermedia sigue vacía un año después.
    expect(expandEvent(e, "2027-09-19", "2027-09-25")).toEqual([]);
  });

  it("el corte se respeta igual con ciclo largo", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2, repeatUntil: "2026-10-12" });
    expect(dates(expandEvent(e, "2026-09-01", "2026-12-31"))).toEqual(["2026-09-15", "2026-09-29"]);
  });

  it("nextOccurrence respeta el ciclo", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2 });
    expect(nextOccurrence(e, "2026-09-16")).toBe("2026-09-29");
    expect(nextOccurrence(e, "2026-09-29")).toBe("2026-09-29");
    expect(nextOccurrence(e, "2026-09-30")).toBe("2026-10-13");
  });

  it("un evento de cada 2 semanas ocupa el mismo único documento", () => {
    // La razón de ser del diseño no cambia con la frecuencia.
    const map = occurrencesByDate(
      [ev({ id: "clase", repeat: "weekly", date: "2026-09-15", repeatEvery: 2 })],
      "2026-09-13",
      "2026-10-31"
    );
    const ids = new Set([...map.values()].flat().map((o) => o.event.id));
    expect(ids).toEqual(new Set(["clase"]));
  });
});

describe("saneo de la frecuencia", () => {
  it("un dato viejo sin el campo vale 1", () => {
    expect(repeatEveryOf({} as never)).toBe(1);
    expect(repeatEveryOf({ repeatEvery: undefined } as never)).toBe(1);
  });

  it("valores imposibles caen a 1 en vez de colgar la expansión", () => {
    // Un 0 haría un bucle que nunca avanza: es el caso que justifica el saneo.
    expect(repeatEveryOf({ repeatEvery: 0 })).toBe(1);
    expect(repeatEveryOf({ repeatEvery: -5 })).toBe(1);
    expect(repeatEveryOf({ repeatEvery: NaN })).toBe(1);
  });

  it("un repeatEvery de 0 no cuelga expandEvent", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 0 });
    // Se comporta como semanal, no como bucle infinito.
    expect(dates(expandEvent(e, "2026-09-13", "2026-09-30"))).toEqual([
      "2026-09-15", "2026-09-22", "2026-09-29",
    ]);
  });

  it("se topea en el máximo", () => {
    expect(repeatEveryOf({ repeatEvery: 9999 })).toBe(MAX_REPEAT_EVERY);
  });

  it("redondea un decimal en vez de producir fechas corridas", () => {
    expect(repeatEveryOf({ repeatEvery: 2.4 })).toBe(2);
  });
});

describe("el interruptor on/off", () => {
  it("apagado, el evento semanal no aporta apariciones", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", active: false });
    expect(expandEvent(e, "2026-09-01", "2026-12-31")).toEqual([]);
    expect(isEventVisible(e)).toBe(false);
  });

  it("apagar no borra: volver a prender devuelve las mismas fechas", () => {
    const off = ev({ repeat: "weekly", date: "2026-09-15", active: false });
    const on = { ...off, active: true };
    expect(expandEvent(off, "2026-09-13", "2026-10-10")).toEqual([]);
    expect(dates(expandEvent(on, "2026-09-13", "2026-10-10"))).toEqual([
      "2026-09-15", "2026-09-22", "2026-09-29", "2026-10-06",
    ]);
  });

  it("un evento puntual NO se oculta por active:false", () => {
    // Apagarlo lo volvería invisible en la agenda sin forma de encontrarlo.
    const e = ev({ repeat: "none", date: "2026-09-15", active: false });
    expect(isEventVisible(e)).toBe(true);
    expect(dates(expandEvent(e, "2026-09-13", "2026-09-19"))).toEqual(["2026-09-15"]);
  });
});

describe("compatibilidad con eventos viejos", () => {
  it("un evento sin los campos nuevos se comporta como puntual y visible", () => {
    // El shape exacto que tiene un evento cargado antes de la repetición.
    const viejo = {
      id: "v1", title: "Turno médico", date: "2026-09-16",
      startMinutes: 600, duration: 30, kind: "puntual", notes: "",
      createdAt: "x", updatedAt: "x",
    } as unknown as AgendaEvent;
    expect(isEventVisible(viejo)).toBe(true);
    expect(dates(expandEvent(viejo, "2026-09-13", "2026-09-19"))).toEqual(["2026-09-16"]);
  });
});

describe("datos corruptos no rompen el render", () => {
  it("una fecha inválida no produce apariciones ni cuelga", () => {
    const e = ev({ repeat: "weekly", date: "no-es-fecha" });
    expect(expandEvent(e, "2026-09-01", "2026-12-31")).toEqual([]);
  });

  it("un corte anterior al inicio se ignora en vez de ocultar el evento", () => {
    // Preferimos repetir de más antes que un evento invisible sin explicación.
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatUntil: "2026-01-01" });
    expect(dates(expandEvent(e, "2026-09-13", "2026-09-23"))).toEqual(["2026-09-15", "2026-09-22"]);
  });

  it("un rango enorme no expande sin límite", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15" });
    expect(expandEvent(e, "2026-09-01", "2999-12-31").length).toBeLessThanOrEqual(400);
  });
});

describe("occurrencesByDate — lo que consume la grilla", () => {
  it("agrupa apariciones de varios eventos por columna", () => {
    const map = occurrencesByDate(
      [
        ev({ id: "clase", repeat: "weekly", date: "2026-09-15" }),
        ev({ id: "turno", repeat: "none", date: "2026-09-16" }),
        ev({ id: "gym", repeat: "weekly", date: "2026-09-15", startMinutes: 1080 }),
      ],
      "2026-09-13",
      "2026-09-19"
    );
    expect(map.get("2026-09-15")?.map((o) => o.event.id).sort()).toEqual(["clase", "gym"]);
    expect(map.get("2026-09-16")?.map((o) => o.event.id)).toEqual(["turno"]);
    expect(map.get("2026-09-17")).toBeUndefined();
  });

  it("el mismo evento semanal aparece en dos semanas distintas", () => {
    const map = occurrencesByDate(
      [ev({ id: "clase", repeat: "weekly", date: "2026-09-15" })],
      "2026-09-13",
      "2026-09-26"
    );
    expect(map.get("2026-09-15")).toHaveLength(1);
    expect(map.get("2026-09-22")).toHaveLength(1);
    // Misma regla, un solo id: editar una edita las dos.
    expect(map.get("2026-09-15")![0].event.id).toBe(map.get("2026-09-22")![0].event.id);
  });
});

describe("nextOccurrence — ordena la lista de próximos", () => {
  it("un semanal viejo se ordena por su próxima clase, no por cuando arrancó", () => {
    const e = ev({ repeat: "weekly", date: "2026-03-10" }); // arrancó en marzo
    expect(nextOccurrence(e, "2026-09-15")).toBe("2026-09-15");
    expect(nextOccurrence(e, "2026-09-16")).toBe("2026-09-22");
  });

  it("devuelve la fecha propia si todavía no empezó", () => {
    const e = ev({ repeat: "weekly", date: "2026-10-06" });
    expect(nextOccurrence(e, "2026-09-15")).toBe("2026-10-06");
  });

  it("null cuando ya pasó el corte o está apagado", () => {
    expect(
      nextOccurrence(ev({ repeat: "weekly", date: "2026-03-10", repeatUntil: "2026-07-01" }), "2026-09-15")
    ).toBeNull();
    expect(
      nextOccurrence(ev({ repeat: "weekly", date: "2026-03-10", active: false }), "2026-09-15")
    ).toBeNull();
  });

  it("un puntual que ya pasó no tiene próxima", () => {
    expect(nextOccurrence(ev({ date: "2026-09-01" }), "2026-09-15")).toBeNull();
    expect(nextOccurrence(ev({ date: "2026-09-20" }), "2026-09-15")).toBe("2026-09-20");
  });
});

describe("repeatSummary", () => {
  it("nombra el día de semana de la primera aparición", () => {
    expect(repeatSummary(ev({ repeat: "weekly", date: "2026-09-15" }), DAY_LABELS)).toBe("Todos los martes");
    expect(repeatSummary(ev({ repeat: "weekly", date: "2026-09-14" }), DAY_LABELS)).toBe("Todos los lunes");
  });

  it("vacío si no repite", () => {
    expect(repeatSummary(ev({ repeat: "none" }), DAY_LABELS)).toBe("");
  });

  it("describe el ciclo sin ambigüedad", () => {
    // "cada 2 martes" se lee como "dos martes juntos": por eso N=2 tiene frase propia.
    expect(repeatSummary(ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2 }), DAY_LABELS))
      .toBe("Un martes de por medio");
    expect(repeatSummary(ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 3 }), DAY_LABELS))
      .toBe("Cada 3 martes");
  });
});
