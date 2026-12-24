/**
 * El Analizador puntúa con el MISMO criterio que la lista de tareas.
 *
 * Cada caso de acá es una incongruencia que existió: el score castigaba
 * terminar antes un tope, un objetivo a medias restaba dos veces, ponerle
 * tiempo a una tarea bajaba el día, el día de la semana salía corrido y cada
 * día del historial pisaba al anterior.
 */
// Hora de Argentina ANTES de crear cualquier Date: con UTC el bug del día de
// la semana no se ve (la medianoche UTC cae en el mismo día).
process.env.TZ = "America/Argentina/Buenos_Aires";

import { describe, it, expect } from "vitest";
import { parseFecha, toDayKey, dayNumber } from "../../features/analytics/utils/dayKey";
import {
  computeDailyScore, computeAggregateScore, dayCompletionRate, routineOf, detailToTask,
} from "../../features/analytics/utils/computeScore";
import { computeStreak } from "../../features/analytics/utils/computeStreak";
import { computeTrend } from "../../features/analytics/utils/computeTrend";
import { computeWeekdayStats } from "../../features/analytics/utils/computeWeekdayStats";
import { computeCategoryStats } from "../../features/analytics/utils/computeCategoryStats";
import { computeTimeStats } from "../../features/analytics/utils/computeTimeStats";
import { computeRoutineStats, routineName } from "../../features/analytics/utils/computeRoutineStats";
import { generateRecommendations } from "../../features/analytics/utils/generateRecommendations";
import { parseStatsFile } from "../../features/analytics/lib/parseStatsFile";
import { DayStats, DayStatsSchema, HistorialEntry } from "../../features/analytics/types";
import { buildHistoryExport } from "../../features/analytics/utils/historyExport";
import { timeComplianceOf, doneFractionOf } from "../../features/tasks/utils/taskTimeGoal";
import { derivedDocId } from "../derivedDocId";

// ─── fixtures ────────────────────────────────────────────────────────────────

type T = { done?: boolean; est?: number; act?: number; mode?: "limit" | "target"; cat?: string };

const day = (fecha: string, tareas: T[]): DayStats =>
  DayStatsSchema.parse({
    fecha,
    resumen: { totalTareas: tareas.length, tareasCompletadas: 0, tareasPendientes: 0, tasaFinalizacion: 0 },
    porCategoria: {},
    porPrioridad: {},
    tareasDetalladas: tareas.map((t, i) => ({
      texto: `t${i}`, completada: t.done ?? true, categoria: t.cat ?? "",
      tiempoEstimado: t.est ?? 0, tiempoReal: t.act ?? 0,
      ...(t.mode ? { modoTiempo: t.mode } : {}),
    })),
  });

const done = (n: number): T[] => Array.from({ length: n }, () => ({ done: true }));

// ─── fechas ──────────────────────────────────────────────────────────────────

describe("fechas del Analizador", () => {
  it("el día de la semana NO sale corrido (2/10/2026 es viernes)", () => {
    expect(parseFecha("2026-10-02").getDay()).toBe(5);
    expect(parseFecha("02/10/2026").getDay()).toBe(5);
    const { mejorDia } = computeWeekdayStats([{ fecha: "2026-10-02", score: 70 }]);
    expect(mejorDia).toBe("viernes");
  });

  it("los dos formatos de fecha son el mismo día", () => {
    expect(toDayKey("01/10/2026")).toBe("2026-10-01");
    expect(toDayKey("2026-10-01")).toBe("2026-10-01");
    expect(toDayKey("cualquier cosa")).toBeNull();
  });

  it("la distancia entre días es exacta", () => {
    expect(dayNumber("2026-10-01") - dayNumber("2026-09-30")).toBe(1);
    expect(dayNumber("2026-03-01") - dayNumber("2026-02-28")).toBe(1);
  });
});

// ─── score diario ────────────────────────────────────────────────────────────

