/**
 * Sistema de tema centralizado.
 *
 * Antes: 193 ternarios `darkMode ? "..." : "..."` repartidos por toda la app.
 * Ahora: definiciones unicas, importadas donde haga falta.
 *
 * Uso recomendado:
 *   const t = useTheme();
 *   <div className={t.surface.base}>...</div>
 */

export type ThemeMode = "light" | "dark";

export interface ThemeTokens {
  // superficies
  surface: {
    base: string;        // fondo de la pagina
    panel: string;       // tarjetas / paneles
    panelMuted: string;  // paneles secundarios
    inset: string;       // inputs, hover sutil
  };
  // texto
  text: {
    primary: string;
    secondary: string;
    muted: string;
  };
  // bordes
  border: {
    base: string;
    strong: string;
  };
  // botones
  button: {
    primary: string;
    primaryHover: string;
    secondary: string;
    secondaryHover: string;
    ghost: string;
    ghostHover: string;
  };
  // estados de fila/seleccion
  row: {
    hover: string;
    selected: string;
  };
}

const light: ThemeTokens = {
  surface: {
    base: "bg-gray-100 text-gray-900",
    panel: "bg-white",
    panelMuted: "bg-gray-50",
    inset: "bg-gray-100",
  },
  text: {
    primary: "text-gray-900",
    secondary: "text-gray-700",
    muted: "text-gray-500",
  },
  border: {
    base: "border-gray-200",
    strong: "border-gray-300",
  },
  button: {
    primary: "bg-blue-600 text-white",
    primaryHover: "hover:bg-blue-700",
    secondary: "bg-gray-200 text-gray-800",
    secondaryHover: "hover:bg-gray-300",
    ghost: "text-gray-600",
    ghostHover: "hover:bg-gray-100",
  },
  row: {
    hover: "hover:bg-gray-50",
    selected: "bg-blue-50",
  },
};

const dark: ThemeTokens = {
  surface: {
    base: "bg-slate-900 text-white",
    panel: "bg-slate-800",
    panelMuted: "bg-slate-850",
    inset: "bg-slate-700",
  },
  text: {
    primary: "text-white",
    secondary: "text-gray-200",
    muted: "text-gray-400",
  },
  border: {
    base: "border-slate-700",
    strong: "border-slate-600",
  },
  button: {
    primary: "bg-blue-600 text-white",
    primaryHover: "hover:bg-blue-700",
    secondary: "bg-slate-700 text-gray-200",
    secondaryHover: "hover:bg-slate-600",
    ghost: "text-gray-300",
    ghostHover: "hover:bg-slate-800",
  },
  row: {
    hover: "hover:bg-slate-800",
    selected: "bg-slate-700",
  },
};

export const themes: Record<ThemeMode, ThemeTokens> = { light, dark };

export const getTheme = (mode: ThemeMode | boolean): ThemeTokens => {
  const m: ThemeMode = typeof mode === "boolean" ? (mode ? "dark" : "light") : mode;
  return themes[m];
};
