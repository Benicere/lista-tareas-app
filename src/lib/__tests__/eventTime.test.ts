/**
 * Lógica de tiempo y layout de la agenda.
 *
 * Lo que protegen estos tests (no son assertions que se cumplen solas):
 * - Que un horario arbitrario (13:17 → 16:49) se preserve al minuto. Es el
 *   requisito que motivó modelar el tiempo en minutos y no en celdas de hora.
 * - Que las fechas NO pasen por UTC. `new Date("2026-08-26")` en ART cae el 25:
 *   el mismo error que en su momento etiquetó mal los JSON del Analizador
 *   (punto 10 de CLAUDE.md).
 * - Que la navegación de semanas no tenga tope ni se rompa en los bordes de
 *   mes, año y DST.
 * - Que dos eventos solapados no se tapen entre sí.
 */
import { describe, it, expect } from "vitest";
import {
  parseTime,
  formatTime,
  formatEndTime,
  formatRange,
  formatDuration,
  toDateKey,
  fromDateKey,
  isValidDateKey,
  coerceDateKey,
  startOfWeek,
  weekDays,
  addDays,
  addWeeks,
  formatWeekRange,
  formatRangeOfDays,
  clampToDay,
  MINUTES_IN_DAY,
} from "../../features/events/utils/eventTime";
import { layoutDayEvents, sortDayEvents, groupByDate } from "../../features/events/utils/eventLayout";
import {
  kindStyleIn, defaultKindId, toKindStyle, softColor, isHexColor, coerceKindId,
  cleanKindName, SEED_EVENT_KINDS, FALLBACK_KIND_COLOR, MAX_KIND_NAME,
} from "../../features/events/utils/eventKinds";
import { AgendaEvent, EventOccurrence } from "../../features/events/types";

const ev = (over: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id: over.id ?? "e1",
  title: over.title ?? "Evento",
  date: over.date ?? "2026-09-15",
  startMinutes: over.startMinutes ?? 540,
  duration: over.duration ?? 60,
  kind: over.kind ?? "puntual",
  notes: over.notes ?? "",
  repeat: over.repeat ?? "none",
  repeatEvery: over.repeatEvery ?? 1,
  repeatUntil: over.repeatUntil ?? "",
  active: over.active ?? true,
  remindBefore: over.remindBefore ?? 0,
  createdAt: over.createdAt ?? "2026-09-15T00:00:00.000Z",
  updatedAt: over.updatedAt ?? "2026-09-15T00:00:00.000Z",
});

/**
 * El layout trabaja con APARICIONES, no con eventos: un evento semanal cae en
 * varias columnas y cada una necesita su fecha. Para los tests de geometría la
 * aparición es la del propio `date` del evento.
 */
const occ = (over: Partial<AgendaEvent> = {}): EventOccurrence => {
  const e = ev(over);
  return { event: e, date: e.date };
};

describe("horarios con minutos arbitrarios", () => {
  it("13:17 y 16:49 sobreviven el ida y vuelta al minuto", () => {
    // El caso que motivó todo el diseño: si el tiempo se guardara por celdas
    // de hora, esto se redondearía a 13:00–17:00.
    const start = parseTime("13:17");
    const end = parseTime("16:49");
    expect(start).toBe(13 * 60 + 17);
    expect(end).toBe(16 * 60 + 49);
    expect(formatTime(start!)).toBe("13:17");
    expect(formatTime(end!)).toBe("16:49");
    expect(formatRange(start!, end! - start!)).toBe("13:17 – 16:49");
    expect(formatDuration(end! - start!)).toBe("3h 32m");
  });

  it("rechaza horas que no existen", () => {
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("12:60")).toBeNull();
    expect(parseTime("hola")).toBeNull();
    expect(parseTime("")).toBeNull();
  });

  it("formatDuration distingue horas exactas de las que no lo son", () => {
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(120)).toBe("2h");
    expect(formatDuration(212)).toBe("3h 32m");
  });
});

