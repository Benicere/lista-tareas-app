import React from "react";

interface Props { recomendaciones: string[]; }

export const Recommendations: React.FC<Props> = ({ recomendaciones }) => {
  if (recomendaciones.length === 0) return null;
  return (
    <div className="q-card p-6">
      <p className="q-eyebrow mb-4">Insights</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {recomendaciones.map((rec, i) => (
          <div key={i} className="px-4 py-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)]">
            <p className="q-body text-[var(--text-secondary)]">{rec}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
