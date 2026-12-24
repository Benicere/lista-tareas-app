import { Dispatch, SetStateAction, useMemo } from "react";
import { AgendaEvent, NewEventInput } from "./types";
import { generateTaskId } from "../tasks/utils/taskId";
import { clampToDay, isValidDateKey } from "./utils/eventTime";
import { coerceKindId } from "./utils/eventKinds";
import { repeatEveryOf } from "./utils/eventRecurrence";
import { remindBeforeOf } from "./utils/eventReminders";

const now = (): string => new Date().toISOString();

/**
 * `repeatUntil` solo vale si es una fecha valida y NO es anterior al inicio:
 * un corte antes del arranque dejaria un evento que no aparece nunca y sin
 * explicacion visible en la grilla. Ante la duda, sin corte.
 */
const normalizeUntil = (until: unknown, date: string): string => {
  const value = typeof until === "string" ? until.trim() : "";
  if (!value || !isValidDateKey(value) || value < date) return "";
  return value;
};

/**
 * Encapsula las operaciones de eventos de la agenda.
 * Solo depende de [setEvents]; no toca tareas, checklists ni UI.
 *
 * El clamp se aplica en el alta y en la edición: un evento con duración que
 * cruzaría medianoche se recorta al final del día en vez de desbordar la
 * columna. El server hace lo mismo por su cuenta (no confía en el cliente).
 */
export const useEventsOps = (setEvents: Dispatch<SetStateAction<AgendaEvent[]>>) =>
  useMemo(
    () => ({
      addEvent: (input: NewEventInput): void => {
        const title = input.title.trim();
        if (!title || !input.date) return;
        const { startMinutes, duration } = clampToDay(input.startMinutes, input.duration);
        const repeat = input.repeat === "weekly" ? "weekly" : "none";
        const stamp = now();
        setEvents((prev) => [
          ...prev,
          {
            id: generateTaskId(),
            title,
            date: input.date,
            startMinutes,
            duration,
            // El tipo lo elige el formulario entre los del usuario. Acá sólo
            // se sanea el largo: no hay lista contra la que validar, y un tipo
            // desconocido se dibuja con el primero (utils/eventKinds.ts).
            kind: coerceKindId(input.kind),
            notes: input.notes?.trim() ?? "",
            repeat,
            repeatEvery: repeat === "weekly" ? repeatEveryOf({ repeatEvery: input.repeatEvery }) : 1,
            repeatUntil: repeat === "weekly" ? normalizeUntil(input.repeatUntil, input.date) : "",
            active: true,
            remindBefore: remindBeforeOf({ remindBefore: input.remindBefore }),
            createdAt: stamp,
            updatedAt: stamp,
          },
        ]);
      },

      updateEvent: (id: string, updates: Partial<AgendaEvent>): void => {
        setEvents((prev) =>
          prev.map((e) => {
            if (e.id !== id) return e;
            const merged = { ...e, ...updates };
            const { startMinutes, duration } = clampToDay(merged.startMinutes, merged.duration);
            const repeat = merged.repeat === "weekly" ? "weekly" : "none";
            return {
              ...merged,
              startMinutes,
              duration,
              repeat,
              // Dejar de repetir limpia el ciclo y el corte: si no, un evento
              // que vuelve a ser semanal heredaria en silencio un `repeatEvery`
              // o un `repeatUntil` viejo.
              repeatEvery: repeat === "weekly" ? repeatEveryOf(merged) : 1,
              repeatUntil: repeat === "weekly" ? normalizeUntil(merged.repeatUntil, merged.date) : "",
              active: merged.active !== false,
              remindBefore: remindBeforeOf(merged),
              updatedAt: now(),
            };
          })
        );
      },

      /**
       * Interruptor on/off de la repeticion. Apagar NO borra: el evento
       * conserva horario, notas y fechas, y vuelve a la agenda tal cual estaba
       * cuando se prende de nuevo (la cursada del cuatrimestre que viene).
       */
      toggleEventActive: (id: string): void => {
        setEvents((prev) =>
          prev.map((e) =>
            e.id === id ? { ...e, active: e.active === false, updatedAt: now() } : e
          )
        );
      },

      removeEvent: (id: string): void => {
        setEvents((prev) => prev.filter((e) => e.id !== id));
      },
    }),
    [setEvents]
  );
