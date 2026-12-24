"use client";
import React, { useRef, useState } from "react";
import { format } from "date-fns";
import { FaFileUpload, FaChartLine, FaDownload } from "react-icons/fa";
import { useAnalyzer } from "../../features/analytics/useAnalyzer";
import { AnalyzerHeader } from "../../features/analytics/components/AnalyzerHeader";
import { HistoryPanel } from "../../features/analytics/components/HistoryPanel";
import { ScoreDisplay } from "../../features/analytics/components/ScoreDisplay";
import { MetricsGrid } from "../../features/analytics/components/MetricsGrid";
import { EvolutionChart } from "../../features/analytics/components/EvolutionChart";
import { PatternsPanel } from "../../features/analytics/components/PatternsPanel";
import { Recommendations } from "../../features/analytics/components/Recommendations";
import { RoutinePanel } from "../../features/analytics/components/RoutinePanel";
import { buildHistoryExport } from "../../features/analytics/utils/historyExport";
import { downloadJson } from "../../shared/lib/downloadJson";

const AdvancedPerformanceAnalyzer: React.FC = () => {
  const { historial, analysis, isAnalyzing, errors, addFiles, removeEntry, clearHistorial, refresh } =
    useAnalyzer();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showHistorial, setShowHistorial] = useState(false);
  const [showChart, setShowChart]         = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) { addFiles(e.target.files); e.target.value = ""; }
  };

  const exportReport = () => {
    if (!analysis) return;
    const today = format(new Date(), "yyyy-MM-dd"); // fecha local, no UTC
    const report = {
      generadoEn: new Date().toISOString(),
      periodo: analysis.periodo,
      score: analysis.score,
      nivel: analysis.nivel,
      evaluacion: analysis.evaluacion,
      metricas: {
        totalDias: analysis.totalDias,
        cumplimientoPlan: analysis.cumplimientoPlan,
        exitoTareas: analysis.exitoTareas,
        rutina: analysis.rutina,
        rutinaPorTarea: analysis.rutinaPorTarea,
        diasProductivos: analysis.diasProductivos,
        diasNoProductivos: analysis.diasNoProductivos,
        consistencia: analysis.consistencia,
        consistenciaDescripcion: analysis.consistenciaDescripcion,
        rachaActual: analysis.rachaActual,
        rachaMaxima: analysis.rachaMaxima,
        tendencia: analysis.tendencia,
        tiempoTotalEstimado: analysis.tiempoTotalEstimado,
        tiempoTotalReal: analysis.tiempoTotalReal,
      },
      patrones: {
        mejorDiaSemana: analysis.mejorDiaSemana,
        peorDiaSemana: analysis.peorDiaSemana,
        categoriaMasUsada: analysis.categoriaMasUsada,
        categoriaMejorTasa: analysis.categoriaMejorTasa,
        categoriaPeorTasa: analysis.categoriaPeorTasa,
      },
      categorias: analysis.categorias,
      insights: analysis.recomendaciones,
      dailyScores: analysis.dailyScores,
    };
    const uri = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(report, null, 2));
    const a = document.createElement("a");
    a.href = uri;
    a.download = `reporte-analisis-${today}.json`;
    a.click();
  };

  return (
    <div>
      {/* Input file central — accesible desde cualquier boton del componente */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".json"
        onChange={handleFileChange}
        className="hidden"
      />

      <AnalyzerHeader
        historial={historial}
        showHistorial={showHistorial}
        onToggleHistorial={() => setShowHistorial(v => !v)}
        onUploadClick={() => fileInputRef.current?.click()}
        onDownloadHistory={() => downloadJson(
          buildHistoryExport(historial, new Date()),
          `analizador-historial-${format(new Date(), "yyyy-MM-dd")}.json`
        )}
        onRefresh={refresh}
        errors={errors}
      />

      {showHistorial && (
        <HistoryPanel historial={historial} onRemove={removeEntry} onClear={clearHistorial} />
      )}

      {isAnalyzing && (
        <div className="q-card flex flex-col items-center py-20 text-center">
          <div className="w-12 h-12 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin mb-6" />
          <h3 className="q-h2 mb-2">Analizando...</h3>
          <p className="q-meta">Procesando {historial.length} día{historial.length !== 1 ? "s" : ""} de datos</p>
        </div>
      )}

      {analysis && !isAnalyzing && (
        <div className="space-y-4">
          <ScoreDisplay analysis={analysis} />

          <div className="flex justify-center gap-2">
            <button onClick={() => setShowChart(v => !v)}
              className={`q-pill ${showChart ? "q-pill-active" : "q-pill-inactive"} gap-2`}>
              <FaChartLine size={12} />
              {showChart ? "Ocultar gráfico" : "Ver gráfico de evolución"}
            </button>
            <button onClick={exportReport}
              className="q-pill q-pill-inactive gap-2"
              title="Exportar reporte de análisis a JSON">
              <FaDownload size={12} />
              Exportar análisis
            </button>
          </div>

          {showChart && <EvolutionChart dailyScores={analysis.dailyScores} />}

          <MetricsGrid analysis={analysis} />
          <PatternsPanel analysis={analysis} />
          <RoutinePanel analysis={analysis} />
          <Recommendations recomendaciones={analysis.recomendaciones} />
        </div>
      )}

      {!analysis && !isAnalyzing && historial.length === 0 && (
        <div className="q-card flex flex-col items-center py-20 text-center">
          <div className="w-14 h-14 rounded-full bg-[var(--surface-muted)] flex items-center justify-center mb-5">
            <FaFileUpload size={22} className="text-[var(--text-muted)]" />
          </div>
          <h3 className="q-h2 mb-2 text-[var(--text-primary)]">Sin datos</h3>
          <p className="q-body text-[var(--text-muted)] mb-6 max-w-xs">
            Subí archivos JSON de estadísticas para obtener un análisis de tu productividad.
          </p>
          <button onClick={() => fileInputRef.current?.click()}
            className="q-pill q-pill-active gap-2">
            <FaFileUpload size={12} /> Seleccionar archivos
          </button>
        </div>
      )}
    </div>
  );
};

export default AdvancedPerformanceAnalyzer;
