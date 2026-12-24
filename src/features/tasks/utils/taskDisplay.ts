import { format, isToday } from "date-fns";
import { es } from "date-fns/locale";
import { Priority } from "../types";
import { parseTaskDate } from "../../../shared/lib/dates";

/** Color/etiqueta para badge de prioridad. */
export const getPriorityColor = (priority: Priority): string => {
  switch (priority) {
    case "critica": return "bg-violet-600 text-white";
    case "alta":    return "bg-red-500 text-white";
    case "media":   return "bg-yellow-500 text-white";
    case "baja":    return "bg-green-500 text-white";
  }
};

export const getPriorityText = (priority: Priority): string =>
  priority.charAt(0).toUpperCase() + priority.slice(1);

export interface DueDateStatus {
  text: string;
  color: string;
}

/** Resume el estado visual de la fecha limite (Hoy / Vencido / "5 mar"). */
export const getDueDateStatus = (
  dueDate: string | null | undefined,
  darkMode: boolean
): DueDateStatus | null => {
  const parsed = parseTaskDate(dueDate);
  if (!parsed) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (isToday(parsed)) return { text: "Hoy", color: "text-amber-500" };
  if (parsed < today) return { text: "Vencido", color: "text-red-500" };

  return {
    text: format(parsed, "d MMM", { locale: es }),
    color: darkMode ? "text-gray-300" : "text-gray-600",
  };
};

/** Formato verbose para tooltip / detalles ("dd 'de' MMMM yyyy"). */
export const formatDateVerbose = (dateString: string): string => {
  const parsed = parseTaskDate(dateString);
  if (!parsed) return dateString;
  return format(parsed, "dd 'de' MMMM yyyy", { locale: es });
};

/** Formatea minutos como "Xh Ym", "Xh", "Ym" o "Sin tiempo". */
export const formatMinutes = (minutes: number): string => {
  if (minutes === 0) return "Sin tiempo";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
};
