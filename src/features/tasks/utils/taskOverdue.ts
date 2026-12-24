import { Task } from "../types";
import { isDateOverdue } from "../../../shared/lib/dates";

/** Una tarea esta vencida si tiene fecha y la fecha es anterior a hoy. */
export const isTaskOverdue = (task: Task): boolean => isDateOverdue(task.dueDate);