describe("score diario — tiempo y rutina, mitad y mitad", () => {
  it("ponerle tiempo a una tarea NO baja el día", () => {
    // Antes: sin tiempo daba 100, con un tope de 30 hecho en 10 daba 60.
    const sinTiempo = day("2026-10-01", done(10));
    const conTope = day("2026-10-01", [...done(9), { done: true, est: 30, act: 10 }]);
    expect(computeDailyScore(sinTiempo)).toBe(100);
    expect(computeDailyScore(conTope)).toBe(100);
  });

  it("un tope terminado antes vale entero, sin premio extra", () => {
    // Tope de 1 hora hecho en 25: cuenta los 60 minutos, ni más ni menos.
    expect(computeDailyScore(day("2026-10-01", [{ est: 60, act: 25 }]))).toBe(100);
  });

  it("pasarse del tope resta, en proporción", () => {
    expect(computeDailyScore(day("2026-10-01", [{ est: 30, act: 60 }]))).toBe(50);
  });

  it("un tope sin tildar no cuenta", () => {
    expect(computeDailyScore(day("2026-10-01", [{ done: false, est: 60, act: 25 }]))).toBe(0);
  });

  it("un objetivo cuenta los minutos REALES, no los cuartos", () => {
    // 1 hora de 5: es el 20%. Con los cuartos contaba 25%, minutos regalados.
    expect(computeDailyScore(day("2026-10-01", [{ est: 300, act: 60, mode: "target" }]))).toBe(20);
  });

  it("un objetivo sin tildar NO pierde lo que hiciste", () => {
    expect(computeDailyScore(day("2026-10-01", [{ done: false, est: 300, act: 60, mode: "target" }]))).toBe(20);
    expect(doneFractionOf({ completed: false, estimatedTime: 300, actualTime: 60, timeMode: "target" })).toBe(0.2);
  });

  it("pasarse de un objetivo no resta ni suma", () => {
    expect(computeDailyScore(day("2026-10-01", [{ est: 90, act: 160, mode: "target" }]))).toBe(100);
  });

  it("un archivo viejo sin modo se lee como tope", () => {
    const viejo = day("2026-10-01", [{ est: 90, act: 20 }]);
    expect(viejo.tareasDetalladas[0].modoTiempo).toBe("limit");
    expect(computeDailyScore(viejo)).toBe(100);
  });

  it("el 1/10: rutina casi completa y facultad en cero da 43", () => {
    // Tiempo 0 de 420 minutos, rutina 6 de 7. Con todas las tareas pesando
    // igual daba 67 (el desayuno tapaba la facultad); solo con tiempo daba 0
    // (el desayuno y el ejercicio no contaban).
    const unoDeOctubre = day("2026-10-01", [
      ...done(6),
      { done: false },
      { done: true, est: 300, act: 0, mode: "target" },
      { done: true, est: 120, act: 0, mode: "target" },
    ]);
    expect(computeDailyScore(unoDeOctubre)).toBe(43);
  });

  it("el 2/10: 90 de 540 minutos de facultad y rutina 5 de 6", () => {
    const dosDeOctubre = day("2026-10-02", [
      ...done(5),
      { done: false },
      { done: true, est: 120, act: 30, mode: "target" },
      { done: true, est: 300, act: 0, mode: "target" },
      { done: true, est: 120, act: 60, mode: "target" },
    ]);
    expect(computeDailyScore(dosDeOctubre)).toBe(50);
  });

  it("la rutina pesa lo mismo que el tiempo", () => {
    // Saltear el desayuno y el ejercicio cuesta, aunque no tengan minutos.
    const d = day("2026-10-01", [
      { done: false }, { done: false }, { done: false },
      { done: true, est: 60, act: 60, mode: "target" },
    ]);
    expect(computeDailyScore(d)).toBe(50);
    expect(routineOf(d.tareasDetalladas.map(detailToTask))).toEqual({ hechas: 0, total: 3 });
  });

  it("sin ninguna tarea con tiempo, el score es la rutina cumplida", () => {
    expect(computeDailyScore(day("2026-10-01", [...done(3), { done: false }]))).toBe(75);
  });

  it("la tasa de finalización sigue contando tareas, con cuartos", () => {
    const d = day("2026-10-01", [{ est: 90, act: 20, mode: "target" }, { done: true }]);
    expect(dayCompletionRate(d)).toBe(63); // (0.25 + 1) / 2
  });
});

