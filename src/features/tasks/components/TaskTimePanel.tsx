import React, { useState, useRef } from "react";
import { Task } from "../types";
import { formatMinutes } from "../utils/taskDisplay";
import { timeModeOf, timeScoreOf, TIME_SCORE_COLOR, TIME_SCORE_LABEL, TIME_UNIT_MINUTES } from "../utils/taskTimeGoal";

interface Props {
  task: Task;
  darkMode?: boolean; // mantenido por compatibilidad, ya no se usa
  updateEstimatedTime: (taskId: string, time: number) => void;
  updateActualTime: (taskId: string, time: number) => void;
  toggleTimeMode: (taskId: string) => void;
}

export const TaskTimePanel: React.FC<Props> = ({ task, updateEstimatedTime, updateActualTime, toggleTimeMode }) => {
  const [isEditingEstimated, setIsEditingEstimated] = useState(false);
  const [editedEstimated, setEditedEstimated]       = useState(task.estimatedTime || 0);
  const [isEditingActual, setIsEditingActual]       = useState(false);
  const [editedActual, setEditedActual]             = useState(task.actualTime || 0);
  const [noTimeTracking, setNoTimeTracking]         = useState((task.estimatedTime || 0) === 0);

  const estimatedRef = useRef<HTMLInputElement>(null);
  const actualRef    = useRef<HTMLInputElement>(null);

  const saveEstimated = () => {
    updateEstimatedTime(task.id, noTimeTracking ? 0 : editedEstimated);
    setIsEditingEstimated(false);
  };
  const saveActual = () => {
    updateActualTime(task.id, editedActual);
    setIsEditingActual(false);
  };

  const estimatedTime = task.estimatedTime || 0;
  const actualTime    = task.actualTime || 0;
  const hasEstimated  = estimatedTime > 0;
  const isTarget      = timeModeOf(task) === "target";
  const score         = timeScoreOf(task);
  const progressPct   = hasEstimated ? Math.min(100, (actualTime / estimatedTime) * 100) : 0;
  // En modo objetivo el semaforo se invierte: quedarse corto es lo malo. Con
  // la escala de tope, 20 de 90 de estudio pintaba VERDE — felicitaba por no
  // haber estudiado.
  const progressColor = isTarget
    ? (score ? TIME_SCORE_COLOR[score.level] : "var(--state-done)")
    : actualTime > estimatedTime ? "var(--priority-alta)"
    : actualTime > estimatedTime * 0.8 ? "var(--priority-media)" : "var(--state-done)";

  return (
    <div className="space-y-3">
      <p className="q-eyebrow">Tiempo</p>

      {/* Que significa el numero de abajo. Sin esto, "90 minutos" es ambiguo:
          puede ser un tope que conviene no alcanzar o una meta que hay que
          cumplir, y el mismo 20/90 seria un exito o un fracaso. */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => toggleTimeMode(task.id)}
          className="q-chip"
          style={{
            color: isTarget ? "var(--accent)" : "var(--text-secondary)",
            background: isTarget ? "color-mix(in srgb, var(--accent) 12%, transparent)" : undefined,
          }}
          title="Cambiar entre tope de tiempo y objetivo a cumplir"
        >
          {isTarget ? "Objetivo a cumplir" : "Tope de tiempo"}
        </button>
        <span className="q-meta">
          {isTarget
            ? "Tenés que hacerlos todos — hacer menos queda corto."
            : "Es un máximo — terminar antes está bien."}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Estimado */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="q-meta">{isTarget ? "Objetivo:" : "Tope:"}</span>
            {!isEditingEstimated && (
              <button onClick={() => { setIsEditingEstimated(true); setEditedEstimated(task.estimatedTime || 0); setTimeout(() => estimatedRef.current?.focus(), 0); }}
                className="q-chip text-xs">Editar</button>
            )}
          </div>
          {isEditingEstimated ? (
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={noTimeTracking}
                  onChange={e => { setNoTimeTracking(e.target.checked); if (e.target.checked) setEditedEstimated(0); }} />
                <span className="q-meta">Sin control de tiempo</span>
              </label>
              {!noTimeTracking && (
                <input ref={estimatedRef} type="number" value={editedEstimated} min={TIME_UNIT_MINUTES} max="480" step={TIME_UNIT_MINUTES}
                  onChange={e => setEditedEstimated(parseInt(e.target.value) || 0)}
                  onKeyDown={e => { if (e.key === "Enter") saveEstimated(); else if (e.key === "Escape") { setIsEditingEstimated(false); setEditedEstimated(task.estimatedTime || 0); } }}
                  className="q-input text-sm" />
              )}
              <div className="flex gap-2">
                <button onClick={saveEstimated} className="q-chip" style={{ background: "var(--accent)", color: "#fff" }}>✓</button>
                <button onClick={() => { setIsEditingEstimated(false); setEditedEstimated(task.estimatedTime || 0); setNoTimeTracking((task.estimatedTime || 0) === 0); }} className="q-chip">✗</button>
              </div>
            </div>
          ) : (
            <div className="q-item">
              <span className="q-label">{formatMinutes(estimatedTime)}</span>
            </div>
          )}
        </div>

        {/* Real */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="q-meta">Hice:</span>
            {!isEditingActual && hasEstimated && (
              <button onClick={() => { setIsEditingActual(true); setEditedActual(task.actualTime || 0); setTimeout(() => actualRef.current?.focus(), 0); }}
                className="q-chip text-xs">Marcar</button>
            )}
          </div>
          {isEditingActual ? (
            <div className="space-y-2">
              <input ref={actualRef} type="number" value={editedActual} min="0" max="480" step={TIME_UNIT_MINUTES}
                onChange={e => setEditedActual(parseInt(e.target.value) || 0)}
                onKeyDown={e => { if (e.key === "Enter") saveActual(); else if (e.key === "Escape") { setIsEditingActual(false); setEditedActual(task.actualTime || 0); } }}
                className="q-input text-sm" />
              <div className="flex gap-2">
                <button onClick={saveActual} className="q-chip" style={{ background: "var(--accent)", color: "#fff" }}>✓</button>
                <button onClick={() => { setIsEditingActual(false); setEditedActual(task.actualTime || 0); }} className="q-chip">✗</button>
              </div>
            </div>
          ) : (
            <div className="q-item">
              <span className="q-label" style={{ color: !hasEstimated ? "var(--text-muted)" : "var(--text-primary)" }}>
                {!hasEstimated ? "Sin tiempo" : formatMinutes(actualTime)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Barra de progreso */}
      {hasEstimated && (
        <div className="space-y-1">
          <div className="flex justify-between">
            <span className="q-meta">
              {isTarget && task.completed && score
                ? `${TIME_SCORE_LABEL[score.level]} — cuenta ${score.quarters}`
                : `Completado: ${Math.round((actualTime / estimatedTime) * 100)}%`}
            </span>
            <span className="q-meta">{formatMinutes(actualTime)} / {formatMinutes(estimatedTime)}</span>
          </div>
          <div className="w-full rounded-full h-1.5" style={{ background: "var(--surface-muted)" }}>
            <div className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%`, background: progressColor }} />
          </div>
        </div>
      )}

      <div className="px-3 py-2 rounded-xl text-xs" style={{ background: "color-mix(in srgb, var(--accent) 10%, transparent)" }}>
        <p style={{ color: "var(--accent)" }}>
          💡 {isTarget
            ? <><strong>Al final del día:</strong> Anotá cuánto hiciste. Si quedás corto, la tarea cuenta esa fracción (0.25 / 0.5 / 0.75 / 1).</>
            : <><strong>Al final del día:</strong> Marca cuántas horas realmente hiciste de esta tarea</>}
        </p>
      </div>
    </div>
  );
};