describe("eventos que terminan a medianoche", () => {
  // Regresión: formatTime satura en 23:59 (representa un instante del día),
  // pero el FIN de un evento es un límite y 1440 es legítimo. Sin la
  // distinción, un evento de 23:00 a medianoche se mostraba "23:00 – 23:59" y
  // al editarlo el formulario le recortaba un minuto en silencio.
  it("el fin del día se muestra como 24:00, no como 23:59", () => {
    expect(formatEndTime(MINUTES_IN_DAY)).toBe("24:00");
    expect(formatRange(23 * 60, 60)).toBe("23:00 – 24:00");
  });

  it("formatTime sigue saturando: un instante nunca es 24:00", () => {
    expect(formatTime(MINUTES_IN_DAY)).toBe("23:59");
    expect(formatTime(MINUTES_IN_DAY - 1)).toBe("23:59");
  });

  it("un fin normal no se ve afectado", () => {
    expect(formatEndTime(16 * 60 + 49)).toBe("16:49");
    expect(formatRange(13 * 60 + 17, 212)).toBe("13:17 – 16:49");
  });

  it("clampToDay permite llegar justo a medianoche sin recortar", () => {
    const { startMinutes, duration } = clampToDay(23 * 60, 60);
    expect(startMinutes + duration).toBe(MINUTES_IN_DAY);
    expect(duration).toBe(60);
  });
});

describe("coerceDateKey — una fecha mala no envenena el POST", () => {
  // Regresión del bug más grave de la agenda: el server rechaza el POST ENTERO
  // con 400 si una sola fecha no es yyyy-MM-dd. Un evento importado con otro
  // formato dejaba la agenda sin sincronizar para siempre, y el evento
  // culpable era invisible en la UI (no matchea ninguna columna).
  it("deja pasar una fecha que ya es válida", () => {
    expect(coerceDateKey("2031-08-26")).toBe("2031-08-26");
  });

  it("convierte dd/MM/yyyy, el formato del resto de la app", () => {
    expect(coerceDateKey("26/08/2031")).toBe("2031-08-26");
    expect(coerceDateKey("1/2/2026")).toBe("2026-02-01");
  });

  it("cae al fallback ante basura, en vez de propagar la fecha rota", () => {
    expect(coerceDateKey("cualquier cosa", "2026-09-15")).toBe("2026-09-15");
    expect(coerceDateKey(undefined, "2026-09-15")).toBe("2026-09-15");
    expect(coerceDateKey(null, "2026-09-15")).toBe("2026-09-15");
    expect(coerceDateKey("", "2026-09-15")).toBe("2026-09-15");
    expect(coerceDateKey(12345, "2026-09-15")).toBe("2026-09-15");
  });

  it("una fecha que no existe en el calendario no pasa", () => {
    expect(coerceDateKey("2026-02-31", "2026-09-15")).toBe("2026-09-15");
    expect(coerceDateKey("31/02/2026", "2026-09-15")).toBe("2026-09-15");
  });

  it("sin fallback usable devuelve hoy, nunca un string inválido", () => {
    for (const entrada of ["basura", "", "2026-13-40"]) {
      const out = coerceDateKey(entrada);
      expect(isValidDateKey(out)).toBe(true);
    }
    expect(coerceDateKey("basura", "tampoco-sirve")).toBe(toDateKey(new Date()));
  });

  it("el resultado SIEMPRE pasa la validación del server", () => {
    // La garantía que importa: pase lo que pase, el POST no se rechaza.
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/; // el mismo del endpoint
    const entradas = ["2026-09-15", "26/08/2031", "basura", "", null, undefined, 42, {}, []];
    for (const e of entradas) {
      expect(DATE_RE.test(coerceDateKey(e))).toBe(true);
    }
  });
});

