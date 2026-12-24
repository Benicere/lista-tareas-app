import { Task, TimeMode } from "../types";

/**
 * El tiempo estimado significa dos cosas opuestas segun la tarea, y ninguna
 * formula sobre `actualTime` puede distinguirlas sin este dato:
 *
 *   "limit"  — "no quiero que me lleve mas de 90". Menos es MEJOR.
 *   "target" — "voy a estudiar 90". Menos es INCUMPLIR.
 *
 * Hacer 20 de 90 pintaba verde: el semaforo felicitaba por no haber estudiado.
 */

/** Degrada hacia "limit": es lo que significo el estimado hasta hoy, asi que
 *  ninguna tarea vieja cambia de sentido al leerse. Mismo criterio que
 *  `active`/`repeat` en los eventos (ver CLAUDE.md 10quater). */
export const timeModeOf = (t: Pick<Task, "timeMode">): TimeMode =>
  t.timeMode === "target" ? "target" : "limit";

/**
 * La unidad de tiempo de la app: el estimado minimo y el paso de todos los
 * campos de minutos. Vive en un solo lugar para que los inputs no se
 * desincronicen entre si (hay un test de salud que lo fija).
 */
export const TIME_UNIT_MINUTES = 5;

/** Lo minimo de una tarea que hace falta para puntuarla. El Analizador la
 *  arma desde el JSON del dia, asi que no puede exigir una Task entera. */
export type ScorableTask = Pick<Task, "completed" | "estimatedTime" | "actualTime" | "timeMode">;

/** ¿Tiene tiempo planeado? Es la regla que separa las tareas con tiempo de
 *  la rutina, en un solo lugar: la usan la lista, las Estadísticas y el
 *  Analizador. */
export const hasTime = (t: Pick<Task, "estimatedTime">): boolean => (t.estimatedTime || 0) > 0;

/** Los 4 tramos. El corte va por ARRIBA (>= 0.75 es "casi"), asi que 90/90
 *  entra en "full" y 89/90 en "most". */
export type TimeScoreLevel = "none" | "some" | "most" | "full";

export interface TimeScore {
  /** Fraccion cruda hecho/objetivo, sin redondear. 0 si no hay objetivo. */
  ratio: number;
  /** La misma fraccion en pasos de 0.25 — lo que cuenta en las estadisticas. */
  quarters: number;
  level: TimeScoreLevel;
}

/**
 * Redondea al cuarto MAS CERCANO y recorta a [0, 1]: pasarse del objetivo no
 * suma mas de una tarea (60 de 30 no son 2 tareas de estudio, es una).
 *
 * El 1 entero se reserva para haber llegado de verdad: sin el tope de 0.75,
 * 89 de 90 redondeaba a 1.0 y la tarea se declaraba cumplida sin estarlo.
 * Al reves no hace falta: 1 de 90 ya da 0 solo.
 */
export const toQuarters = (ratio: number): number => {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  if (ratio >= 1) return 1;
  return Math.min(0.75, Math.round(ratio * 4) / 4);
};

const levelOf = (quarters: number): TimeScoreLevel =>
  quarters >= 1 ? "full" : quarters >= 0.75 ? "most" : quarters >= 0.25 ? "some" : "none";

/**
 * Cuanto de lo que te propusiste hiciste realmente. SOLO tiene sentido en
 * modo "target": en modo "limit" terminar antes es ganar, no quedarse corto,
 * asi que ahi no hay nada que puntuar y devuelve null.
 */
export const timeScoreOf = (t: ScorableTask): TimeScore | null => {
  if (timeModeOf(t) !== "target") return null;
  const goal = t.estimatedTime || 0;
  if (goal <= 0) return null;
  const ratio = (t.actualTime || 0) / goal;
  const quarters = toQuarters(ratio);
  return { ratio, quarters, level: levelOf(quarters) };
};

