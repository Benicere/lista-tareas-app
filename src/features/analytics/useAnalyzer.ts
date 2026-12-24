import { useState, useEffect } from "react";
import { format } from "date-fns";
import { DayStatsSchema, HistorialEntry, PerformanceAnalysis } from "./types";
import {
  computeDailyScores, computeAggregateScore, scoreToNivel, dayCompletionRate, PRODUCTIVE_THRESHOLD,
  periodTasks, routineOf,
} from "./utils/computeScore";
import { dayNumber } from "./utils/dayKey";
import { computeTimeStats } from "./utils/computeTimeStats";
import { computeRoutineStats } from "./utils/computeRoutineStats";
import { computeConsistency } from "./utils/computeConsistency";
import { computeTrend } from "./utils/computeTrend";
import { computeStreak } from "./utils/computeStreak";
import { computeWeekdayStats } from "./utils/computeWeekdayStats";
import { computeCategoryStats } from "./utils/computeCategoryStats";
import { generateRecommendations } from "./utils/generateRecommendations";
import { parseStatsFile } from "./lib/parseStatsFile";
import { useAuth } from "../auth/useAuth";

export interface UseAnalyzerReturn {
  historial: HistorialEntry[];
  analysis: PerformanceAnalysis | null;
  isAnalyzing: boolean;
  errors: string[];
  addFiles: (files: FileList) => Promise<void>;
  removeEntry: (id: string) => void;
  clearHistorial: () => void;
  refresh: () => void;
}

