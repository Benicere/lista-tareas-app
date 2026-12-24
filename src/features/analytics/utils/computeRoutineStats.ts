import { DayStats, RoutineTaskStats } from "../types";
import { dayNumber, trailingCalendarRun } from "./dayKey";
import { detailToTask } from "./computeScore";
import { hasTime } from "../../tasks/utils/taskTimeGoal";

/** A partir de cuántas faltas seguidas una tarea de rutina dispara un aviso.
 *  Una falta suelta pasa; tres seguidas ya es un patrón. */
export const ROUTINE_MISS_ALERT = 3;

const CONECTORES = new Set(["a", "-", "–", "—"]);
const valida = (h: number, m: number) => h <= 23 && m <= 59;

/**
 * ¿Parece un horario? Solo lo que se escribe como hora: "0700", "07:00",
 * "7.30", "10hs". Un número suelto NO: "Pastilla 1" y "Pastilla 2" son tareas
 * distintas, y "Leer 2 capítulos" no tiene horario.
 */
const esHorario = (w: string): boolean => {
  let m = /^(\d{2})(\d{2})(hs|h)?$/i.exec(w);
  if (m) return valida(+m[1], +m[2]);
  m = /^(\d{1,2})[:.](\d{2})(hs|h)?$/i.exec(w);
  if (m) return valida(+m[1], +m[2]);
  m = /^(\d{1,2})(hs|h)$/i.exec(w);
  return !!m && +m[1] <= 23;
};

/**
 * El nombre de una tarea sin los horarios. "Almuerzo 1100 a 1300" y
 * "Almuerzo 12:00-14:00" son la misma tarea de rutina en días distintos.
 * Un conector ("a", "-") solo se saca si está pegado a un horario: "Ir a la
 * facu" no se toca.
 */
export const routineName = (texto: string): string => {
  // Un rango sin espacios ("11:00-13:00", "10hs-11hs") se separa primero, así
  // cada hora se reconoce sola.
  const separado = String(texto || "").replace(/(\d(?:hs|h)?)\s*[-–—]\s*(?=\d)/gi, "$1 - ");
  const w = separado.trim().split(/\s+/).filter(Boolean);
  const hora = w.map(esHorario);
  return w
    .filter((x, i) => !hora[i] && !(CONECTORES.has(x.toLowerCase()) && (hora[i - 1] || hora[i + 1])))
    .join(" ");
};

/**
 * Cada tarea de rutina (sin tiempo) a lo largo del período: en cuántos días
 * se tildó y cuántos días seguidos se salteó hasta ayer. Es lo que un score
 * diario no puede mostrar: un día sin ejercicio pasa, varios seguidos
 * deterioran.
 *
 * Las faltas seguidas usan la misma regla que la racha (`trailingCalendarRun`):
 * días del calendario, un día sin cargar corta la cuenta, y tiene que llegar
 * hasta ayer. Además, HOY sin tildar no es falta todavía: el día sigue
 * abierto. Si ya está tildada hoy, sí cuenta. `todayKey` entra como dato.
 *
 * Si una tarea aparece dos veces el mismo día, el día cuenta como hecho solo
 * si están todas tildadas: una sin tildar no se tapa con la otra.
 */
export const computeRoutineStats = (days: DayStats[], todayKey: string): RoutineTaskStats[] => {
  const hoy = dayNumber(todayKey);
  const porTarea = new Map<string, { nombre: string; ultimo: number; dias: Map<number, boolean> }>();

  for (const day of days) {
    const n = dayNumber(day.fecha);
    if (isNaN(n)) continue;
    for (const t of day.tareasDetalladas || []) {
      if (hasTime(detailToTask(t))) continue; // con tiempo: no es rutina
      const nombre = routineName(t.texto);
      if (!nombre) continue;
      const key = nombre.toLowerCase();
      const entry = porTarea.get(key) ?? { nombre, ultimo: n, dias: new Map<number, boolean>() };
      if (n >= entry.ultimo) { entry.nombre = nombre; entry.ultimo = n; }
      entry.dias.set(n, (entry.dias.get(n) ?? true) && !!t.completada);
      porTarea.set(key, entry);
    }
  }

  return [...porTarea.values()]
    .map(({ nombre, dias }) => {
      const puntos = [...dias.entries()]
        .filter(([n, hecha]) => !(n === hoy && !hecha)) // hoy sin tildar: todavía no
        .map(([n, hecha]) => ({ n, hecha, ok: !hecha }));
      return {
        nombre,
        hechas: puntos.filter((p) => p.hecha).length,
        dias: puntos.length,
        faltasSeguidas: trailingCalendarRun(puntos, hoy),
      };
    })
    .sort((a, b) => b.faltasSeguidas - a.faltasSeguidas || b.dias - a.dias || a.nombre.localeCompare(b.nombre));
};