// ─── rutina por tarea ────────────────────────────────────────────────────────

describe("rutina por tarea — lo que se acumula entre días", () => {
  const rd = (fecha: string, tareas: { texto: string; done: boolean; est?: number }[]): DayStats =>
    DayStatsSchema.parse({
      fecha,
      resumen: { totalTareas: tareas.length, tareasCompletadas: 0, tareasPendientes: 0, tasaFinalizacion: 0 },
      porCategoria: {}, porPrioridad: {},
      tareasDetalladas: tareas.map(t => ({ texto: t.texto, completada: t.done, tiempoEstimado: t.est ?? 0 })),
    });

  it("reconoce la misma tarea aunque cambie el horario del nombre", () => {
    expect(routineName("Almuerzo 1100 a 1300")).toBe("Almuerzo");
    expect(routineName("Desayuno 07:00 - 08:00")).toBe("Desayuno");
    expect(routineName("Ejercicio 10hs")).toBe("Ejercicio");
    // Un "a" que no está pegado a un horario es parte del nombre.
    expect(routineName("Ir a la facu 0800")).toBe("Ir a la facu");
  });

  it("también con rangos sin espacios", () => {
    expect(routineName("Almuerzo 11:00-13:00")).toBe("Almuerzo");
    expect(routineName("Almuerzo 1100-1300")).toBe("Almuerzo");
    expect(routineName("Ejercicio 10hs-11hs")).toBe("Ejercicio");
  });

  it("un número que no es horario es parte del nombre", () => {
    expect(routineName("Pastilla 1")).toBe("Pastilla 1");
    expect(routineName("Leer 2 capítulos")).toBe("Leer 2 capítulos");
    expect(routineName("Leer 100 páginas")).toBe("Leer 100 páginas");
  });

  const ej = (fecha: string, done: boolean, hora = "1000 1100") => rd(fecha, [{ texto: `Ejercicio ${hora}`, done }]);

  it("cuenta días cumplidos y faltas seguidas hasta ayer", () => {
    const stats = computeRoutineStats([
      ej("2026-10-01", true), ej("2026-10-02", false), ej("2026-10-03", false, "0900 1000"), ej("2026-10-04", false),
    ], "2026-10-05");
    expect(stats).toEqual([{ nombre: "Ejercicio", hechas: 1, dias: 4, faltasSeguidas: 3 }]);
  });

  it("un día sin cargar corta las faltas seguidas", () => {
    const [s0] = computeRoutineStats([ej("2026-10-01", false), ej("2026-10-03", false), ej("2026-10-04", false)], "2026-10-05");
    expect(s0.faltasSeguidas).toBe(2);
  });

  it("faltas viejas no son 'hace N días'", () => {
    const [s0] = computeRoutineStats([ej("2026-09-01", false), ej("2026-09-02", false), ej("2026-09-03", false)], "2026-10-03");
    expect(s0.faltasSeguidas).toBe(0);
  });

  it("hoy sin tildar todavía no es falta; hoy tildada sí corta", () => {
    const tres = [ej("2026-10-01", false), ej("2026-10-02", false)];
    const [abierto] = computeRoutineStats([...tres, ej("2026-10-03", false)], "2026-10-03");
    expect(abierto.faltasSeguidas).toBe(2);
    expect(abierto.dias).toBe(2);
    const [hecha] = computeRoutineStats([...tres, ej("2026-10-03", true)], "2026-10-03");
    expect(hecha.faltasSeguidas).toBe(0);
  });

  it("dos tareas iguales el mismo día: una sin tildar no se tapa con la otra", () => {
    const [s0] = computeRoutineStats([rd("2026-10-02", [
      { texto: "Almuerzo 1100 a 1300", done: true }, { texto: "Almuerzo 1300 a 1400", done: false },
    ])], "2026-10-03");
    expect(s0.hechas).toBe(0);
  });

  it("el nombre es el de la última aparición", () => {
    const [s0] = computeRoutineStats([
      rd("2026-10-01", [{ texto: "ejercicio 1000", done: true }]),
      rd("2026-10-02", [{ texto: "Ejercicio 1000", done: true }]),
    ], "2026-10-03");
    expect(s0.nombre).toBe("Ejercicio");
  });

  it("las tareas con tiempo no son rutina", () => {
    const stats = computeRoutineStats([rd("2026-10-01", [{ texto: "Universidad 1300 1800", done: false, est: 300 }])], "2026-10-02");
    expect(stats).toEqual([]);
  });

  const base = {
    exitoTareas: 90, promedioScore: 80, consistencia: null, rachaActual: 0, rachaMaxima: 0,
    tendencia: "estable" as const, categorias: [], categoriaMejorTasa: "N/A", categoriaPeorTasa: "N/A",
    totalDias: 7, diasProductivos: 7, diasNoProductivos: 0,
    tiempo: computeTimeStats([]),
  };

  it("tres faltas seguidas disparan el aviso, dos no", () => {
    const con = generateRecommendations({ ...base, rutinaPorTarea: [{ nombre: "Ejercicio", hechas: 1, dias: 4, faltasSeguidas: 3 }] });
    const sin = generateRecommendations({ ...base, rutinaPorTarea: [{ nombre: "Ejercicio", hechas: 2, dias: 4, faltasSeguidas: 2 }] });
    expect(con.join(" ")).toContain('Hace 3 días seguidos que no tildás "Ejercicio"');
    expect(sin.join(" ")).not.toContain("Ejercicio");
  });

  it("varias tareas salteadas son UN solo aviso", () => {
    const recs = generateRecommendations({ ...base, rutinaPorTarea: [
      { nombre: "Ejercicio", hechas: 0, dias: 4, faltasSeguidas: 4 },
      { nombre: "Lectura", hechas: 0, dias: 3, faltasSeguidas: 3 },
    ] });
    const avisos = recs.filter(r => r.includes("rutina"));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('"Ejercicio" (4 días), "Lectura" (3 días)');
  });

  it("el plural del día de la semana: los viernes, los domingos (no 'viernes')", () => {
    const recs = generateRecommendations({
      ...base, mejorDiaSemana: "viernes", peorDiaSemana: "domingo",
      weekdayStats: [{ dia: "viernes", avgScore: 63, dias: 2 }, { dia: "domingo", avgScore: 37, dias: 2 }],
    }).join(" ");
    expect(recs).toContain("Tus viernes rinden 63 en promedio vs 37 los domingos.");
    expect(recs).toContain("Aprovechá los viernes");
    expect(recs).not.toContain("viernes" + "s");
  });
});