/**
 * Cuanto cuenta la tarea en las estadisticas. Una meta cumplida a medias vale
 * su fraccion (20 de 90 = 0.25), no una tarea entera.
 *
 * El peso vive ACA y no en un campo de la tarea a proposito: la fraccion ya
 * esta guardada en `actualTime`/`estimatedTime`. Persistirla seria el mismo
 * dato en dos lugares, que es de donde salen los bugs de este proyecto.
 */
export const completionWeightOf = (t: ScorableTask): number => {
  if (!t.completed) return 0;
  const score = timeScoreOf(t);
  return score ? score.quarters : 1;
};

/**
 * Cuanto respetaste el tiempo que fijaste, de 0 a 1. null si no aplica.
 *
 *   objetivo: lo hecho sobre lo propuesto, topeado en 1. Cuenta aunque la
 *             tarea no este tildada: lo que estudiaste, lo estudiaste.
 *   tope:     1 si no te pasaste, y si te pasaste, tope / real (60 de 30 da
 *             0.5). Es el mismo criterio que el semaforo, que pinta rojo al
 *             pasarse. Terminar antes NO resta: era el error del Analizador
 *             viejo, que castigaba desviarse para cualquier lado. Un tope sin
 *             terminar no se juzga: todavia no sabemos si lo vas a respetar.
 */
export const timeAdherenceOf = (t: ScorableTask): number | null => {
  const goal = t.estimatedTime || 0;
  if (goal <= 0) return null;
  const actual = t.actualTime || 0;
  if (timeModeOf(t) === "target") return Math.min(1, actual / goal);
  if (!t.completed) return null;
  return actual <= goal ? 1 : goal / actual;
};

/**
 * Que parte de la tarea esta hecha, de 0 a 1, para el score del Analizador.
 *
 *   objetivo:   los minutos REALES sobre los propuestos, topeado en 1, tildada
 *               o no. 60 de 300 es 0.2, no el 0.25 de los cuartos: los cuartos
 *               son para contar tareas y pintar colores, y el score mide
 *               minutos. Y sin tildar la hora no se pierde: lo que estudiaste,
 *               lo estudiaste; el tilde en un objetivo solo dice "termine".
 *   tope:       tildada vale 1 si no te pasaste (terminar antes no resta ni
 *               suma) y tope/real si te pasaste. Sin tildar vale 0: un tope
 *               dice "hacelo en menos de X", y sin hacerlo no hay nada.
 *   sin tiempo: tildada 1, sin tildar 0. Solo se usa para la rutina.
 */
export const doneFractionOf = (t: ScorableTask): number =>
  timeAdherenceOf(t) ?? (t.completed ? 1 : 0);

/**
 * Cumplimiento del tiempo de un conjunto de tareas, 0-100, o null si ninguna
 * tiene tiempo para juzgar. Es el PROMEDIO por tarea, no el total de minutos:
 * con totales, un tope que termino antes y un objetivo que se paso se anulaban
 * y el dia salia "perfecto" con las dos tareas desviadas.
 *
 * Es el unico "Cumplimiento": Estadisticas y el Analizador usan este.
 */
export const timeComplianceOf = (tasks: ScorableTask[]): number | null => {
  const values = tasks.map(timeAdherenceOf).filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100);
};

/** Token de color por tramo. Solo se pinta cuando la tarea esta completada:
 *  antes de tildarla el numero todavia esta subiendo y el rojo mentiria. */
export const TIME_SCORE_COLOR: Record<TimeScoreLevel, string> = {
  none: "var(--priority-alta)",     // rojo    — no lo hiciste
  some: "var(--priority-media)",    // amarillo — arrancaste
  most: "var(--state-almost)",      // verde claro — casi
  full: "var(--state-done)",        // verde   — cumplida
};

export const TIME_SCORE_LABEL: Record<TimeScoreLevel, string> = {
  none: "No llegaste",
  some: "Quedo corta",
  most: "Casi completa",
  full: "Cumplida",
};
