import { HistorialEntry } from "../types";
import { computeDailyScore } from "./computeScore";
import { dayNumber, parseFecha, toDayKey } from "./dayKey";

/**
 * Todo el historial en UN archivo, pensado para que lo lea una IA. Por eso
 * lleva la explicación de los campos adentro: sin ella, `modoTiempo` o un
 * 20 de 90 se leen al revés (ver CLAUDE.md, invariante 10quindecies).
 *
 * El score de cada día va calculado con la MISMA función que el gráfico, para
 * que la IA y el Analizador hablen del mismo número. Los datos de cada día van
 * tal cual se guardaron: es una copia, no una reinterpretación.
 *
 * `generadoEn` entra como dato, igual que la fecha de hoy en el resto del
 * Analizador.
 */
export const buildHistoryExport = (historial: HistorialEntry[], generadoEn: Date) => {
  const dias = [...historial]
    .sort((a, b) => dayNumber(a.fechaArchivo) - dayNumber(b.fechaArchivo))
    .map(({ fechaArchivo, data }) => ({
      ...data,
      fecha: toDayKey(fechaArchivo) ?? fechaArchivo,
      diaSemana: parseFecha(fechaArchivo).toLocaleDateString("es-ES", { weekday: "long" }),
      score: computeDailyScore(data),
    }));

  return {
    acercaDe:
      "Historial de productividad de una persona, exportado de su lista de tareas. " +
      "Cada elemento de `dias` es un día del calendario con las tareas que tenía en la lista de Hoy.",
    generadoEn: generadoEn.toISOString(),
    periodo: {
      desde: dias[0]?.fecha ?? null,
      hasta: dias[dias.length - 1]?.fecha ?? null,
      diasCargados: dias.length,
    },
    comoLeerlo: {
      dias: "Ordenados del más viejo al más nuevo. Puede haber huecos: un día sin cargar no es un día sin hacer nada.",
      score:
        "0 a 100. Promedio en partes iguales de TIEMPO (en las tareas con tiempo, minutos hechos sobre " +
        "minutos planeados) y RUTINA (en las tareas sin tiempo, tildadas sobre total). Si el día no tiene " +
        "una de las dos partes, el score es la otra. 50 o más cuenta como día productivo.",
      tiempoEstimado: "Minutos planeados. 0 = la tarea no tiene tiempo (es rutina).",
      tiempoReal: "Minutos que realmente llevó.",
      modoTiempo:
        "\"limit\" = TOPE (que no lleve más de X: terminar antes está bien). " +
        "\"target\" = OBJETIVO (hacer X minutos: hacer menos es quedarse corto). " +
        "El mismo 20 de 90 es un éxito en un tope y un incumplimiento en un objetivo.",
      cumplimiento:
        "Solo en tareas con tiempo: 0, 0.25, 0.5, 0.75 o 1 según cuánto se cumplió, ya leído con su modo. " +
        "1 solo si se llegó de verdad. null = sin tiempo.",
      completada: "La persona la tildó.",
      fallida: "La persona la marcó como fallida a mano. Nada la marca sola.",
      resumen: "Totales del día tal como se exportaron. Para conclusiones, mejor recalcular desde `tareasDetalladas`.",
    },
    dias,
  };
};
