import { useTaskContext } from "../../app/context/TaskContext";
import { getTheme, ThemeTokens } from "../ui/theme";

/**
 * Hook conveniente para obtener los tokens del tema actual.
 * Usa el darkMode del TaskContext (compat con el sistema actual).
 */
export const useTheme = (): ThemeTokens => {
  const { darkMode } = useTaskContext();
  return getTheme(darkMode);
};
