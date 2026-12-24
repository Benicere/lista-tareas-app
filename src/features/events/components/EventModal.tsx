"use client";
/**
 * El modal de crear/editar un evento — reemplaza a la seccion "Sumar Evento".
 *
 * Por que un modal y no una seccion: cargar un evento es una accion que
 * empieza EN la agenda ("quiero algo el martes a las 4") y tiene que terminar
 * ahi. Con la seccion aparte habia que salir del calendario, escribir la fecha
 * y la hora a mano, guardar y volver a buscar la semana para confirmar que
 * quedo bien. Abriendo desde la franja, la fecha y la hora ya vienen puestas
 * por donde se toco, que es la mitad del formulario resuelta por el gesto.
 *
 * Trae TODO lo que tenia el formulario viejo: titulo, fecha, horario, tipo,
 * repeticion (cada N semanas + hasta cuando), aviso push y notas. Nada quedo
 * detras de un "mas opciones".
 */
import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  FaRegClock, FaTrash, FaRedo, FaBell, FaBellSlash, FaTimes, FaToggleOff, FaToggleOn,
} from "react-icons/fa";
import { AgendaEvent, EventKind, NewEventInput } from "../types";
import { repeatSummary, repeatEveryOf, MAX_REPEAT_EVERY, expandEvent } from "../utils/eventRecurrence";
import { REMINDER_CHOICES, remindBeforeOf } from "../utils/eventReminders";
import type { UsePush } from "../../../shared/hooks/usePushNotifications";
import { useMediaQuery, NARROW_QUERY } from "../../../shared/hooks/useMediaQuery";
import { EventKindStyle, defaultKindId } from "../utils/eventKinds";
import {
  parseTime, formatTime, formatRange, formatDuration,
  toDateKey, fromDateKey, formatLongDate, isValidDateKey, addDays,
  DAY_LABELS, MINUTES_IN_DAY,
} from "../utils/eventTime";

/**
 * Los tres casos que se usan de verdad. El resto (cada 4, cada 6) entra por
 * "Otra" — un select con 52 opciones seria peor para los tres que importan.
 */
const REPEAT_PRESETS = [
  { value: 1, label: "Todas las semanas" },
  { value: 2, label: "Semana de por medio" },
  { value: 3, label: "Cada 3 semanas" },
];

export interface EventDraft {
  date: string;
  startMinutes: number;
  duration: number;
}

interface Props {
  /** El evento a editar, o un borrador (fecha+horario) para uno nuevo. */
  editing: AgendaEvent | null;
  draft: EventDraft | null;
  kinds: EventKindStyle[];
  onClose: () => void;
  onCreate: (input: NewEventInput) => void;
  onUpdate: (id: string, updates: Partial<AgendaEvent>) => void;
  onRemove: (id: string) => void;
  onToggleActive: (id: string) => void;
  /** El estado de los avisos, unico para toda la agenda. */
  push: UsePush;
}

