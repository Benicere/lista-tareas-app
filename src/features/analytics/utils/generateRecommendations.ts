import { CategoryStats, RoutineTaskStats, Trend, WeekdayStats } from "../types";
import { TimeStats } from "./computeTimeStats";
import { ROUTINE_MISS_ALERT } from "./computeRoutineStats";

/**
 * Reglas que producen insights solo si el dato los respalda.
 * Nunca inventan: si no hay patrón claro, no aparecen.
 */

interface RecommendationInput {
  /** Tiempo del período, con topes y objetivos separados. */
  tiempo: TimeStats;
  exitoTareas: number;
  /** Media de los scores diarios (sin ajustes). */
  promedioScore: number;
  consistencia: number | null;
  /** Tareas de rutina del período, con sus faltas seguidas. */
  rutinaPorTarea?: RoutineTaskStats[];
  rachaActual: number;
  rachaMaxima: number;
  tendencia: Trend;
  categorias: CategoryStats[];
  categoriaMejorTasa: string;
  categoriaPeorTasa: string;
  mejorDiaSemana?: string;
  peorDiaSemana?: string;
  weekdayStats?: WeekdayStats[];
  totalDias: number;
  diasProductivos: number;
  diasNoProductivos: number;
}

// Mínimo de tareas para opinar sobre topes u objetivos. Por debajo, el
// porcentaje sale de tan pocas tareas que sería ruido — mismo principio que
// los umbrales de muestra del resto del analizador.
const MIN_TAREAS_CON_TIEMPO = 5;

/** "los viernes", "los domingos": de lunes a viernes el plural no cambia,
 *  sábado y domingo suman la s. Antes se le pegaba una s a todos ("viernes"). */
export const weekdayPlural = (dia: string): string => (dia.endsWith("s") ? dia : `${dia}s`);

