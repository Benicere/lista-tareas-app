/**
 * Fix bug #3: antes usaba desviacion * 2 (número mágico sin base estadística).
 * Ahora usa el Coeficiente de Variación (CV = desvío_estándar / media).
 *
 * CV = 0 → perfectamente consistente (mismos resultados todos los días).
 * CV alto → muy variable (días buenos y días malos alternados).
 *
 * Convertimos a escala 0-100: consistencia = max(0, 100 - CV * 100).
 * Clampeado: si CV >= 1 (desvío tan grande como la media), consistencia = 0.
 */
export const computeConsistency = (
  scores: number[]
): { value: number | null; descripcion: string } => {
  if (scores.length < 2) {
    return { value: null, descripcion: "Se necesitan al menos 2 días" };
  }

  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;

  if (mean === 0) {
    return { value: 0, descripcion: "Sin actividad registrada" };
  }

  const variance =
    scores.reduce((acc, s) => acc + Math.pow(s - mean, 2), 0) / scores.length;
  const std = Math.sqrt(variance);
  const cv = std / mean; // coeficiente de variación

  const value = Math.round(Math.max(0, 100 - cv * 100));

  const descripcion = buildDescripcion(value, mean);

  return { value, descripcion };
};

const buildDescripcion = (consistencia: number, mean: number): string => {
  const nivel =
    consistencia >= 85 ? "Muy estable" :
    consistencia >= 65 ? "Estable" :
    consistencia >= 45 ? "Irregular" :
    "Muy irregular";

  const rendimiento =
    mean >= 70 ? "en rendimiento alto" :
    mean >= 45 ? "en rendimiento medio" :
    "en rendimiento bajo";

  return `${nivel} ${rendimiento}`;
};
