/**
 * Helpers para clases CSS condicionales.
 *
 * Pensado para reemplazar de forma incremental los ternarios
 *   darkMode ? "bg-slate-X" : "bg-gray-X"
 * sin tener que migrar todos a tokens de theme.ts de golpe.
 */

/** Une clases ignorando falsy. */
export const cn = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(" ");

/** Devuelve `dark` si darkMode es true, si no `light`. */
export const dl = (darkMode: boolean, light: string, dark: string): string =>
  darkMode ? dark : light;

/**
 * Builder fluido para cuando hay varios pares dark/light en la misma cadena:
 *   cls(darkMode)
 *     .add("p-4 rounded-lg")
 *     .dl("bg-white", "bg-slate-800")
 *     .dl("text-gray-900", "text-white")
 *     .build()
 */
export const cls = (darkMode: boolean) => {
  const parts: string[] = [];
  const api = {
    add(s: string) { parts.push(s); return api; },
    dl(light: string, dark: string) { parts.push(darkMode ? dark : light); return api; },
    when(cond: boolean, s: string) { if (cond) parts.push(s); return api; },
    build() { return parts.filter(Boolean).join(" "); },
  };
  return api;
};
