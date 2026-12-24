import React, { useState } from "react";
import { format } from "date-fns";
import { useTaskContext } from "../context/TaskContext";
import { useAuth } from "../../features/auth/useAuth";
import { FaDownload, FaCheck, FaChartBar, FaToggleOn, FaToggleOff } from "react-icons/fa";
import { buildDayStats, computeDayMetrics } from "../../features/analytics/utils/buildDayStats";

// Fecha LOCAL en formato yyyy-MM-dd. Con toISOString() (UTC), después de las
// 21:00 hora argentina las estadísticas quedaban etiquetadas con la fecha de
// MAÑANA (UTC-3) y el Analizador las contaba en el día equivocado.
const localToday = (): string => format(new Date(), "yyyy-MM-dd");

const TaskStats: React.FC = () => {
  const { tasks, categories, isTaskOverdue, setActiveSection, analyzerDownload, toggleAnalyzerDownload } = useTaskContext();
  const { user } = useAuth();
  const [sendingToAnalyzer, setSendingToAnalyzer] = useState(false);
  const [sentToAnalyzer, setSentToAnalyzer] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);

  const todayTasks = tasks.filter(t => t.listType === "hoy");
  const m = computeDayMetrics(todayTasks, isTaskOverdue);

  const tasksByCategory = categories.reduce((acc, cat) => {
    acc[cat] = todayTasks.filter(t => t.category === cat).length;
    return acc;
  }, {} as Record<string, number>);

  const buildStatsData = () =>
    buildDayStats(todayTasks, { fecha: localToday(), categories, isOverdue: isTaskOverdue });

  const downloadStats = (data: ReturnType<typeof buildStatsData>) => {
    const uri = "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
    const a = document.createElement("a"); a.href = uri; a.download = `estadisticas-hoy-${data.fecha}.json`; a.click();
  };

  const sendToAnalyzer = async () => {
    if (!user || sendingToAnalyzer) return;
    setSendingToAnalyzer(true);
    setSendFailed(false);
    const data = buildStatsData();
    // La copia propia sale ANTES de mandar: si el envío falla, igual queda el
    // archivo, que se puede volver a subir. Es justo para eso (ver
    // DEBUGGING_SYNC.md episodio 5: el historial pisaba un día con el siguiente).
    if (analyzerDownload) downloadStats(data);
    const res = await fetch("/api/analyzer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fecha: data.fecha, data }),
    }).catch(() => null);
    setSendingToAnalyzer(false);
    if (res?.ok) {
      setSentToAnalyzer(true);
      setTimeout(() => setSentToAnalyzer(false), 3000);
      setActiveSection("analizador");
    } else {
      // Antes un envío fallido no decía nada: el botón volvía a su estado y
      // parecía que se había guardado.
      setSendFailed(true);
      setTimeout(() => setSendFailed(false), 4000);
    }
  };

  // Solo descarga. Sumar al Analizador es trabajo de "+ al Analizador": si este
  // botón también lo hacía, bajar el archivo cargaba el día sin que se pidiera.
  const exportJSON = () => downloadStats(buildStatsData());

  const exportCSV = () => {
    const today = localToday();
    const rows = [
      ["Fecha", "Métrica", "Valor"],
      [today, "Total", m.total], [today, "Completadas", m.completed],
      [today, "Fallidas", m.failed], [today, "Pendientes", m.pending],
      [today, "Tasa (%)", m.completionRate], [today, "Vencidas", m.overdue],
      [today, "Hs estimadas", Math.round(m.minutesEstimated / 60)],
      [today, "Hs reales", Math.round(m.minutesActual / 60)],
      [today, "Cumplimiento (%)", m.timeCompliance ?? ""],
      [], ["Categoría", "Cantidad"],
      ...Object.entries(tasksByCategory).map(([k, v]) => [k, v]),
      ["Sin categoría", m.withoutCategory],
      [], ["Prioridad", "Cantidad"],
      ["Crítica", m.byPriority.critica], ["Alta", m.byPriority.alta], ["Media", m.byPriority.media], ["Baja", m.byPriority.baja],
    ].map(r => r.join(",")).join("\n");
    const uri = "data:text/csv;charset=utf-8," + encodeURIComponent(rows);
    const a = document.createElement("a"); a.href = uri; a.download = `estadisticas-hoy-${today}.csv`; a.click();
  };

  return (
    <div className="q-card p-6">

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="q-h2" style={{ color: "var(--text-primary)" }}>Estadísticas</h2>
          <p className="q-meta mt-1">Solo tareas de Hoy</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {user && (
            <>
              <button
                onClick={sendToAnalyzer}
                disabled={sendingToAnalyzer}
                className={`q-pill gap-1.5 text-xs ${sentToAnalyzer ? "q-pill-active" : "q-pill-inactive"}`}
                style={sendFailed ? { color: "var(--priority-alta)" } : undefined}
                title={analyzerDownload
                  ? "Guardar las estadísticas de hoy en el Analizador y descargar una copia"
                  : "Guardar las estadísticas de hoy en el Analizador sin descargar nada"}>
                {sentToAnalyzer
                  ? <><FaCheck size={10} /> Enviado</>
                  : sendFailed
                    ? "No se pudo guardar"
                    : sendingToAnalyzer
                      ? "Enviando..."
                      : <><FaChartBar size={10} /> + al Analizador</>}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={analyzerDownload}
                onClick={toggleAnalyzerDownload}
                className="q-pill q-pill-inactive gap-1.5 text-xs"
                title={analyzerDownload
                  ? "Al sumar al Analizador también se descarga el archivo. Tocá para apagarlo."
                  : "Al sumar al Analizador no se descarga nada. Tocá para guardar también una copia."}>
                {analyzerDownload
                  ? <FaToggleOn size={14} style={{ color: "var(--accent)" }} />
                  : <FaToggleOff size={14} />}
                Descargar copia
              </button>
            </>
          )}
          <button onClick={exportJSON} className="q-pill q-pill-inactive gap-1.5 text-xs"
            title="Descargar las estadísticas de hoy en JSON (no las suma al Analizador)">
            <FaDownload size={10} /> JSON
          </button>
          <button onClick={exportCSV} className="q-pill q-pill-inactive gap-1.5 text-xs">
            <FaDownload size={10} /> CSV
          </button>
        </div>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        {[
          { l: "Total",       v: m.total,             accent: false },
          // Si hay metas a medias, el ponderado difiere del conteo crudo y es
          // el que manda: mostrar solo "3" cuando valen 2.25 esconde el dato.
          { l: "Completadas", v: m.completedWeighted !== m.completed
              ? `${m.completedWeighted} / ${m.completed}`
              : m.completed, accent: false },
          { l: "Fallidas",    v: m.failed,               accent: false },
          { l: "Finalización",v: `${m.completionRate}%`, accent: true  },
        ].map(({ l, v, accent }) => (
          <div key={l} className="q-item flex-col items-start gap-1 p-4 rounded-xl">
            <p className="q-eyebrow">{l}</p>
            <p className="q-num text-2xl" style={{ color: accent ? "var(--accent)" : "var(--text-primary)" }}>{v}</p>
            {accent && (
              <div className="h-1.5 w-full rounded-full overflow-hidden mt-1" style={{ background: "var(--border-default)" }}>
                <div className="h-full rounded-full" style={{ width: `${m.completionRate}%`, background: "var(--accent)" }} />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Tiempo */}
      {m.withTime > 0 && (
        <div className="mb-8">
          <p className="q-eyebrow mb-3">Métricas de tiempo</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { l: "Hs estimadas", v: `${Math.round(m.minutesEstimated / 60)}h` },
              { l: "Hs realizadas", v: `${Math.round(m.minutesActual / 60)}h` },
              { l: "Cumplimiento",  v: m.timeCompliance !== null ? `${m.timeCompliance}%` : "—" },
              { l: "Con tiempo",    v: m.withTime },
            ].map(({ l, v }) => (
              <div key={l} className="q-item flex-col items-start gap-1 p-4 rounded-xl">
                <p className="q-eyebrow">{l}</p>
                <p className="q-num text-2xl" style={{ color: "var(--text-primary)" }}>{v}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prioridad */}
      <div className="mb-8">
        <p className="q-eyebrow mb-3">Por prioridad</p>
        <div className="grid grid-cols-4 gap-3">
          {[
            { l: "Crítica", v: m.byPriority.critica, color: "var(--priority-critica)" },
            { l: "Alta",    v: m.byPriority.alta,    color: "var(--priority-alta)" },
            { l: "Media",   v: m.byPriority.media,   color: "var(--priority-media)" },
            { l: "Baja",    v: m.byPriority.baja,    color: "var(--priority-baja)" },
          ].map(({ l, v, color }) => (
            <div key={l} className="q-item flex-col items-start gap-1 p-4 rounded-xl">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                <p className="q-eyebrow">{l}</p>
              </div>
              <p className="q-num text-2xl" style={{ color: "var(--text-primary)" }}>{v}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Categorías + Fechas + Subtareas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <p className="q-eyebrow mb-3">Por categoría</p>
          <div className="space-y-1.5">
            {[...categories.map(cat => ({ name: cat, count: tasksByCategory[cat] || 0 })),
              { name: "Sin categoría", count: m.withoutCategory }
            ].map(({ name, count }) => (
              <div key={name} className="q-item">
                <span className="q-label" style={{ color: "var(--text-secondary)" }}>{name}</span>
                <span className="q-num">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <p className="q-eyebrow mb-3">Fechas</p>
            <div className="space-y-1.5">
              {[
                { l: "Con fecha límite", v: m.withDueDate, warn: false },
                { l: "Vencidas",         v: m.overdue,     warn: m.overdue > 0 },
              ].map(({ l, v, warn }) => (
                <div key={l} className="q-item">
                  <span className="q-label" style={{ color: "var(--text-secondary)" }}>{l}</span>
                  <span className="q-num" style={{ color: warn ? "var(--priority-alta)" : "var(--text-primary)" }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="q-eyebrow mb-3">Subtareas</p>
            <div className="space-y-1.5">
              <div className="q-item">
                <span className="q-label" style={{ color: "var(--text-secondary)" }}>Tareas con subtareas</span>
                <span className="q-num">{m.withSubtasks}</span>
              </div>
              <div className="q-item flex-col items-stretch gap-2">
                <div className="flex items-center justify-between">
                  <span className="q-label" style={{ color: "var(--text-secondary)" }}>Subtareas</span>
                  <span className="q-num">{m.subtasksCompleted}/{m.subtasksTotal}</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border-default)" }}>
                  <div className="h-full rounded-full" style={{ width: `${m.subtasksRate}%`, background: "var(--state-done)" }} />
                </div>
                <p className="q-meta text-right">{m.subtasksRate}%</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TaskStats;
