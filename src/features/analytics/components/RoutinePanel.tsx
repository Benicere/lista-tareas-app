import React from "react";
import { PerformanceAnalysis } from "../types";
import { ROUTINE_MISS_ALERT } from "../utils/computeRoutineStats";

interface Props { analysis: PerformanceAnalysis; }

/** Cada tarea de rutina en el período: cuántos días se cumplió y si se viene
 *  salteando. Un día sin ejercicio pasa; varios seguidos es lo que importa. */
export const RoutinePanel: React.FC<Props> = ({ analysis }) => {
  const tareas = analysis.rutinaPorTarea;
  if (tareas.length === 0) return null;
  return (
    <div className="q-card p-6">
      <p className="q-eyebrow mb-4">Rutina por tarea</p>
      <div className="space-y-2.5">
        {tareas.map((t) => {
          const pct = t.dias > 0 ? Math.round((t.hechas / t.dias) * 100) : 0;
          const alerta = t.faltasSeguidas >= ROUTINE_MISS_ALERT;
          return (
            <div key={t.nombre}>
              <div className="flex items-center justify-between gap-3 mb-1">
                <span className="q-label text-[var(--text-secondary)] truncate">{t.nombre}</span>
                <span className="flex items-center gap-2 flex-shrink-0">
                  {alerta && (
                    <span className="q-chip text-xs" style={{ color: "var(--priority-alta)" }}>
                      {t.faltasSeguidas} días sin hacer
                    </span>
                  )}
                  <span className="q-num text-sm">{t.hechas} de {t.dias} días</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border-default)" }}>
                <div className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: alerta ? "var(--priority-alta)" : "var(--state-done)" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
