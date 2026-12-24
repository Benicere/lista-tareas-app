import React from "react";
import { PerformanceAnalysis } from "../types";

interface Props { analysis: PerformanceAnalysis; }

const scoreColor = (s: number) =>
  s >= 80 ? "var(--state-done)"      // S — verde
  : s >= 60 ? "var(--accent)"        // A — acento
  : s >= 40 ? "var(--priority-media)" // B — naranja
  : s >= 20 ? "#E26A3E"              // C — rojo claro
  : "var(--priority-alta)";          // D — rojo

export const ScoreDisplay: React.FC<Props> = ({ analysis }) => {
  const color = scoreColor(analysis.score);
  return (
    <div className="q-card p-8">
      <div className="flex items-center justify-between mb-5 gap-4">
        {/* Tier badge */}
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center justify-center flex-shrink-0 rounded-2xl"
            style={{
              width: 72,
              height: 72,
              background: `color-mix(in srgb, ${color} 18%, transparent)`,
              border: `2px solid ${color}`,
              color,
              fontFamily: "var(--font-serif)",
              fontSize: 44,
              fontWeight: 600,
              letterSpacing: -1,
            }}>
            {analysis.tier}
          </div>
          <div className="min-w-0">
            <p className="q-eyebrow mb-1">Tier</p>
            <p className="q-title" style={{ color }}>{analysis.nivel}</p>
            <p className="q-meta mt-1 truncate">{analysis.evaluacion}</p>
          </div>
        </div>

        {/* Score numérico */}
        <div className="text-right flex-shrink-0">
          <p className="q-eyebrow mb-1">Score</p>
          <p className="q-num" style={{ fontSize: 56, lineHeight: 1, color }}>{analysis.score}</p>
        </div>
      </div>

      {/* Barra de progreso 0-100 */}
      <div className="relative h-2 rounded-full overflow-hidden mb-2"
        style={{ background: "var(--surface-muted)" }}>
        <div className="h-full rounded-full transition-all"
          style={{ width: `${analysis.score}%`, background: color }} />
      </div>
      <div className="flex justify-between">
        <span className="q-meta">0</span>
        <span className="q-meta">Basado en {analysis.periodo}</span>
        <span className="q-meta">100</span>
      </div>
    </div>
  );
};
