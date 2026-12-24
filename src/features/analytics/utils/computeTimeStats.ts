import { DayStats } from "../types";
import { hasTime, timeAdherenceOf, timeComplianceOf, timeModeOf } from "../../tasks/utils/taskTimeGoal";
import { periodTasks } from "./computeScore";

export interface TimeStats {
  /** Promedio por tarea de cuánto se respetó el tiempo, 0-100. null si no hay
   *  ninguna tarea con tiempo para juzgar. */
  cumplimiento: number | null;
  /** Minutos fijados y hechos, sobre el MISMO conjunto de tareas (las que
   *  tienen tiempo). Antes lo fijado sumaba todas y lo hecho solo las
   *  completadas, y el "120/300 min" no comparaba lo mismo. */
  minutosFijados: number;
  minutosHechos: number;
  tareasConTiempo: number;
  /** Topes terminados y cuántos se excedieron. */
  topes: { total: number; excedidos: number };
  /** Objetivos y su cumplimiento promedio, 0-100. */
  objetivos: { total: number; promedio: number | null };
}

/** Todo lo de tiempo del período, con el mismo criterio que la lista. Separa
 *  topes de objetivos porque significan cosas opuestas: un número que los
 *  mezcla no puede decir si te sobra o te falta tiempo. */
export const computeTimeStats = (days: DayStats[]): TimeStats => {
  const conTiempo = periodTasks(days).filter(hasTime);

  const topes = conTiempo.filter((t) => timeModeOf(t) === "limit" && t.completed);
  const objetivos = conTiempo.filter((t) => timeModeOf(t) === "target");
  const promedioObj = objetivos.length
    ? Math.round((objetivos.reduce((a, t) => a + (timeAdherenceOf(t) ?? 0), 0) / objetivos.length) * 100)
    : null;

  return {
    cumplimiento: timeComplianceOf(conTiempo),
    minutosFijados: conTiempo.reduce((a, t) => a + (t.estimatedTime || 0), 0),
    minutosHechos: conTiempo.reduce((a, t) => a + (t.actualTime || 0), 0),
    tareasConTiempo: conTiempo.length,
    topes: { total: topes.length, excedidos: topes.filter((t) => (t.actualTime || 0) > (t.estimatedTime || 0)).length },
    objetivos: { total: objetivos.length, promedio: promedioObj },
  };
};
