import React from "react";
import { FaTrash, FaDownload } from "react-icons/fa";
import { HistorialEntry } from "../types";
import { downloadJson } from "../../../shared/lib/downloadJson";
import { parseFecha } from "../utils/dayKey";
import { computeDailyScore } from "../utils/computeScore";

interface Props {
  historial: HistorialEntry[];
  onRemove: (id: string) => void;
  onClear: () => void;
}

export const HistoryPanel: React.FC<Props> = ({ historial, onRemove, onClear }) => {
  // Más reciente arriba. Con un solo documento por usuario (el bug del $id) el
  // orden no se notaba; con un día por entrada, sí. El archivo unificado se
  // baja desde el encabezado ("Descargar historial"), no desde acá.
  const sorted = [...historial].sort(
    (a, b) => parseFecha(b.fechaArchivo).getTime() - parseFecha(a.fechaArchivo).getTime()
  );

  return (
  <div className="q-card p-5 mb-6">
    <div className="flex items-center justify-between mb-4">
      <p className="q-eyebrow">Historial de archivos</p>
      <button onClick={onClear}
        className="q-pill q-pill-inactive gap-1.5 text-red-500 hover:text-red-600 text-xs">
        <FaTrash size={10} /> Limpiar todo
      </button>
    </div>
    {sorted.length === 0 ? (
      <p className="q-meta text-center py-4">Sin archivos en el historial</p>
    ) : (
      <div className="space-y-1.5">
        {sorted.map(entry => (
          <div key={entry.id} className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[var(--surface-muted)]">
            <div className="flex items-center gap-3">
              <span className="q-meta">{new Date(entry.fechaSubida).toLocaleDateString("es-ES")} · {entry.fechaArchivo}</span>
              {/* El score del día, el mismo número que el gráfico. Antes mostraba
                  el "cumplimiento" guardado en el archivo, con la fórmula de
                  cuando se exportó: dos días iguales podían mostrar distinto. */}
              <span className="q-num text-sm" title="Score del día">{computeDailyScore(entry.data)}</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => downloadJson(entry.data, `analizador-${entry.fechaArchivo}.json`)}
                title="Descargar JSON"
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors border-none cursor-pointer bg-transparent">
                <FaDownload size={11} />
              </button>
              <button onClick={() => onRemove(entry.id)}
                title="Eliminar"
                className="p-1.5 text-[var(--text-muted)] hover:text-red-500 transition-colors border-none cursor-pointer bg-transparent">
                <FaTrash size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
  );
};
