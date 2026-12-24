import React, { useState, useEffect } from "react";
import { Task } from "../types";
import { timeModeOf, timeScoreOf, TIME_SCORE_COLOR, TIME_UNIT_MINUTES } from "../utils/taskTimeGoal";

interface Props {
  task: Task;
  updateActualTime: (taskId: string, time: number) => void;
}

/**
 * Input inline de "minutos hechos" en la fila principal de la tarea.
 * Solo se muestra si la tarea tiene tiempo estimado (>0). Se escribe directo
 * (sin botón "Marcar") y se guarda al salir del campo o con Enter. Reemplaza
 * el flujo tosco de expandir → Marcar → escribir del TaskTimePanel.
 */
export const InlineActualTime: React.FC<Props> = ({ task, updateActualTime }) => {
  const estimated = task.estimatedTime || 0;
  const [value, setValue] = useState<string>(
    (task.actualTime || 0) > 0 ? String(task.actualTime) : ""
  );

  // Sincroniza si el valor cambia desde otro lado (panel expandido, otra tab).
  useEffect(() => {
    setValue((task.actualTime || 0) > 0 ? String(task.actualTime) : "");
  }, [task.actualTime]);

  if (estimated <= 0) return null;

  const commit = () => {
    const next = Math.max(0, Math.min(480, parseInt(value, 10) || 0));
    if (next !== (task.actualTime || 0)) updateActualTime(task.id, next);
    setValue(next > 0 ? String(next) : "");
  };

  const actual = task.actualTime || 0;
  const isTarget = timeModeOf(task) === "target";
  const score = timeScoreOf(task);
  // El marco se lee al revés según el modo: con un tope, pasarse es lo malo;
  // con un objetivo, quedarse corto. En objetivo se pinta recién al tildar,
  // porque hasta entonces el número sigue subiendo.
  const borderColor = isTarget
    ? (task.completed && score ? TIME_SCORE_COLOR[score.level] : "var(--border-default)")
    : actual === 0 ? "var(--border-default)"
    : actual > estimated ? "var(--priority-alta)"
    : actual > estimated * 0.8 ? "var(--priority-media)"
    : "var(--state-done)";

  return (
    <div className="flex items-center gap-1 flex-shrink-0" title={isTarget ? `Minutos hechos de los ${estimated} que te propusiste` : `Minutos que hiciste (tope: ${estimated})`}>
      <input
        type="number"
        inputMode="numeric"
        min="0"
        max="480"
        step={TIME_UNIT_MINUTES}
        value={value}
        placeholder="—"
        onChange={e => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "Escape") {
            setValue((task.actualTime || 0) > 0 ? String(task.actualTime) : "");
            (e.target as HTMLInputElement).blur();
          }
        }}
        onClick={e => e.stopPropagation()}
        className="q-input text-center text-xs"
        style={{ width: 48, padding: "2px 4px", border: `1px solid ${borderColor}` }}
      />
      <span className="q-meta whitespace-nowrap">/{estimated}min</span>
    </div>
  );
};
