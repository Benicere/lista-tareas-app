import React from "react";
import { DailyScore } from "../types";

interface Props { dailyScores: DailyScore[]; }

export const EvolutionChart: React.FC<Props> = ({ dailyScores }) => {
  const scores = dailyScores.map(d => d.score);
  const labels = dailyScores.map(d => d.fecha);

  const width = 800;
  const height = 300;
  const margin = { top: 30, right: 50, bottom: 80, left: 80 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;

  const xScale = (index: number): number => {
    if (scores.length === 1) return margin.left + chartWidth / 2;
    const padding = chartWidth * 0.1;
    const available = chartWidth - 2 * padding;
    const step = available / Math.max(1, scores.length - 1);
    return margin.left + padding + index * step;
  };

  const yScale = (score: number): number =>
    margin.top + chartHeight - (score / 100) * chartHeight;

  const pathData = scores.map((s, i) => `${i === 0 ? "M" : "L"} ${xScale(i)} ${yScale(s)}`).join(" ");
  const areaData = `${pathData} L ${xScale(scores.length - 1)} ${margin.top + chartHeight} L ${margin.left} ${margin.top + chartHeight} Z`;

  // Densidad de etiquetas del eje X: con muchos días las fechas (rotadas -45°)
  // se solapan. Mostramos 1 de cada N para que respiren — el primero y el
  // último siempre se incluyen. ~12 etiquetas es lo que entra cómodo.
  const labelStep = Math.max(1, Math.ceil(labels.length / 12));
  const showLabel = (i: number): boolean =>
    i % labelStep === 0 || i === labels.length - 1;

  // Descripción textual del gráfico para lectores de pantalla.
  const primero = scores[0];
  const ultimo = scores[scores.length - 1];
  const promedio = scores.length
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const ariaLabel = scores.length
    ? `Gráfico de evolución del score por día. ${scores.length} días, ` +
      `promedio ${promedio}, del ${primero} al ${ultimo}.`
    : "Gráfico de evolución del score por día. Sin datos.";

  return (
    <div className="q-card p-6 mb-6">
      <h3 className="q-h2 mb-6 text-center">Evolución por día</h3>
      <div className="h-80 w-full relative">
        <svg width="100%" height="100%" viewBox="0 0 800 300" className="overflow-visible"
          role="img" aria-label={ariaLabel}>
          <defs>
            <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.6" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.05" />
            </linearGradient>
          </defs>

          <path d={areaData} fill="url(#scoreGradient)" />
          <path d={pathData} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

          {/* Puntos */}
          {scores.map((score, i) => {
            const x = xScale(i);
            const y = yScale(score);
            const fill = score >= 70 ? "var(--state-done)" : score < 40 ? "var(--priority-alta)" : "var(--priority-media)";
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="5" fill={fill} stroke="var(--surface-card)" strokeWidth="2" />
                <text x={x} y={y - 14} textAnchor="middle" fontSize="11" fontWeight="700"
                  fill="var(--text-primary)" fontFamily="var(--font-mono)">
                  {score}
                </text>
              </g>
            );
          })}

          {/* Ejes */}
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={margin.top + chartHeight}
            stroke="var(--border-default)" strokeWidth="1" />
          <line x1={margin.left} y1={margin.top + chartHeight} x2={margin.left + chartWidth} y2={margin.top + chartHeight}
            stroke="var(--border-default)" strokeWidth="1" />

          {/* Etiquetas eje Y */}
          {[0, 20, 40, 60, 80, 100].map(v => {
            const y = yScale(v);
            return (
              <g key={v}>
                <line x1={margin.left - 5} y1={y} x2={margin.left} y2={y} stroke="var(--border-default)" strokeWidth="1" />
                <text x={margin.left - 10} y={y + 4} textAnchor="end" fontSize="11"
                  fill="var(--text-tertiary)" fontFamily="var(--font-mono)">{v}</text>
              </g>
            );
          })}

          {/* Etiquetas eje X (con densidad reducida para que no se solapen) */}
          {labels.map((label, i) => {
            if (!showLabel(i)) return null;
            const x = xScale(i);
            return (
              <g key={i}>
                <line x1={x} y1={margin.top + chartHeight} x2={x} y2={margin.top + chartHeight + 5}
                  stroke="var(--border-default)" strokeWidth="1" />
                <text x={x} y={margin.top + chartHeight + 35} textAnchor="middle" fontSize="11"
                  fill="var(--text-tertiary)" fontFamily="var(--font-mono)"
                  transform={`rotate(-45 ${x} ${margin.top + chartHeight + 35})`}>
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="q-meta text-center mt-4">
        Mostrando {dailyScores.length} día{dailyScores.length !== 1 ? "s" : ""} de datos
      </p>
    </div>
  );
};
