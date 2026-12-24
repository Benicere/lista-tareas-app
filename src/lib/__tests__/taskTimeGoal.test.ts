/**
 * Tope vs. objetivo: el mismo "20 de 90" es un exito o un fracaso segun que
 * significa el numero. Lo que se testea es esa lectura y el redondeo a
 * cuartos, no el DOM — por eso la regla vive en un modulo puro.
 */
import { describe, it, expect } from "vitest";
import {
  timeModeOf, timeScoreOf, toQuarters, completionWeightOf,
  TIME_SCORE_COLOR, TIME_SCORE_LABEL,
} from "../../features/tasks/utils/taskTimeGoal";
import { Task } from "../../features/tasks/types";

const task = (over: Partial<Task> = {}): Task => ({
  id: "t1", text: "x", completed: false, failed: false, category: "",
  priority: "media", dueDate: null, notes: "", createdAt: "2026-09-21T00:00:00Z",
  subtasks: [], listType: "hoy", ...over,
});

describe("el modo degrada hacia tope", () => {
  it("una tarea sin el campo se lee como tope — es lo que significo siempre", () => {
    expect(timeModeOf(task())).toBe("limit");
    expect(timeModeOf(task({ timeMode: undefined }))).toBe("limit");
  });

  it("solo 'target' exacto cambia el sentido", () => {
    expect(timeModeOf(task({ timeMode: "target" }))).toBe("target");
    expect(timeModeOf(task({ timeMode: "cualquier-cosa" as never }))).toBe("limit");
  });
});

describe("cuartos", () => {
  it("redondea al cuarto mas cercano", () => {
    expect(toQuarters(0)).toBe(0);
    expect(toQuarters(0.1)).toBe(0);
    expect(toQuarters(20 / 90)).toBe(0.25);   // el caso que motivo todo esto
    expect(toQuarters(0.4)).toBe(0.5);
    expect(toQuarters(0.7)).toBe(0.75);
    expect(toQuarters(1)).toBe(1);
  });

  it("solo llegar de verdad da 1: 89 de 90 no redondea a cumplida", () => {
    expect(toQuarters(89 / 90)).toBe(0.75);
    expect(toQuarters(0.99)).toBe(0.75);
    expect(toQuarters(1)).toBe(1);
  });

  it("pasarse del objetivo no suma mas de una tarea", () => {
    expect(toQuarters(2)).toBe(1);
    expect(toQuarters(10)).toBe(1);
  });

  it("no explota con basura", () => {
    expect(toQuarters(NaN)).toBe(0);
    expect(toQuarters(-1)).toBe(0);
    expect(toQuarters(Infinity)).toBe(0);
  });
});

describe("puntaje solo en modo objetivo", () => {
  it("en modo tope no hay nada que puntuar: terminar antes es ganar", () => {
    expect(timeScoreOf(task({ estimatedTime: 90, actualTime: 20 }))).toBeNull();
  });

  it("sin objetivo cargado tampoco", () => {
    expect(timeScoreOf(task({ timeMode: "target", estimatedTime: 0, actualTime: 20 }))).toBeNull();
  });

  it("20 de 90 de estudio queda corta, no cumplida", () => {
    const s = timeScoreOf(task({ timeMode: "target", estimatedTime: 90, actualTime: 20 }))!;
    expect(s.quarters).toBe(0.25);
    expect(s.level).toBe("some");
  });

  it("los 4 tramos", () => {
    const at = (actual: number) =>
      timeScoreOf(task({ timeMode: "target", estimatedTime: 100, actualTime: actual }))!.level;
    expect(at(0)).toBe("none");
    expect(at(10)).toBe("none");
    expect(at(30)).toBe("some");
    expect(at(60)).toBe("some");
    expect(at(80)).toBe("most");
    expect(at(99)).toBe("most");
    expect(at(100)).toBe("full");
    expect(at(150)).toBe("full");
  });

  it("cumplir el objetivo justo es 'full', un minuto menos no", () => {
    expect(timeScoreOf(task({ timeMode: "target", estimatedTime: 90, actualTime: 90 }))!.level).toBe("full");
    expect(timeScoreOf(task({ timeMode: "target", estimatedTime: 90, actualTime: 89 }))!.level).toBe("most");
  });
});

describe("peso en las estadisticas", () => {
  it("una tarea sin completar no cuenta", () => {
    expect(completionWeightOf(task({ timeMode: "target", estimatedTime: 90, actualTime: 90 }))).toBe(0);
  });

  it("una tarea comun completada cuenta entera", () => {
    expect(completionWeightOf(task({ completed: true }))).toBe(1);
    expect(completionWeightOf(task({ completed: true, estimatedTime: 90, actualTime: 20 }))).toBe(1);
  });

  it("una meta cumplida a medias cuenta su fraccion", () => {
    expect(completionWeightOf(task({
      completed: true, timeMode: "target", estimatedTime: 90, actualTime: 20,
    }))).toBe(0.25);
  });

  it("una meta tildada sin haber hecho nada cuenta cero", () => {
    expect(completionWeightOf(task({
      completed: true, timeMode: "target", estimatedTime: 90, actualTime: 0,
    }))).toBe(0);
  });
});

describe("los 4 colores", () => {
  it("cada tramo tiene color y etiqueta, y no se repiten", () => {
    const colors = Object.values(TIME_SCORE_COLOR);
    expect(colors).toHaveLength(4);
    expect(new Set(colors).size).toBe(4);
    expect(new Set(Object.values(TIME_SCORE_LABEL)).size).toBe(4);
    // Tokens, no hex sueltos: los colores del proyecto viven en globals.css.
    colors.forEach(c => expect(c).toMatch(/^var\(--/));
  });
});