export const useAnalyzer = (): UseAnalyzerReturn => {
  const { user } = useAuth();
  const [historial, setHistorial] = useState<HistorialEntry[]>([]);
  const [loadedFromCloud, setLoadedFromCloud] = useState(false);
  const [analysis, setAnalysis]   = useState<PerformanceAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errors, setErrors]       = useState<string[]>([]);

  // Cargar historial desde el backend cuando hay sesión.
  // Sin sesión: lista vacía (la app es cloud-only).
  useEffect(() => {
    if (!user) {
      setHistorial([]);
      setLoadedFromCloud(false);
      return;
    }
    // `no-store` como en useTaskSync: la cabecera del server no sirve de nada
    // si el cliente ni siquiera pregunta (ver _helpers/noStore.ts).
    fetch("/api/analyzer", { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        const entries = json?.entries;
        if (entries) {
          const bad: string[] = [];
          const mapped = (entries as RawEntry[])
            .map(e => toEntry(e, bad))
            .filter((e): e is HistorialEntry => e !== null);
          setHistorial(mapped);
          if (bad.length) setErrors(bad);
        }
        // Marcar siempre como cargado: si quedaba en false, el effect del
        // análisis esperaba para siempre.
        setLoadedFromCloud(true);
      })
      .catch(() => setLoadedFromCloud(true));
  }, [user]);

  // Recalcular análisis cuando cambia el historial
  useEffect(() => {
    if (user && !loadedFromCloud) return; // esperar carga
    if (historial.length > 0) runAnalysis(historial);
    else setAnalysis(null);
  }, [historial, loadedFromCloud, user]);

  const runAnalysis = (entries: HistorialEntry[]) => {
    setIsAnalyzing(true);
    // Fecha LOCAL, como el resto del analizador (ver CLAUDE.md punto 11).
    setAnalysis(performAnalysis(entries, format(new Date(), "yyyy-MM-dd")));
    setIsAnalyzing(false);
  };

  const addFiles = async (files: FileList): Promise<void> => {
    if (!user) {
      setErrors(["Iniciá sesión para guardar el historial."]);
      return;
    }
    const newErrors: string[] = [];
    const nuevos: HistorialEntry[] = [];

    await Promise.all(Array.from(files).map(file =>
      new Promise<void>(resolve => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const parsed = parseStatsFile(e.target?.result as string, file.name);
          if (parsed.ok) {
            nuevos.push({
              // Id temporal (string, como el $id de Appwrite). Se reemplaza
              // por el que devuelve el server al guardar.
              id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
              data: parsed.data,
              fechaSubida: new Date().toISOString(),
              fechaArchivo: parsed.data.fecha,
            });
          } else {
            newErrors.push((parsed as { ok: false; message: string }).message);
          }
          resolve();
        };
        // Sin esto, un archivo ilegible dejaba la promise colgada para siempre.
        reader.onerror = () => {
          newErrors.push(`"${file.name}" no se pudo leer.`);
          resolve();
        };
        reader.readAsText(file);
      })
    ));

    setErrors([...newErrors]);
    if (nuevos.length === 0) return;

    // Guardar en el backend (upsert — evita duplicados por fecha)
    const saved: HistorialEntry[] = [];
    await Promise.all(nuevos.map(async entry => {
      const res = await fetch("/api/analyzer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fecha: entry.fechaArchivo, data: entry.data }),
      }).catch(() => null);
      if (res?.ok) {
        const { entry: e } = await res.json();
        const ok = toEntry(e, newErrors);
        if (ok) saved.push(ok);
      } else {
        newErrors.push(`No se pudo guardar el día ${entry.fechaArchivo} — probá de nuevo.`);
      }
    }));
    setErrors([...newErrors]);
    if (saved.length > 0) {
      // El server hace upsert por (user, fecha): si una fecha ya existía, la
      // entrada guardada REEMPLAZA a la vieja (antes se descartaba y la UI
      // seguía mostrando los datos anteriores hasta recargar).
      setHistorial(prev => {
        const byFecha = new Map(prev.map(e => [e.fechaArchivo, e]));
        for (const e of saved) byFecha.set(e.fechaArchivo, e);
        return Array.from(byFecha.values());
      });
    }
  };

  const removeEntry = async (id: string) => {
    if (!user) return;
    const res = await fetch(`/api/analyzer?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setErrors(["No se pudo eliminar la entrada — probá de nuevo."]);
      return;
    }
    setHistorial(prev => prev.filter(e => e.id !== id));
  };

  const clearHistorial = async () => {
    if (!user) return;
    const results = await Promise.all(historial.map(async e => ({
      entry: e,
      ok: await fetch(`/api/analyzer?id=${e.id}`, { method: "DELETE" })
        .then(r => r.ok)
        .catch(() => false),
    })));
    const failed = results.filter(r => !r.ok).map(r => r.entry);
    setHistorial(failed);
    if (failed.length > 0) {
      setErrors([`No se pudieron eliminar ${failed.length} entrada${failed.length > 1 ? "s" : ""} — probá de nuevo.`]);
    } else {
      setAnalysis(null);
      setErrors([]);
    }
  };

  const refresh = () => {
    if (historial.length > 0) runAnalysis(historial);
  };

  return { historial, analysis, isAnalyzing, errors, addFiles, removeEntry, clearHistorial, refresh };
};

// ─── Entradas del server ─────────────────────────────────────────────────────

interface RawEntry { id: string; fecha_archivo: string; fecha_subida: string; data: unknown }

/**
 * Lo que viene del server pasa por el MISMO schema que un archivo subido a
 * mano. Antes solo se validaban los archivos: lo cargado con "+ al Analizador"
 * entraba crudo, y el mismo día se leía distinto según por dónde hubiera
 * entrado. Una entrada ilegible se avisa, no se traga.
 */
const toEntry = (e: RawEntry, errors: string[]): HistorialEntry | null => {
  const parsed = DayStatsSchema.safeParse(e?.data);
  if (!parsed.success) {
    errors.push(`El día ${e?.fecha_archivo || "?"} del historial tiene un formato ilegible y no se analizó.`);
    return null;
  }
  return { id: e.id, data: parsed.data, fechaSubida: e.fecha_subida, fechaArchivo: e.fecha_archivo };
};

// ─── Motor de análisis ───────────────────────────────────────────────────────

export const performAnalysis = (entries: HistorialEntry[], todayKey: string): PerformanceAnalysis => {
  const sorted = [...entries].sort((a, b) => dayNumber(a.fechaArchivo) - dayNumber(b.fechaArchivo));

  const days        = sorted.map(e => e.data);
  const dailyScores = computeDailyScores(entries);
  const scores      = dailyScores.map(d => d.score);
  const promedioScore = scores.reduce((a, b) => a + b, 0) / scores.length;

  // Tiempo con el mismo criterio que la lista: tope y objetivo por separado.
  const tiempo = computeTimeStats(days);

  // Ponderada y recalculada desde las tareas, así los días viejos (exportados
  // sin ponderar) suman igual que los nuevos.
  const exitoTareas = Math.round(days.reduce((t, d) => t + dayCompletionRate(d), 0) / days.length);

  // La rutina del período: las tareas sin tiempo, la otra mitad del score.
  const r = routineOf(periodTasks(days));
  const rutina = { ...r, tasa: r.total > 0 ? Math.round((r.hechas / r.total) * 100) : null };
  const rutinaPorTarea = computeRoutineStats(days, todayKey);

  const diasProductivos   = scores.filter(s => s >= PRODUCTIVE_THRESHOLD).length;
  const diasNoProductivos = scores.length - diasProductivos;

  const { value: consistencia, descripcion: consistenciaDescripcion } = computeConsistency(scores);
  const tendencia    = computeTrend(dailyScores);
  const { rachaActual, rachaMaxima } = computeStreak(dailyScores, todayKey);
  const { stats: weekdayStats, mejorDia: mejorDiaSemana, peorDia: peorDiaSemana } = computeWeekdayStats(dailyScores);
  const { categorias, categoriaMasUsada, categoriaMejorTasa, categoriaPeorTasa } = computeCategoryStats(days);

  const score = computeAggregateScore(scores, consistencia, tendencia);
  const { nivel, tier, evaluacion } = scoreToNivel(score);

  const recomendaciones = generateRecommendations({
    tiempo, exitoTareas, promedioScore, consistencia, rutinaPorTarea,
    rachaActual, rachaMaxima, tendencia,
    categorias, categoriaMejorTasa, categoriaPeorTasa,
    mejorDiaSemana, peorDiaSemana, weekdayStats,
    totalDias: sorted.length, diasProductivos, diasNoProductivos,
  });

  const primerFecha = sorted[0].fechaArchivo;
  const ultimaFecha = sorted[sorted.length - 1].fechaArchivo;

  return {
    totalDias: sorted.length,
    periodo: primerFecha === ultimaFecha ? primerFecha : `${primerFecha} – ${ultimaFecha}`,
    cumplimientoPlan: tiempo.cumplimiento,
    tiempoTotalEstimado: tiempo.minutosFijados,
    tiempoTotalReal: tiempo.minutosHechos,
    exitoTareas, rutina, rutinaPorTarea, diasProductivos, diasNoProductivos,
    score, nivel, tier, evaluacion,
    consistencia, consistenciaDescripcion,
    rachaActual, rachaMaxima, tendencia,
    categorias, categoriaMasUsada, categoriaMejorTasa, categoriaPeorTasa,
    mejorDiaSemana, peorDiaSemana,
    dailyScores, recomendaciones,
  };
};

export { computeWeekdayStats };