// ─── cumplimiento ────────────────────────────────────────────────────────────

describe("cumplimiento del tiempo — promedio por tarea", () => {
  it("dos desvíos opuestos NO se anulan", () => {
    // Un tope que se pasó al doble y un objetivo a la mitad. Con totales de
    // minutos daban 90/90 = perfecto.
    const tareas = [
      { completed: true, estimatedTime: 30, actualTime: 60, timeMode: "limit" as const },
      { completed: true, estimatedTime: 60, actualTime: 30, timeMode: "target" as const },
    ];
    expect(timeComplianceOf(tareas)).toBe(50);
  });

  it("sin tareas con tiempo no hay número", () => {
    expect(timeComplianceOf([{ completed: true }])).toBeNull();
  });

  it("un tope sin terminar no se juzga", () => {
    expect(timeComplianceOf([{ completed: false, estimatedTime: 30, actualTime: 50 }])).toBeNull();
    expect(doneFractionOf({ completed: false, estimatedTime: 30, actualTime: 10 })).toBe(0);
  });

  it("los minutos comparan el mismo conjunto de tareas", () => {
    const t = computeTimeStats([day("2026-10-01", [
      { done: true, est: 60, act: 30 }, { done: false, est: 60, act: 20, mode: "target" },
    ])]);
    expect(t.minutosFijados).toBe(120);
    expect(t.minutosHechos).toBe(50);
  });
});

// ─── score del período ───────────────────────────────────────────────────────

