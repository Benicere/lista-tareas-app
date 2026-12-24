import { format, parse, isValid } from "date-fns";

/**
 * Formato canonico de fecha para tareas: dd/MM/yyyy.
 * Centralizado para evitar parsing duplicado en TaskContext y Task.tsx.
 */
export const TASK_DATE_FORMAT = "dd/MM/yyyy";

/** Convierte un string "dd/MM/yyyy" a Date. Devuelve null si invalido. */
export const parseTaskDate = (dateStr: string | null | undefined): Date | null => {
  if (!dateStr) return null;
  try {
    const parsed = parse(dateStr, TASK_DATE_FORMAT, new Date());
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** Formatea una Date al formato canonico "dd/MM/yyyy". */
export const formatTaskDate = (date: Date | null | undefined): string => {
  if (!date || !isValid(date)) return "";
  return format(date, TASK_DATE_FORMAT);
};

/** True si la fecha (en formato canonico) es anterior a hoy. */
export const isDateOverdue = (dateStr: string | null | undefined): boolean => {
  const due = parseTaskDate(dateStr);
  if (!due) return false;
  const today = new Date();
  due.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return due < today;
};

/** Convierte "dd/MM/yyyy" -> "yyyy-MM-dd" (input[type=date]). */
export const taskDateToInputValue = (dateStr: string | null | undefined): string => {
  const d = parseTaskDate(dateStr);
  if (!d) return "";
  return format(d, "yyyy-MM-dd");
};

/** Convierte "yyyy-MM-dd" -> "dd/MM/yyyy". */
export const inputValueToTaskDate = (inputStr: string): string => {
  if (!inputStr) return "";
  try {
    const parsed = parse(inputStr, "yyyy-MM-dd", new Date());
    return isValid(parsed) ? format(parsed, TASK_DATE_FORMAT) : "";
  } catch {
    return "";
  }
};