const EventModal: React.FC<Props> = ({
  editing, draft, kinds, onClose, onCreate, onUpdate, onRemove, onToggleActive, push,
}) => {
  const isNarrow = useMediaQuery(NARROW_QUERY);
  const today = toDateKey(new Date());

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:00");
  const [kind, setKind] = useState<EventKind>("");
  const [notes, setNotes] = useState("");
  const [repeats, setRepeats] = useState(false);
  // String porque el input libre puede estar vacio mientras se escribe; se
  // sanea al enviar.
  const [repeatEvery, setRepeatEvery] = useState("1");
  const [repeatUntil, setRepeatUntil] = useState("");
  const [remindBefore, setRemindBefore] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Un evento que termina exactamente a medianoche vale 1440, y <input
  // type="time"> no puede representarlo: se muestra 23:59 y esto recuerda el
  // minuto que falta para no recortarlo sin que el usuario lo pida. Se limpia
  // en cuanto toca la hora de fin: ahi la intencion pasa a ser suya.
  const [endsAtMidnight, setEndsAtMidnight] = useState(false);

  const titleRef = useRef<HTMLInputElement>(null);

  /**
   * Carga el formulario cuando cambia lo que se esta editando.
   *
   * Depende del ID y no del objeto: `editing` es un elemento de un array que se
   * re-crea en cada sync, asi que comparar por referencia recargaria el form
   * (pisando lo que el usuario escribio) cada vez que llega un GET.
   */
  const editingId = editing?.id ?? null;
  const draftKey = draft ? `${draft.date}|${draft.startMinutes}|${draft.duration}` : null;

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setDate(editing.date);
      setStart(formatTime(editing.startMinutes));
      const endMinutes = Math.min(MINUTES_IN_DAY, editing.startMinutes + editing.duration);
      setEnd(formatTime(Math.min(MINUTES_IN_DAY - 1, endMinutes)));
      setEndsAtMidnight(endMinutes >= MINUTES_IN_DAY);
      setKind(editing.kind);
      setNotes(editing.notes ?? "");
      setRepeats(editing.repeat === "weekly");
      setRepeatEvery(editing.repeat === "weekly" ? String(repeatEveryOf(editing)) : "1");
      setRepeatUntil(editing.repeat === "weekly" ? editing.repeatUntil ?? "" : "");
      setRemindBefore(remindBeforeOf(editing));
    } else if (draft) {
      setTitle("");
      setDate(draft.date);
      setStart(formatTime(draft.startMinutes));
      const fin = Math.min(MINUTES_IN_DAY, draft.startMinutes + draft.duration);
      setEnd(formatTime(Math.min(MINUTES_IN_DAY - 1, fin)));
      setEndsAtMidnight(fin >= MINUTES_IN_DAY);
      setKind(defaultKindId(kinds));
      setNotes("");
      setRepeats(false);
      setRepeatEvery("1");
      setRepeatUntil("");
      setRemindBefore(0);
    }
    setError(null);
    // El foco al titulo: es el unico campo que el gesto no pudo completar.
    //
    // En mobile NO, a proposito: enfocar un input abre el teclado, que se come
    // media pantalla y tapa justo lo que uno viene a mirar — la fecha y la
    // hora que el toque acaba de poner, que es la mitad del formulario
    // resuelta por el gesto. El teclado sale cuando el usuario toca el titulo,
    // que es cuando lo pidio.
    if (!isNarrow) {
      const id = requestAnimationFrame(() => titleRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
    // `kinds` e `isNarrow` quedan afuera a proposito: recargarian el
    // formulario entero —pisando lo que el usuario escribio— cuando se edita
    // un tipo con el modal abierto o cuando cambia el ancho de la ventana.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, draftKey]);

  // Escape cierra. Va en captura para ganarle al handler de flechas de la
  // agenda, que si no navegaria de semana con el modal abierto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const startMin = parseTime(start);
  const endMin = endsAtMidnight ? MINUTES_IN_DAY : parseTime(end);

  // Vista previa de la duracion: el feedback que confirma que 13:17–16:49 se
  // entendio como 3h 32m y no como "de 13 a 17".
  const preview = useMemo(() => {
    if (startMin === null || endMin === null) return null;
    const duration = endMin - startMin;
    if (duration <= 0) return null;
    return `${formatRange(startMin, duration)} · ${formatDuration(duration)}`;
  }, [startMin, endMin]);

  const dateLabel = fromDateKey(date);
  const isPreset = REPEAT_PRESETS.some((p) => String(p.value) === repeatEvery);

  /**
   * Las proximas 3 fechas reales de la repeticion. Con "cada 3 semanas" el
   * numero solo no dice nada — ver las fechas si, y confirma antes de guardar
   * que la cuenta arranca donde se espera.
   *
   * Se calcula con el MISMO expandEvent que dibuja la agenda: si la
   * previsualizacion y la grilla no coinciden, es un bug de expansion y no dos
   * cuentas que se desincronizaron.
   */
  const { previewDates, repeatLabel } = useMemo(() => {
    const every = Number(repeatEvery);
    if (!repeats || !isValidDateKey(date) || !Number.isInteger(every) || every < 1) {
      return { previewDates: [] as string[], repeatLabel: "" };
    }
    const fake: AgendaEvent = {
      id: "preview", title: "", date, startMinutes: 0, duration: 60,
      kind, notes: "", repeat: "weekly", repeatEvery: every,
      repeatUntil, active: true, remindBefore: 0, createdAt: "", updatedAt: "",
    };
    const to = toDateKey(addDays(fromDateKey(date)!, every * 7 * 3 + 1));
    const occs = expandEvent(fake, date, to).slice(0, 3);
    return {
      previewDates: occs.map((o) => {
        const d = fromDateKey(o.date);
        return d ? `${d.getDate()}/${d.getMonth() + 1}` : o.date;
      }),
      repeatLabel: repeatSummary(fake, DAY_LABELS),
    };
  }, [repeats, repeatEvery, date, repeatUntil, kind]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return setError("Ponele un título al evento");
    if (!fromDateKey(date)) return setError("La fecha no es válida");
    if (startMin === null) return setError("La hora de inicio no es válida");
    if (endMin === null) return setError("La hora de fin no es válida");
    if (endMin <= startMin) {
      return setError("El evento tiene que terminar después de empezar (no cruza medianoche)");
    }

    const everyNum = Number(repeatEvery);
    if (repeats && (!Number.isInteger(everyNum) || everyNum < 1 || everyNum > MAX_REPEAT_EVERY)) {
      return setError(`La frecuencia tiene que ser un número entre 1 y ${MAX_REPEAT_EVERY} semanas`);
    }
    if (repeats && repeatUntil && !isValidDateKey(repeatUntil)) {
      return setError("La fecha de corte de la repetición no es válida");
    }
    if (repeats && repeatUntil && repeatUntil < date) {
      return setError("La repetición no puede terminar antes de empezar");
    }

    const payload = {
      title: cleanTitle,
      date,
      startMinutes: startMin,
      duration: endMin - startMin,
      kind,
      notes: notes.trim(),
      repeat: repeats ? ("weekly" as const) : ("none" as const),
      repeatEvery: repeats ? everyNum : 1,
      repeatUntil: repeats ? repeatUntil : "",
      remindBefore,
    };

    // `active` no se toca al editar: el on/off es del usuario y un evento
    // apagado que se edita tiene que seguir apagado.
    if (editing) onUpdate(editing.id, payload);
    else onCreate(payload);
    onClose();
  };

  const off = editing?.repeat === "weekly" && editing.active === false;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={onClose}
      role="presentation"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="q-card w-full max-w-lg my-auto"
        role="dialog"
        aria-modal="true"
        aria-label={editing ? "Editar evento" : "Nuevo evento"}
      >
        {/* Encabezado fijo: el cuerpo scrollea por dentro cuando el formulario
            es mas alto que la ventana (repeticion + aviso + notas abiertos). */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b"
          style={{ borderColor: "var(--border-default)" }}>
          <h2 className="q-title">{editing ? "Editar evento" : "Nuevo evento"}</h2>
          <button type="button" onClick={onClose} className="q-icon-btn" aria-label="Cerrar">
            <FaTimes size={15} />
          </button>
        </div>

        <div className="px-5 sm:px-6 py-5 space-y-5 max-h-[calc(100vh-13rem)] overflow-y-auto">
          <div>
            <label className="q-label block mb-1.5" htmlFor="ev-title">Título</label>
            <input
              id="ev-title"
              ref={titleRef}
              className="q-input"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setError(null); }}
              placeholder="Ej: Clase de Análisis Matemático"
              maxLength={300}
              autoComplete="off"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="q-label block mb-1.5" htmlFor="ev-date">Fecha</label>
              <input id="ev-date" type="date" className="q-input" value={date}
                onChange={(e) => { setDate(e.target.value); setError(null); }} />
            </div>
            <div>
              <label className="q-label block mb-1.5" htmlFor="ev-start">Empieza</label>
              <input id="ev-start" type="time" className="q-input" value={start}
                onChange={(e) => { setStart(e.target.value); setError(null); }} />
            </div>
            <div>
              <label className="q-label block mb-1.5" htmlFor="ev-end">Termina</label>
              <input id="ev-end" type="time" className="q-input" value={end}
                onChange={(e) => { setEnd(e.target.value); setEndsAtMidnight(false); setError(null); }} />
            </div>
          </div>

          {(preview || dateLabel) && (
            <p className="q-meta flex items-center gap-2">
              <FaRegClock size={12} style={{ color: "var(--text-muted)" }} />
              {dateLabel ? formatLongDate(dateLabel) : ""}{preview ? ` · ${preview}` : ""}
            </p>
          )}

          {/* ── Tipo ─────────────────────────────────────────────────────── */}
          <div>
            <span className="q-label block mb-2">Tipo</span>
            {kinds.length === 0 ? (
              <p className="q-meta">
                No tenés ningún tipo cargado. Se crean desde el panel de opciones de la agenda.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {kinds.map((k) => {
                  const active = kind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setKind(k.id)}
                      className="q-chip"
                      style={{
                        background: active ? k.soft : "var(--surface-muted)",
                        boxShadow: active ? `inset 0 0 0 1px ${k.color}` : "none",
                        color: active ? k.color : "var(--text-secondary)",
                        fontWeight: active ? 600 : 500,
                      }}
                    >
                      <span className="inline-block rounded-full"
                        style={{ width: 8, height: 8, background: k.color }} />
                      {k.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Repetición ───────────────────────────────────────────────── */}
          <div className="rounded-xl p-4" style={{ background: "var(--surface-muted)" }}>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={repeats}
                onChange={(e) => { setRepeats(e.target.checked); setError(null); }}
                style={{ marginTop: 3, width: 16, height: 16, accentColor: "var(--accent)" }}
              />
              <span className="min-w-0">
                <span className="q-label-bold flex items-center gap-1.5">
                  <FaRedo size={10} style={{ color: "var(--accent)" }} />
                  Se repite
                </span>
                <span className="q-meta block mt-0.5">
                  {dateLabel
                    ? `Queda fijo los ${DAY_LABELS[dateLabel.getDay()].toLowerCase()} a la misma hora. Se carga una sola vez.`
                    : "Queda fijo el mismo día de la semana, a la misma hora."}
                </span>
              </span>
            </label>

            {repeats && (
              <div className="mt-4 pl-7 space-y-4">
                <div>
                  <span className="q-label block mb-2">Cada cuánto</span>
                  <div className="flex flex-wrap gap-2">
                    {REPEAT_PRESETS.map((preset) => {
                      const active = repeatEvery === String(preset.value);
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => { setRepeatEvery(String(preset.value)); setError(null); }}
                          className="q-chip"
                          style={{
                            background: active ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "var(--surface-card)",
                            boxShadow: active ? "inset 0 0 0 1px var(--accent)" : "none",
                            color: active ? "var(--accent)" : "var(--text-secondary)",
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => { if (isPreset) { setRepeatEvery("4"); setError(null); } }}
                      className="q-chip"
                      style={{
                        background: !isPreset ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "var(--surface-card)",
                        boxShadow: !isPreset ? "inset 0 0 0 1px var(--accent)" : "none",
                        color: !isPreset ? "var(--accent)" : "var(--text-secondary)",
                        fontWeight: !isPreset ? 600 : 500,
                      }}
                    >
                      Otra
                    </button>
                  </div>

                  {!isPreset && (
                    <div className="flex items-center gap-2 mt-3">
                      <span className="q-meta">Cada</span>
                      <input
                        type="number" className="q-input" style={{ width: 84 }}
                        min={1} max={MAX_REPEAT_EVERY} value={repeatEvery}
                        onChange={(e) => { setRepeatEvery(e.target.value); setError(null); }}
                        aria-label="Cada cuántas semanas se repite"
                      />
                      <span className="q-meta">semanas</span>
                    </div>
                  )}

                  {previewDates.length > 0 && (
                    <p className="q-meta mt-2">
                      {repeatLabel}. Próximas: {previewDates.join(" · ")}
                      {previewDates.length >= 3 ? "…" : ""}
                    </p>
                  )}
                </div>

                <div>
                  <label className="q-label block mb-1.5" htmlFor="ev-until">Hasta cuándo (opcional)</label>
                  <input id="ev-until" type="date" className="q-input" value={repeatUntil} min={date}
                    onChange={(e) => { setRepeatUntil(e.target.value); setError(null); }} />
                  <p className="q-meta mt-1.5">
                    {repeatUntil
                      ? `Última semana: ${fromDateKey(repeatUntil) ? formatLongDate(fromDateKey(repeatUntil)!) : repeatUntil}.`
                      : "Vacío = se repite sin fecha de corte. Igual lo podés apagar cuando quieras."}
                  </p>
                </div>

                {/* El on/off vive acá además del detalle: apagar la cursada es
                    algo que se hace mirando el evento, no buscándolo aparte. */}
                {editing && (
                  <button
                    type="button"
                    onClick={() => { onToggleActive(editing.id); onClose(); }}
                    className="flex items-center gap-2 q-meta bg-transparent border-none cursor-pointer p-0"
                    style={{ color: "var(--accent)" }}
                  >
                    {off ? <FaToggleOff size={14} /> : <FaToggleOn size={14} />}
                    {off ? "Prender la repetición" : "Apagar la repetición (no se borra)"}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ── Aviso ────────────────────────────────────────────────────── */}
          <div className="rounded-xl p-4" style={{ background: "var(--surface-muted)" }}>
            <span className="q-label flex items-center gap-1.5 mb-2">
              {remindBefore > 0
                ? <FaBell size={10} style={{ color: "var(--accent)" }} />
                : <FaBellSlash size={10} style={{ color: "var(--text-tertiary)" }} />}
              Avisarme antes
            </span>
            <div className="flex flex-wrap gap-2">
              {REMINDER_CHOICES.map((c) => {
                const active = remindBefore === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setRemindBefore(c.value)}
                    className="q-chip"
                    style={{
                      background: active ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "var(--surface-card)",
                      boxShadow: active ? "inset 0 0 0 1px var(--accent)" : "none",
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            {/* Elegir "avisame 15 min antes" sin tener las notificaciones
                activadas no avisa nada. Se dice acá, donde se toma la decisión,
                en vez de dejar que el usuario se entere cuando no suene. */}
            {remindBefore > 0 && !push.subscribed && push.state !== null && (
              <div className="mt-3">
                {push.state === "denied" ? (
                  <p className="q-meta" style={{ color: "var(--state-overdue)" }}>
                    Tenés las notificaciones bloqueadas en este navegador. Se cambia
                    desde el candado en la barra de direcciones.
                  </p>
                ) : push.state === "unsupported" ? (
                  <p className="q-meta">Este navegador no soporta avisos. El evento se guarda igual.</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => push.enable()}
                    disabled={push.state === "subscribing"}
                    className="px-3 py-2 rounded-lg text-sm font-semibold flex items-center gap-2"
                    style={{ background: "var(--accent)", color: "#fff" }}
                  >
                    <FaBell size={11} />
                    {push.state === "subscribing" ? "Activando…" : "Activar avisos en este aparato"}
                  </button>
                )}
                {push.error && (
                  <p className="q-meta mt-2" style={{ color: "var(--state-overdue)" }}>{push.error}</p>
                )}
              </div>
            )}
            {remindBefore > 0 && push.subscribed && (
              <p className="q-meta mt-2">Te llega al celu aunque tengas la app cerrada.</p>
            )}
          </div>

          <div>
            <label className="q-label block mb-1.5" htmlFor="ev-notes">Notas (opcional)</label>
            <textarea
              id="ev-notes" className="q-input resize-y" rows={2} value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Aula, dirección, con quién…" maxLength={2000}
            />
          </div>

          {error && <p className="text-sm" style={{ color: "var(--state-overdue)" }} role="alert">{error}</p>}
        </div>

        {/* Pie fijo: guardar siempre a la vista, aunque el cuerpo scrollee. */}
        <div className="flex items-center gap-2 px-5 sm:px-6 py-4 border-t"
          style={{ borderColor: "var(--border-default)" }}>
          <button
            type="submit"
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
            style={{ background: "var(--accent)", color: "#fff" }}
          >
            {editing ? "Guardar cambios" : "Sumar a la agenda"}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => { onRemove(editing.id); onClose(); }}
              className="py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center gap-2"
              style={{ background: "var(--state-overdue)", color: "#fff" }}
              title={editing.repeat === "weekly"
                ? "Elimina el evento y todas sus repeticiones"
                : "Eliminar"}
            >
              <FaTrash size={11} /> Eliminar
            </button>
          )}
        </div>

        {editing?.repeat === "weekly" && (
          <p className="q-meta px-6 pb-4 text-center">
            Editar o eliminar afecta a todas las semanas.
          </p>
        )}
      </form>
    </div>
  );
};

export default EventModal;