describe("score del período", () => {
  it("con 1 o 2 días es la media cruda (coincide con el gráfico)", () => {
    expect(computeAggregateScore([23], null, "estable")).toBe(23);
    expect(computeAggregateScore([40, 60], 80, "estable")).toBe(50);
  });

  it("los ajustes entran de a poco, no de golpe al tercer día", () => {
    const tres = computeAggregateScore([50, 50, 50], 100, "mejorando");
    const siete = computeAggregateScore(Array(7).fill(50), 100, "mejorando");
    expect(tres - 50).toBeLessThanOrEqual(2);
    expect(siete - 50).toBe(7); // 4 de tendencia + 5 × 0.5 de consistencia
  });

  it("ser parejamente malo no da el bonus de consistencia", () => {
    expect(computeAggregateScore(Array(10).fill(10), 100, "estable")).toBeLessThanOrEqual(11);
  });
});

// ─── racha y tendencia ───────────────────────────────────────────────────────

describe("racha — días del calendario, no cargas", () => {
  const s = (fecha: string, score: number) => ({ fecha, score });

  it("un día sin cargar corta la racha", () => {
    const r = computeStreak([s("2026-10-01", 80), s("2026-10-02", 80), s("2026-10-05", 80)], "2026-10-05");
    expect(r.rachaMaxima).toBe(2);
    expect(r.rachaActual).toBe(1);
  });

  it("si la última carga es de hace días, hoy no hay racha", () => {
    const r = computeStreak([s("2026-09-20", 80), s("2026-09-21", 80)], "2026-10-03");
    expect(r.rachaActual).toBe(0);
    expect(r.rachaMaxima).toBe(2);
  });

  it("la de ayer sigue viva: hoy todavía no terminó", () => {
    const r = computeStreak([s("2026-10-01", 80), s("2026-10-02", 80)], "2026-10-03");
    expect(r.rachaActual).toBe(2);
  });
});

describe("tendencia — por fecha, no por número de carga", () => {
  it("un salto después de dos meses no es una mejora diaria", () => {
    // Por número de carga la pendiente da +6 por "día" (mejorando). Por fecha
    // son 20 puntos en 60 días: estable.
    const scores = [
      { fecha: "2026-08-01", score: 50 }, { fecha: "2026-08-02", score: 52 },
      { fecha: "2026-08-03", score: 54 }, { fecha: "2026-09-30", score: 70 },
    ];
    expect(computeTrend(scores)).toBe("estable");
  });
});

// ─── categorías y recomendaciones ────────────────────────────────────────────

describe("categorías ponderadas", () => {
  it("una meta a medias cuenta su fracción también acá", () => {
    const { categorias } = computeCategoryStats([day("2026-10-01", [
      { est: 90, act: 20, mode: "target", cat: "Estudio" },
    ])]);
    expect(categorias[0].tareasCompletadas).toBe(0.25);
    expect(categorias[0].tasaCompletion).toBe(25);
  });
});

describe("recomendaciones de tiempo — el consejo va para el lado correcto", () => {
  const base = {
    exitoTareas: 90, promedioScore: 80, consistencia: null, rachaActual: 0, rachaMaxima: 0,
    tendencia: "estable" as const, categorias: [], categoriaMejorTasa: "N/A", categoriaPeorTasa: "N/A",
    totalDias: 7, diasProductivos: 7, diasNoProductivos: 0,
  };

  it("pasarse de los topes NO recomienda achicar las estimaciones", () => {
    const tiempo = computeTimeStats([day("2026-10-01", Array(5).fill({ est: 30, act: 60 }))]);
    const recs = generateRecommendations({ ...base, tiempo }).join(" ");
    expect(recs).toContain("Te pasaste del tope en 5 de 5");
    expect(recs).not.toMatch(/achic/i);
  });

  it("terminar los topes antes no dispara ningún aviso de tiempo", () => {
    const tiempo = computeTimeStats([day("2026-10-01", Array(5).fill({ est: 90, act: 20 }))]);
    const recs = generateRecommendations({ ...base, tiempo }).join(" ");
    expect(recs).not.toMatch(/tope|objetivo/i);
  });
});

// ─── el archivo subido a mano == el botón ────────────────────────────────────

