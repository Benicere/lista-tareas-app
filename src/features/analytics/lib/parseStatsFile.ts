import { DayStats, DayStatsSchema } from "../types";

export type ParseResult =
  | { ok: true; data: DayStats }
  | { ok: false; message: string };

/**
 * Fix bug #9: antes se hacía JSON.parse directo y se asumía la forma correcta.
 * Si el archivo tenía campos faltantes o tipos incorrectos, los errores aparecían
 * lejos del punto de carga (crashes en el medio del análisis).
 *
 * Ahora valida con el Zod schema. Si el archivo es inválido, devuelve un mensaje
 * claro en lugar de tirar al medio del análisis.
 */
export const parseStatsFile = (content: string, filename: string): ParseResult => {
  let raw: unknown;

  try {
    raw = JSON.parse(content);
  } catch {
    return { ok: false, message: `"${filename}" no es un JSON válido.` };
  }

  const result = DayStatsSchema.safeParse(raw);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join(".") ?? "";
    return {
      ok: false,
      message: `"${filename}": campo "${path}" inválido — ${firstIssue?.message ?? "formato incorrecto"}.`,
    };
  }

  return { ok: true, data: result.data };
};
