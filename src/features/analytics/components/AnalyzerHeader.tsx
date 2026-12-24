import React from "react";
import { FaHistory, FaFileUpload, FaSync, FaDownload } from "react-icons/fa";
import { HistorialEntry } from "../types";

interface Props {
  historial: HistorialEntry[];
  showHistorial: boolean;
  onToggleHistorial: () => void;
  onUploadClick: () => void;
  onDownloadHistory: () => void;
  onRefresh: () => void;
  errors: string[];
}

export const AnalyzerHeader: React.FC<Props> = ({
  historial, showHistorial, onToggleHistorial,
  onUploadClick, onDownloadHistory, onRefresh, errors,
}) => (
  <div className="mb-6">
    <div className="flex items-start justify-between gap-4 mb-4">
      <div>
        <h2 className="q-h2 text-[var(--text-primary)]">Analizador</h2>
        <p className="q-meta mt-1">
          {historial.length > 0
            ? `${historial.length} día${historial.length !== 1 ? "s" : ""} en historial · Última subida: ${new Date(historial[historial.length - 1].fechaSubida).toLocaleDateString("es-ES")}`
            : "Sin datos cargados"}
        </p>
      </div>

      <div className="flex gap-2 flex-shrink-0">
        <button onClick={onToggleHistorial}
          className={`q-pill ${showHistorial ? "q-pill-active" : "q-pill-inactive"} gap-1.5`}>
          <FaHistory size={11} />
          {showHistorial ? "Ocultar" : "Historial"}
        </button>

        <button onClick={onUploadClick}
          className="q-pill q-pill-active gap-1.5">
          <FaFileUpload size={11} />
          Subir JSON
        </button>

        {historial.length > 0 && (
          <button onClick={onDownloadHistory}
            title="Todos los días del historial en un solo archivo, con la explicación de cada campo (para pasárselo a una IA)"
            className="q-pill q-pill-inactive gap-1.5">
            <FaDownload size={11} />
            Descargar historial
          </button>
        )}

        {historial.length > 0 && (
          <button onClick={onRefresh} title="Refrescar análisis"
            className="q-pill q-pill-inactive">
            <FaSync size={11} />
          </button>
        )}
      </div>
    </div>

    {errors.length > 0 && (
      <div className="space-y-2 mt-3">
        {errors.map((err, i) => (
          <div key={i} className="px-4 py-2.5 rounded-xl text-sm"
            style={{
              background: "color-mix(in srgb, var(--priority-alta) 12%, transparent)",
              border: "1px solid color-mix(in srgb, var(--priority-alta) 30%, transparent)",
              color: "var(--priority-alta)",
            }}>
            {err}
          </div>
        ))}
      </div>
    )}
  </div>
);