describe("subir el archivo no pierde el modo de tiempo", () => {
  it("modoTiempo sobrevive al schema", () => {
    const json = JSON.stringify({
      fecha: "2026-10-01",
      resumen: { totalTareas: 1, tareasCompletadas: 1, tareasPendientes: 0, tasaFinalizacion: 100 },
      porCategoria: {}, porPrioridad: {},
      tareasDetalladas: [{ texto: "Estudiar", completada: true, tiempoEstimado: 90, tiempoReal: 20, modoTiempo: "target" }],
    });
    const r = parseStatsFile(json, "dia.json");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.tareasDetalladas[0].modoTiempo).toBe("target");
      expect(computeDailyScore(r.data)).toBe(22); // 20 de 90, minutos reales
    }
  });
});

// ─── $id de documentos con clave compuesta ───────────────────────────────────

describe("derivedDocId — un día no puede pisar a otro", () => {
  const USER = "cabe3ceb-52e6-4b86-8146-10c97afa3866"; // 36 chars, como todos

  it("dos fechas del mismo usuario dan dos $id distintos", () => {
    // El bug: `${user}_${fecha}` cortado a 36 dejaba solo el user, y TODOS
    // los días caían en el mismo documento.
    expect(derivedDocId(USER, "2026-10-01")).not.toBe(derivedDocId(USER, "2026-10-02"));
    expect(derivedDocId(USER, 3)).not.toBe(derivedDocId(USER, 4));
  });

  it("entra en el límite de Appwrite y usa caracteres válidos", () => {
    const id = derivedDocId(USER, "2026-10-01");
    expect(id.length).toBeLessThanOrEqual(36);
    expect(id).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/);
  });

  it("es determinístico", () => {
    expect(derivedDocId(USER, "2026-10-01")).toBe(derivedDocId(USER, "2026-10-01"));
  });
});

// ─── historial unificado (para pasarle a una IA) ─────────────────────────────

describe("buildHistoryExport — todo el historial en un archivo", () => {
  const entry = (fechaArchivo: string, tareas: T[]): HistorialEntry => ({
    id: fechaArchivo, fechaSubida: "2026-10-17T12:00:00.000Z", fechaArchivo,
    data: day(fechaArchivo, tareas),
  });
  const historial = [
    entry("2026-10-03", [{ done: true, est: 90, act: 20, mode: "target" }]),
    entry("01/10/2026", done(2)),
    entry("2026-10-02", [{ done: false }]),
  ];
  const out = buildHistoryExport(historial, new Date("2026-10-17T15:00:00.000Z"));

  it("ordena del más viejo al más nuevo, con la fecha en un solo formato", () => {
    // El 01/10 viene en dd/MM: ordenado como texto quedaría último.
    expect(out.dias.map(d => d.fecha)).toEqual(["2026-10-01", "2026-10-02", "2026-10-03"]);
    expect(out.periodo).toEqual({ desde: "2026-10-01", hasta: "2026-10-03", diasCargados: 3 });
  });

  it("el día de la semana es el local, no el corrido por UTC", () => {
    expect(out.dias.map(d => d.diaSemana)).toEqual(["jueves", "viernes", "sábado"]);
  });

  it("el score de cada día es el mismo que el del gráfico", () => {
    expect(out.dias.map(d => d.score)).toEqual(historial
      .map(e => ({ n: dayNumber(e.fechaArchivo), s: computeDailyScore(e.data) }))
      .sort((a, b) => a.n - b.n).map(x => x.s));
    expect(out.dias[2].score).toBe(22); // 20 de 90 de objetivo, no 100
  });

  it("copia las tareas tal cual, con su modo de tiempo", () => {
    expect(out.dias[2].tareasDetalladas[0]).toMatchObject({ tiempoEstimado: 90, tiempoReal: 20, modoTiempo: "target" });
    expect(out.comoLeerlo.modoTiempo).toContain("\"target\"");
  });

  it("sin días no rompe", () => {
    const vacio = buildHistoryExport([], new Date());
    expect(vacio.dias).toEqual([]);
    expect(vacio.periodo).toEqual({ desde: null, hasta: null, diasCargados: 0 });
  });
});