describe("fechas locales — nunca UTC", () => {
  it("fromDateKey no corre el día hacia atrás", () => {
    // `new Date("2031-08-26")` se parsea como medianoche UTC y en ART (UTC-3)
    // cae el 25. Ese es el bug que este helper existe para no tener.
    const d = fromDateKey("2031-08-26")!;
    expect(d.getFullYear()).toBe(2031);
    expect(d.getMonth()).toBe(7);
    expect(d.getDate()).toBe(26);
  });

  it("toDateKey y fromDateKey son inversos", () => {
    for (const key of ["2026-01-01", "2026-12-31", "2031-08-26", "1998-06-30"]) {
      expect(toDateKey(fromDateKey(key)!)).toBe(key);
    }
  });

  it("rechaza fechas que no existen en el calendario", () => {
    expect(isValidDateKey("2026-02-31")).toBe(false);
    expect(isValidDateKey("2026-13-01")).toBe(false);
    expect(isValidDateKey("26-08-2031")).toBe(false);
    expect(isValidDateKey("")).toBe(false);
  });

  it("acepta el 29 de febrero solo en año bisiesto", () => {
    expect(isValidDateKey("2028-02-29")).toBe(true);
    expect(isValidDateKey("2027-02-29")).toBe(false);
  });
});

describe("la semana va de domingo a sábado", () => {
  it("startOfWeek cae siempre en domingo", () => {
    for (const key of ["2026-09-15", "2026-09-13", "2026-09-19", "2031-08-26"]) {
      expect(startOfWeek(fromDateKey(key)!).getDay()).toBe(0);
    }
  });

  it("un domingo es su propio inicio de semana", () => {
    const dom = fromDateKey("2026-09-13")!; // domingo
    expect(dom.getDay()).toBe(0);
    expect(toDateKey(startOfWeek(dom))).toBe("2026-09-13");
  });

  it("weekDays devuelve 7 días consecutivos, domingo → sábado", () => {
    const days = weekDays(startOfWeek(fromDateKey("2026-09-15")!));
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.getDay())).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(days.map(toDateKey)).toEqual([
      "2026-09-13", "2026-09-14", "2026-09-15", "2026-09-16",
      "2026-09-17", "2026-09-18", "2026-09-19",
    ]);
  });
});

describe("navegación de semanas sin límite", () => {
  it("llega al 26/08/2031 sin tope", () => {
    // El requisito explícito: "si quiero ir al 26 del 8 del 2031 debería poder".
    const target = fromDateKey("2031-08-26")!;
    const semana = weekDays(startOfWeek(target)).map(toDateKey);
    expect(semana).toContain("2031-08-26");
  });

  it("avanzar y retroceder N semanas vuelve al mismo punto", () => {
    const base = startOfWeek(fromDateKey("2026-09-15")!);
    for (const n of [1, 52, 260, -260]) {
      expect(toDateKey(addWeeks(addWeeks(base, n), -n))).toBe(toDateKey(base));
    }
  });

  it("cruza bordes de mes y de año sin romperse", () => {
    const finDeAnio = startOfWeek(fromDateKey("2026-12-28")!);
    const days = weekDays(finDeAnio).map(toDateKey);
    expect(days[0].startsWith("2026-12")).toBe(true);
    expect(days[6].startsWith("2027-01")).toBe(true);
    expect(formatWeekRange(finDeAnio)).toContain("2027");
  });

  it("el resultado de addWeeks sigue siendo domingo (incluso cruzando DST)", () => {
    // En ART el cambio de hora no está vigente, pero setDate sobre un Date
    // local es la operación que sobrevive a cualquier salto de offset.
    let w = startOfWeek(fromDateKey("2026-01-04")!);
    for (let i = 0; i < 120; i++) {
      w = addWeeks(w, 1);
      expect(w.getDay()).toBe(0);
    }
  });
});

