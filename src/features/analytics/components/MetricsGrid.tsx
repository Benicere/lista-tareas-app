import React from "react";
import { PerformanceAnalysis } from "../types";
import { PRODUCTIVE_THRESHOLD } from "../utils/computeScore";

interface Props { analysis: PerformanceAnalysis; }

export const MetricsGrid: React.FC<Props> = ({ analysis }) => (
  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
    {[
      // Sin tareas con tiempo no hay nada que juzgar: "N/A", no un 0% que
      // acusa de algo que no se midió.
      { label: "Cumplimiento",   value: analysis.cumplimientoPlan !== null ? `${analysis.cumplimientoPlan}%` : "N/A",
        sub: analysis.cumplimientoPlan !== null
          ? `${Math.round(analysis.tiempoTotalReal)}/${Math.round(analysis.tiempoTotalEstimado)} min`
          : "sin tareas con tiempo" },
      { label: "Días productivos", value: String(analysis.diasProductivos),
        sub: `score ≥ ${PRODUCTIVE_THRESHOLD}` },
      { label: "Consistencia",   value: analysis.consistencia !== null ? `${analysis.consistencia}%` : "N/A",
        sub: analysis.consistenciaDescripcion },
      { label: "Racha actual",   value: `${analysis.rachaActual}d`,
        sub: `Máx: ${analysis.rachaMaxima} días` },
      { label: "Éxito tareas",   value: `${analysis.exitoTareas}%`,
        sub: "completadas (metas a medias por su fracción)" },
      // Las tareas sin tiempo del período. Día por día son la mitad del score.
      { label: "Rutina",         value: analysis.rutina.tasa !== null ? `${analysis.rutina.tasa}%` : "N/A",
        sub: analysis.rutina.total > 0
          ? `${analysis.rutina.hechas} de ${analysis.rutina.total} sin tiempo`
          : "sin tareas sin tiempo" },
    ].map(({ label, value, sub }) => (
      <div key={label} className="q-card p-4">
        <p className="q-eyebrow mb-2">{label}</p>
        <p className="q-num text-2xl text-[var(--text-primary)]">{value}</p>
        <p className="q-meta mt-1">{sub}</p>
      </div>
    ))}
  </div>
);
