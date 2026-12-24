import { DayStats, CategoryStats } from "../types";
import { completionWeightOf } from "../../tasks/utils/taskTimeGoal";
import { detailToTask } from "./computeScore";

/**
 * Fix bug #5: antes "categoría más productiva" medía volumen (cantidad de tareas),
 * no productividad. Si tenías 10 tareas de Trabajo y 2 de Salud, Trabajo ganaba
 * aunque completaras 0/10 de Trabajo y 2/2 de Salud.
 *
 * Ahora se separan dos métricas distintas:
 * - "Más usada": la que tiene más tareas registradas (dato neutro, sin juicio)
 * - "Mejor tasa": la que tiene mayor % de completion (eso sí es productividad)
 * - "Peor tasa": la que tiene menor % de completion con al menos 3 tareas (relevante)
 *
 * Las completadas se cuentan PONDERADAS, como en el resto de la app: una meta
 * de estudio hecha a medias suma su fracción. Antes acá contaba entera y el
 * "éxito" de la misma tarea era distinto según qué tarjeta lo mirara.
 */
export const computeCategoryStats = (
  days: DayStats[]
): {
  categorias: CategoryStats[];
  categoriaMasUsada: string;
  categoriaMejorTasa: string;
  categoriaPeorTasa: string;
} => {
  const buckets: Record<string, { total: number; completadas: number }> = {};

  for (const day of days) {
    for (const task of day.tareasDetalladas) {
      const cat = task.categoria?.trim() || "Sin categoría";
      if (!buckets[cat]) buckets[cat] = { total: 0, completadas: 0 };
      buckets[cat].total++;
      buckets[cat].completadas += completionWeightOf(detailToTask(task));
    }
  }

  const categorias: CategoryStats[] = Object.entries(buckets)
    .map(([categoria, { total, completadas }]) => ({
      categoria,
      tareasTotal: total,
      tareasCompletadas: Math.round(completadas * 100) / 100,
      tasaCompletion: total > 0 ? Math.round((completadas / total) * 100) : 0,
    }))
    .sort((a, b) => b.tareasTotal - a.tareasTotal);

  if (categorias.length === 0) {
    return {
      categorias,
      categoriaMasUsada: "N/A",
      categoriaMejorTasa: "N/A",
      categoriaPeorTasa: "N/A",
    };
  }

  const categoriaMasUsada = categorias[0].categoria;

  // Para tasa: solo considerar categorías con al menos 3 tareas (evita outliers)
  const conDatosSuficientes = categorias.filter((c) => c.tareasTotal >= 3);

  if (conDatosSuficientes.length === 0) {
    return { categorias, categoriaMasUsada, categoriaMejorTasa: "N/A", categoriaPeorTasa: "N/A" };
  }

  const byTasa = [...conDatosSuficientes].sort((a, b) => b.tasaCompletion - a.tasaCompletion);

  return {
    categorias,
    categoriaMasUsada,
    categoriaMejorTasa: byTasa[0].categoria,
    categoriaPeorTasa: byTasa[byTasa.length - 1].categoria,
  };
};