describe("rango de días visible (mobile muestra 3, desktop 7)", () => {
  /** Réplica de la ventana deslizante de AgendaSection. */
  const windowOf = (weekAll: Date[], focusKey: string, count: number) => {
    if (count >= 7) return weekAll;
    const focusIdx = weekAll.findIndex((d) => toDateKey(d) === focusKey);
    const start = Math.max(0, Math.min(7 - count, (focusIdx < 0 ? 0 : focusIdx) - 1));
    return weekAll.slice(start, start + count);
  };

  const week = weekDays(startOfWeek(fromDateKey("2026-09-15")!)); // dom 13 → sáb 19

  it("la ventana siempre contiene el día enfocado", () => {
    // Es la garantía que importa: si el día enfocado se sale, la columna
    // resaltada desaparece y el usuario no sabe dónde está parado.
    for (const d of week) {
      const key = toDateKey(d);
      const visible = windowOf(week, key, 3).map(toDateKey);
      expect(visible).toContain(key);
    }
  });

  it("centra el día enfocado cuando hay lugar", () => {
    const visible = windowOf(week, "2026-09-16", 3).map(toDateKey); // miércoles
    expect(visible).toEqual(["2026-09-15", "2026-09-16", "2026-09-17"]);
  });

  it("se apoya contra el borde en el primer y último día de la semana", () => {
    expect(windowOf(week, "2026-09-13", 3).map(toDateKey)).toEqual([
      "2026-09-13", "2026-09-14", "2026-09-15",
    ]);
    expect(windowOf(week, "2026-09-19", 3).map(toDateKey)).toEqual([
      "2026-09-17", "2026-09-18", "2026-09-19",
    ]);
  });

  it("siempre devuelve exactamente `count` días", () => {
    for (const d of week) {
      expect(windowOf(week, toDateKey(d), 3)).toHaveLength(3);
    }
  });

  it("en desktop devuelve la semana entera sin tocar", () => {
    expect(windowOf(week, "2026-09-16", 7)).toEqual(week);
  });
});

describe("formatRangeOfDays", () => {
  it("formatea un tramo de 3 días", () => {
    const tramo = weekDays(startOfWeek(fromDateKey("2026-09-15")!)).slice(2, 5);
    expect(formatRangeOfDays(tramo)).toBe("15 sep – 17 sep 2026");
  });

  it("un solo día no se muestra como rango", () => {
    expect(formatRangeOfDays([fromDateKey("2026-09-15")!])).toBe("15 sep 2026");
  });

  it("cruzando el año muestra ambos", () => {
    const tramo = [fromDateKey("2026-12-31")!, fromDateKey("2027-01-01")!];
    expect(formatRangeOfDays(tramo)).toBe("31 dic 2026 – 1 ene 2027");
  });

  it("formatWeekRange sigue dando lo mismo que antes", () => {
    // Se reimplementó sobre formatRangeOfDays: verificamos que no cambió.
    expect(formatWeekRange(startOfWeek(fromDateKey("2026-09-15")!))).toBe("13 sep – 19 sep 2026");
  });

  it("una lista vacía no rompe", () => {
    expect(formatRangeOfDays([])).toBe("");
  });
});

describe("addDays", () => {
  it("corre días cruzando meses y años", () => {
    expect(toDateKey(addDays(fromDateKey("2026-09-15")!, 3))).toBe("2026-09-18");
    expect(toDateKey(addDays(fromDateKey("2026-12-31")!, 1))).toBe("2027-01-01");
    expect(toDateKey(addDays(fromDateKey("2027-01-01")!, -1))).toBe("2026-12-31");
  });

  it("addWeeks sigue siendo addDays × 7", () => {
    const base = startOfWeek(fromDateKey("2026-09-15")!);
    expect(toDateKey(addWeeks(base, 2))).toBe(toDateKey(addDays(base, 14)));
  });

  it("avanzar de a 3 días recorre la semana sin saltearse ninguno", () => {
    // Es como navega mobile: el tramo se corre 3 días por flecha.
    let d = fromDateKey("2026-09-13")!;
    const vistos = [toDateKey(d)];
    for (let i = 0; i < 2; i++) {
      d = addDays(d, 3);
      vistos.push(toDateKey(d));
    }
    expect(vistos).toEqual(["2026-09-13", "2026-09-16", "2026-09-19"]);
  });
});

describe("clampToDay — un evento nunca desborda su columna", () => {
  it("recorta la duración que cruzaría medianoche", () => {
    // 23:50 + 2h se recorta a 23:50–24:00 en vez de dibujarse fuera de la columna.
    const { startMinutes, duration } = clampToDay(23 * 60 + 50, 120);
    expect(startMinutes).toBe(1430);
    expect(duration).toBe(10);
    expect(startMinutes + duration).toBe(MINUTES_IN_DAY);
  });

  it("una duración inválida nunca produce un bloque de alto cero o negativo", () => {
    expect(clampToDay(540, 0).duration).toBe(1);
    expect(clampToDay(540, -30).duration).toBe(1);
    expect(clampToDay(540, NaN).duration).toBe(1);
  });

  it("satura un inicio fuera del día", () => {
    expect(clampToDay(-60, 30).startMinutes).toBe(0);
    expect(clampToDay(99999, 30).startMinutes).toBe(MINUTES_IN_DAY - 1);
  });
});

