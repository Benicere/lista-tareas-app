import React from "react";
import { PerformanceAnalysis } from "../types";

interface Props { analysis: PerformanceAnalysis; }

export const PatternsPanel: React.FC<Props> = ({ analysis }) => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <div className="q-card p-6">
      <p className="q-eyebrow mb-4">Patrones identificados</p>
      <div className="space-y-0">
        {[
          { label: "Mejor día",            value: analysis.mejorDiaSemana },
          { label: "Peor día",             value: analysis.peorDiaSemana },
          { label: "Categoría más usada",  value: analysis.categoriaMasUsada },
          { label: "Mejor completion",     value: analysis.categoriaMejorTasa },
          { label: "Tendencia",            value: analysis.tendencia,
            color: analysis.tendencia === "mejorando" ? "var(--state-done)"
                 : analysis.tendencia === "empeorando" ? "var(--priority-alta)" : "var(--text-muted)" },
        ].map(({ label, value, color }, i, arr) => (
          <div key={label} className={`flex justify-between items-center py-2.5 ${
            i < arr.length - 1 ? "border-b border-[var(--border-default)]" : ""
          }`}>
            <span className="q-label text-[var(--text-muted)]">{label}</span>
            <span className="q-label-bold" style={color ? { color } : {}}>{value}</span>
          </div>
        ))}
      </div>
    </div>

    <div className="q-card p-6">
      <p className="q-eyebrow mb-4">Estadísticas de rachas</p>
      <div className="space-y-0">
        {[
          { label: "Racha actual",       value: `${analysis.rachaActual} días` },
          { label: "Racha máxima",       value: `${analysis.rachaMaxima} días` },
          { label: "Días no productivos", value: String(analysis.diasNoProductivos) },
          { label: "Total de días",      value: String(analysis.totalDias) },
        ].map(({ label, value }, i, arr) => (
          <div key={label} className={`flex justify-between items-center py-2.5 ${
            i < arr.length - 1 ? "border-b border-[var(--border-default)]" : ""
          }`}>
            <span className="q-label text-[var(--text-muted)]">{label}</span>
            <span className="q-label-bold text-[var(--text-primary)]">{value}</span>
          </div>
        ))}
      </div>
    </div>
  </div>
);
