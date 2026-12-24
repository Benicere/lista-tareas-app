"use client";
/**
 * "Mis eventos" — la lista de lo que viene y el estado de los avisos push.
 *
 * Las dos cosas vivian en la seccion "Sumar Evento", que ya no existe. La
 * LISTA vive aca y no en el panel lateral a proposito: el panel es para lo que
 * se usa de reojo mientras se mira el calendario (buscar una fecha, la
 * leyenda), y repasar todo lo cargado es una pantalla de la que uno se ocupa.
 * Toma el centro, como cualquier cosa que pide atencion completa.
 *
 * Los AVISOS, en cambio, estan en los dos lados (`PushSettings`): son una
 * decision de este aparato, no de la cuenta, y el panel es donde uno busca lo
 * de este aparato. En mobile, ademas, quedaban a dos gestos y sin ninguna
 * pista de que existieran.
 *
 * La lista sigue siendo necesaria aunque este la grilla: un evento apagado NO
 * aparece en la agenda, asi que este es el unico lugar desde donde se vuelve a
 * prender. Sin esto, apagar la cursada seria un callejon sin salida.
 */
import React, { useMemo } from "react";
import { FaBell, FaTimes, FaRedo, FaToggleOn, FaToggleOff, FaPen, FaTrash } from "react-icons/fa";
import { AgendaEvent } from "../types";
import { nextOccurrence, repeatSummary } from "../utils/eventRecurrence";
import { remindBeforeOf } from "../utils/eventReminders";
import PushSettings from "./PushSettings";
import type { UsePush } from "../../../shared/hooks/usePushNotifications";
import { EventKindStyle, kindStyleIn } from "../utils/eventKinds";
import { toDateKey, fromDateKey, formatLongDate, formatRange, DAY_LABELS } from "../utils/eventTime";

/** Cuantos eventos entran en la lista. Mas que esto es un scroll infinito. */
const MAX_UPCOMING = 30;

interface Props {
  events: AgendaEvent[];
  kinds: EventKindStyle[];
  onClose: () => void;
  onEdit: (event: AgendaEvent) => void;
  onRemove: (id: string) => void;
  onToggleActive: (id: string) => void;
  /** Lleva la agenda a la fecha de esa aparicion y cierra. */
  onGoToDate: (dateKey: string) => void;
  /** El estado de los avisos, compartido con el panel de la agenda. */
  push: UsePush;
}

const EventsOverviewModal: React.FC<Props> = ({
  events, kinds, onClose, onEdit, onRemove, onToggleActive, onGoToDate, push,
}) => {
  const today = toDateKey(new Date());

  /**
   * Los proximos eventos desde hoy.
   *
   * Un evento semanal se ordena por su PROXIMA aparicion, no por `date` (que es
   * cuando arranco la cursada y podria ser de hace meses). Los apagados van al
   * final: este es el unico lugar desde donde se vuelven a prender.
   */
  const upcoming = useMemo(() => {
    const withNext = events.map((e) => ({ event: e, next: nextOccurrence(e, today) }));
    const live = withNext
      .filter((x) => x.next !== null)
      .sort((a, b) =>
        a.next === b.next
          ? a.event.startMinutes - b.event.startMinutes
          : (a.next as string).localeCompare(b.next as string)
      );
    const paused = withNext
      .filter((x) => x.next === null && x.event.repeat === "weekly" && x.event.active === false)
      .sort((a, b) => a.event.title.localeCompare(b.event.title, "es"));
    return [...live, ...paused].slice(0, MAX_UPCOMING);
  }, [events, today]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={onClose}
      role="presentation"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="q-card w-full max-w-lg my-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Mis eventos"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b"
          style={{ borderColor: "var(--border-default)" }}>
          <h2 className="q-title">Mis eventos</h2>
          <button type="button" onClick={onClose} className="q-icon-btn" aria-label="Cerrar">
            <FaTimes size={15} />
          </button>
        </div>

        <div className="px-5 sm:px-6 py-5 space-y-6 max-h-[calc(100vh-10rem)] overflow-y-auto">
          {/* ── Próximos eventos ───────────────────────────────────────── */}
          <section>
            <h3 className="q-eyebrow mb-3">Próximos</h3>
            {upcoming.length === 0 ? (
              <p className="q-body">No tenés eventos cargados de acá en adelante.</p>
            ) : (
              <ul className="space-y-1.5">
                {upcoming.map(({ event: ev, next }) => {
                  const style = kindStyleIn(kinds, ev.kind);
                  // La fecha que se muestra es la de la PRÓXIMA aparición; un
                  // apagado no tiene, así que cae en su fecha de origen.
                  const shown = next ?? ev.date;
                  const d = fromDateKey(shown);
                  const weekly = ev.repeat === "weekly";
                  const off = weekly && ev.active === false;
                  return (
                    <li key={ev.id} className="q-item" style={{ gap: 12, opacity: off ? 0.55 : 1 }}>
                      <button
                        type="button"
                        onClick={() => onGoToDate(shown)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left bg-transparent border-none cursor-pointer p-0"
                        title={off ? "Repetición apagada" : "Ver en la agenda"}
                      >
                        <span className="rounded-full flex-none"
                          style={{ width: 8, height: 8, background: style.color }} />
                        <span className="min-w-0">
                          <span className="q-label-bold flex items-center gap-1.5">
                            <span className="truncate">{ev.title}</span>
                            {weekly && (
                              <FaRedo size={9} style={{ color: off ? "var(--text-tertiary)" : "var(--accent)", flex: "none" }} />
                            )}
                            {remindBeforeOf(ev) > 0 && (
                              <FaBell size={9} style={{ color: "var(--text-tertiary)", flex: "none" }} />
                            )}
                          </span>
                          <span className="q-meta">
                            {off
                              ? `${repeatSummary(ev, DAY_LABELS)} · apagado`
                              : `${d ? formatLongDate(d) : shown} · ${formatRange(ev.startMinutes, ev.duration)}`}
                          </span>
                        </span>
                      </button>
                      <span className="flex items-center gap-0.5 flex-none">
                        {/* El on/off solo en los que repiten: apagar uno puntual
                            lo volvería invisible sin motivo. */}
                        {weekly && (
                          <button type="button" className="q-icon-btn"
                            onClick={() => onToggleActive(ev.id)}
                            title={off ? "Prender la repetición" : "Apagar la repetición (no se borra)"}
                            aria-pressed={!off}>
                            {off ? <FaToggleOff size={14} /> : <FaToggleOn size={14} style={{ color: "var(--accent)" }} />}
                          </button>
                        )}
                        <button type="button" className="q-icon-btn" onClick={() => onEdit(ev)} title="Editar">
                          <FaPen size={11} />
                        </button>
                        <button type="button" className="q-icon-btn" onClick={() => onRemove(ev.id)}
                          title={weekly ? "Eliminar (borra todas las repeticiones)" : "Eliminar"}>
                          <FaTrash size={11} />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* ── Avisos en este aparato ─────────────────────────────────── */}
          <PushSettings push={push} />

          <div className="space-y-1.5">
            <p className="q-meta flex items-center gap-1.5">
              <FaTimes size={10} style={{ opacity: 0.5 }} />
              Un evento no puede cruzar la medianoche: si dura hasta el otro día, cargá dos.
            </p>
            <p className="q-meta flex items-center gap-1.5">
              <FaRedo size={9} style={{ opacity: 0.5 }} />
              Los que se repiten se guardan una sola vez: editarlos o apagarlos cambia
              todas las semanas de una.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EventsOverviewModal;