describe("layout — los eventos solapados no se tapan", () => {
  it("un evento solo ocupa el ancho completo", () => {
    const [p] = layoutDayEvents([occ({ startMinutes: 13 * 60 + 17, duration: 212 })]);
    expect(p.width).toBe(100);
    expect(p.left).toBe(0);
    // 13:17 = 797 minutos → 55.35% desde el tope.
    expect(p.top).toBeCloseTo((797 / 1440) * 100, 5);
    expect(p.height).toBeCloseTo((212 / 1440) * 100, 5);
  });

  it("dos eventos que se pisan se reparten la columna", () => {
    const out = layoutDayEvents([
      occ({ id: "a", startMinutes: 780, duration: 120 }), // 13:00–15:00
      occ({ id: "b", startMinutes: 870, duration: 90 }),  // 14:30–16:00
    ]);
    expect(out.map((p) => p.width)).toEqual([50, 50]);
    expect(out.map((p) => p.left).sort()).toEqual([0, 50]);
  });

  it("tres solapados se reparten en tres carriles", () => {
    const out = layoutDayEvents([
      occ({ id: "a", startMinutes: 600, duration: 180 }),
      occ({ id: "b", startMinutes: 630, duration: 180 }),
      occ({ id: "c", startMinutes: 660, duration: 180 }),
    ]);
    expect(out.every((p) => Math.abs(p.width - 100 / 3) < 1e-9)).toBe(true);
    expect(new Set(out.map((p) => p.column)).size).toBe(3);
  });

  it("eventos separados por un hueco vuelven al ancho completo", () => {
    const out = layoutDayEvents([
      occ({ id: "a", startMinutes: 540, duration: 60 }),  // 09:00–10:00
      occ({ id: "b", startMinutes: 780, duration: 60 }),  // 13:00–14:00
    ]);
    expect(out.map((p) => p.width)).toEqual([100, 100]);
  });

  it("un evento que termina justo cuando arranca el otro no cuenta como solape", () => {
    const out = layoutDayEvents([
      occ({ id: "a", startMinutes: 540, duration: 60 }), // 09:00–10:00
      occ({ id: "b", startMinutes: 600, duration: 60 }), // 10:00–11:00
    ]);
    expect(out.map((p) => p.width)).toEqual([100, 100]);
  });

  it("reutiliza un carril liberado en vez de agregar uno nuevo", () => {
    const out = layoutDayEvents([
      occ({ id: "largo", startMinutes: 540, duration: 300 }), // 09:00–14:00
      occ({ id: "x", startMinutes: 570, duration: 60 }),      // 09:30–10:30
      occ({ id: "y", startMinutes: 660, duration: 60 }),      // 11:00–12:00
    ]);
    // `y` no se pisa con `x`, así que entra en su mismo carril: 2 columnas, no 3.
    expect(new Set(out.map((p) => p.column)).size).toBe(2);
  });

  it("ordena por hora de inicio y el más largo primero a igualdad", () => {
    const orden = sortDayEvents([
      occ({ id: "tarde", startMinutes: 900, duration: 60 }),
      occ({ id: "corto", startMinutes: 540, duration: 30 }),
      occ({ id: "largo", startMinutes: 540, duration: 120 }),
    ]).map((o) => o.event.id);
    expect(orden).toEqual(["largo", "corto", "tarde"]);
  });

  it("no pierde ni duplica eventos al hacer el layout", () => {
    const entrada = [
      occ({ id: "a", startMinutes: 0, duration: 90 }),
      occ({ id: "b", startMinutes: 60, duration: 90 }),
      occ({ id: "c", startMinutes: 1400, duration: 39 }),
    ];
    const ids = layoutDayEvents(entrada).map((p) => p.event.id).sort();
    expect(ids).toEqual(["a", "b", "c"]);
  });

  it("un día sin eventos no rompe", () => {
    expect(layoutDayEvents([])).toEqual([]);
  });
});