export const generateRecommendations = (input: RecommendationInput): string[] => {
  const recs: string[] = [];
  const {
    tiempo, exitoTareas, promedioScore, consistencia, rutinaPorTarea = [],
    rachaActual, rachaMaxima, tendencia,
    categorias, categoriaMejorTasa, categoriaPeorTasa,
    mejorDiaSemana, peorDiaSemana, weekdayStats,
    totalDias, diasProductivos, diasNoProductivos,
  } = input;

  // 1. Tiempo, con topes y objetivos POR SEPARADO. Antes comparaba un
  // cumplimiento simétrico (que castiga pasarse y quedarse corto por igual)
  // contra la tasa de tareas, y siempre concluía "te sobra tiempo, achicá las
  // estimaciones" — aunque te hubieras pasado. Separados, cada consejo sabe
  // para qué lado va.
  const { topes, objetivos } = tiempo;
  if (topes.total >= MIN_TAREAS_CON_TIEMPO && topes.excedidos / topes.total >= 0.4) {
    recs.push(
      `Te pasaste del tope en ${topes.excedidos} de ${topes.total} tareas con tope. ` +
      `O el tope es corto para lo que llevan, o se te alargan: probá partirlas o fijar el tope en lo que realmente tardás.`
    );
  }
  if (objetivos.total >= MIN_TAREAS_CON_TIEMPO && objetivos.promedio !== null && objetivos.promedio < 60) {
    recs.push(
      `Tus objetivos de tiempo se cumplen en promedio al ${objetivos.promedio}%. ` +
      `Si se repite, conviene proponerte menos y cumplirlo: un objetivo que nunca se alcanza deja de orientar.`
    );
  }

  // 1b. Rutina que se viene salteando. Un día sin ejercicio pasa; varios
  // seguidos deterioran, y eso no lo muestra ningún score diario. UN solo
  // mensaje aunque sean varias: si no, seis avisos casi iguales tapan al resto.
  const salteadas = rutinaPorTarea.filter(r => r.faltasSeguidas >= ROUTINE_MISS_ALERT);
  if (salteadas.length === 1) {
    const t = salteadas[0];
    recs.push(
      `Hace ${t.faltasSeguidas} días seguidos que no tildás "${t.nombre}". ` +
      `Es rutina: lo que no se nota en un día se acumula en varios.`
    );
  } else if (salteadas.length > 1) {
    const lista = salteadas.map(t => `"${t.nombre}" (${t.faltasSeguidas} días)`).join(", ");
    recs.push(
      `Venís salteando varias tareas de rutina: ${lista}. ` +
      `Lo que no se nota en un día se acumula en varios.`
    );
  }

  // 2. Categoría peor vs mejor (con datos suficientes)
  if (categoriaPeorTasa !== "N/A" && categoriaMejorTasa !== "N/A" && categoriaPeorTasa !== categoriaMejorTasa) {
    const peor = categorias.find(c => c.categoria === categoriaPeorTasa);
    const mejor = categorias.find(c => c.categoria === categoriaMejorTasa);
    if (peor && mejor && peor.tasaCompletion < 50 && mejor.tasaCompletion > 70) {
      recs.push(
        `"${peor.categoria}" tiene ${peor.tasaCompletion}% de completion vs ${mejor.tasaCompletion}% de "${mejor.categoria}". ` +
        `Revisá si esas tareas son demasiado grandes o poco definidas.`
      );
    }
  }

  // 3. Consistencia baja con promedio bueno. La consistencia es de los scores
  // diarios, así que el promedio que se compara es el de esos mismos scores
  // (antes citaba el cumplimiento de tiempo, que es otra cosa).
  if (consistencia !== null && consistencia < 55 && promedioScore >= 55) {
    recs.push(
      `Promedio bueno (${Math.round(promedioScore)}) pero muy irregular (consistencia ${consistencia}%). ` +
      `Tenés días muy buenos y muy malos — buscá qué cambia en los bajos.`
    );
  }

  // 4. Consistencia muy alta (felicitar)
  if (consistencia !== null && consistencia >= 80 && totalDias >= 5) {
    recs.push(`Consistencia alta (${consistencia}%) en ${totalDias} días. Mantenés un patrón estable de rendimiento.`);
  }

  // 5. Tendencia negativa con racha activa
  if (tendencia === "empeorando" && rachaActual >= 2) {
    recs.push(
      `Llevás ${rachaActual} días productivos seguidos, pero la tendencia general baja. ` +
      `Momento para consolidar hábitos antes de que se rompa la racha.`
    );
  }

  // 6. Mejora sostenida
  if (tendencia === "mejorando" && totalDias >= 5) {
    recs.push(`Mejorando consistentemente en los últimos ${totalDias} días. Seguí con lo que estás haciendo.`);
  }

  // 7. Racha máxima recientemente rota
  if (rachaActual === 0 && rachaMaxima >= 3 && totalDias >= 5) {
    recs.push(`Tu mejor racha fue de ${rachaMaxima} días productivos seguidos y ahora estás en 0 — un día bueno la vuelve a arrancar.`);
  }

  // 8. Bajo volumen de datos (preliminar)
  if (totalDias < 5) {
    recs.push(`Con ${totalDias} día${totalDias !== 1 ? "s" : ""} de datos el análisis es preliminar. Subí más para insights más precisos.`);
  }

  // 9. Pocos días productivos
  if (totalDias >= 5 && diasProductivos / totalDias < 0.3) {
    recs.push(
      `Solo ${diasProductivos} de ${totalDias} días superaron el umbral productivo. ` +
      `Considerá reducir la cantidad de tareas planeadas para que sean más alcanzables.`
    );
  }

  // 10. Mejor día de la semana (si hay datos por semana)
  if (mejorDiaSemana && peorDiaSemana && mejorDiaSemana !== "N/A" && peorDiaSemana !== "N/A" && mejorDiaSemana !== peorDiaSemana && totalDias >= 7) {
    const mejor = weekdayStats?.find(w => w.dia === mejorDiaSemana);
    const peor = weekdayStats?.find(w => w.dia === peorDiaSemana);
    if (mejor && peor && Math.abs(mejor.avgScore - peor.avgScore) >= 15) {
      const mejores = weekdayPlural(mejorDiaSemana);
      recs.push(
        `Tus ${mejores} rinden ${mejor.avgScore} en promedio vs ${peor.avgScore} los ${weekdayPlural(peorDiaSemana)}. ` +
        `Aprovechá los ${mejores} para tareas que requieren más foco.`
      );
    }
  }

  // 11. Categoría dominante (>50% del volumen)
  const totalTareas = categorias.reduce((a, c) => a + c.tareasTotal, 0);
  if (totalTareas >= 10) {
    const dominante = categorias.find(c => c.tareasTotal / totalTareas >= 0.5);
    if (dominante) {
      recs.push(
        `"${dominante.categoria}" concentra el ${Math.round((dominante.tareasTotal / totalTareas) * 100)}% de tus tareas. ` +
        `Pensá si esa proporción refleja realmente tus prioridades o si conviene rebalancear.`
      );
    }
  }

  // 12. Balance días positivo vs negativo
  if (totalDias >= 7 && diasNoProductivos > diasProductivos) {
    recs.push(
      `Tenés más días no productivos (${diasNoProductivos}) que productivos (${diasProductivos}). ` +
      `Antes de cambiar la estrategia, fijate si las metas diarias son alcanzables.`
    );
  }

  // Fallback positivo. Si hay tiempo para juzgar, exigimos que también esté
  // bien; si no, nos basamos solo en la tasa (no se castiga lo no medido).
  const hayDatosDeTiempo = tiempo.tareasConTiempo >= MIN_TAREAS_CON_TIEMPO && tiempo.cumplimiento !== null;
  const fallbackOk = hayDatosDeTiempo
    ? (tiempo.cumplimiento as number) >= 70 && exitoTareas >= 70
    : exitoTareas >= 70;
  if (recs.length === 0 && fallbackOk) {
    recs.push("Rendimiento sólido y consistente. No hay patrones problemáticos en los datos.");
  }

  return recs;
};