describe("groupByDate", () => {
  it("agrupa por fecha conservando todos los eventos", () => {
    const map = groupByDate([
      ev({ id: "a", date: "2026-09-15" }),
      ev({ id: "b", date: "2026-09-15" }),
      ev({ id: "c", date: "2026-09-16" }),
    ]);
    expect(map.get("2026-09-15")).toHaveLength(2);
    expect(map.get("2026-09-16")).toHaveLength(1);
    expect(map.get("2026-09-17")).toBeUndefined();
  });
});

/**
 * Los tipos de evento dejaron de ser cinco constantes y un enum de la base: los
 * edita el usuario y viven en `event_kinds`. Lo que queda por testear es que el
 * dibujo NUNCA se rompa por un tipo borrado, que es el caso real — borrar un
 * tipo deja huerfanos a los eventos que lo usaban, a proposito.
 */
describe("tipos de evento", () => {
  const kinds = [
    toKindStyle({ id: "k1", name: "Fijo", color: "#4F6BED", order: 0 }),
    toKindStyle({ id: "k2", name: "Social", color: "#C2557A", order: 1 }),
  ];

  it("un kind que ya no existe se dibuja con el primer tipo, no rompe", () => {
    // Es el caso de un tipo borrado: el evento sigue ahi y tiene que verse.
    expect(kindStyleIn(kinds, "borrado").id).toBe("k1");
    expect(kindStyleIn(kinds, undefined).id).toBe("k1");
    expect(kindStyleIn(kinds, "k2").label).toBe("Social");
  });

  it("sin ningun tipo cargado devuelve algo dibujable igual", () => {
    // Cuenta recien migrada, o el usuario borro todo: la grilla no puede
    // quedar en blanco ni tirar.
    const vacio = kindStyleIn([], "loquesea");
    expect(vacio.color).toBe(FALLBACK_KIND_COLOR);
    expect(vacio.soft.startsWith("rgba(")).toBe(true);
  });

  it("el default de un evento nuevo es el primer tipo del usuario", () => {
    // El orden lo decide el, asi que el default es su decision y no una
    // constante nuestra.
    expect(defaultKindId(kinds)).toBe("k1");
    expect(defaultKindId([])).toBe("");
  });

  it("el relleno se DERIVA del color en vez de guardarse aparte", () => {
    expect(softColor("#4F6BED")).toBe("rgba(79, 107, 237, 0.16)");
    // Un color corrupto no puede dejar el bloque invisible.
    expect(softColor("no-es-un-color")).toBe(softColor(FALLBACK_KIND_COLOR));
  });

  it("un color invalido degrada al gris en vez de propagarse", () => {
    expect(isHexColor("#ABCDEF")).toBe(true);
    expect(isHexColor("#ABC")).toBe(false);
    expect(isHexColor("rojo")).toBe(false);
    expect(toKindStyle({ id: "x", name: "X", color: "rojo", order: 0 }).color)
      .toBe(FALLBACK_KIND_COLOR);
  });

  it("coerceKindId no inventa un default: solo recorta al largo del $id", () => {
    // Pisar un id desconocido con un default perderia la intencion original si
    // ese tipo vuelve a crearse.
    expect(coerceKindId("k1")).toBe("k1");
    expect(coerceKindId("desconocido")).toBe("desconocido");
    expect(coerceKindId(undefined)).toBe("");
    expect(coerceKindId("x".repeat(80))).toHaveLength(36);
  });

  it("el nombre de un tipo se recorta en el borde", () => {
    expect(cleanKindName("  Yoga  ")).toBe("Yoga");
    expect(cleanKindName("y".repeat(200))).toHaveLength(MAX_KIND_NAME);
    expect(cleanKindName(null)).toBe("");
  });

  it("la semilla trae colores distintos entre si", () => {
    const colores = SEED_EVENT_KINDS.map((k) => k.color);
    expect(new Set(colores).size).toBe(SEED_EVENT_KINDS.length);
    expect(colores.every(isHexColor)).toBe(true);
  });
});
