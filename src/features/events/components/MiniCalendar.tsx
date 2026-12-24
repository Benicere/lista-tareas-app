"use client";
/**
 * Mini-calendario del mes, siempre a la vista en el panel de la agenda.
 *
 * Reemplaza al `<input type="date">` con boton "Buscar". El input nativo obliga
 * a un click para abrir un calendario que el navegador dibuja a su manera, y
 * despues a otro para confirmar: tres gestos para ir a un dia que ya estaba en
 * pantalla. Dibujado siempre, ir al 4 del mes que viene es un click, y de yapa
 * se ve de un vistazo en que parte del mes estamos.
 *
 * El mes que muestra sigue a la fecha enfocada de la agenda, pero se puede
 * navegar aparte: mirar diciembre sin saltar la grilla hasta elegir el dia.
 */
import React, { useState, useMemo, useEffect } from "react";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa";
import { toDateKey, fromDateKey, DAY_LABELS_SHORT } from "../utils/eventTime";

interface Props {
  /** Dia enfocado de la agenda (yyyy-MM-dd). */
  value: string;
  /** Hoy (yyyy-MM-dd), para marcarlo. Entra como dato, no se deriva acá. */
  todayKey: string;
  onPick: (dateKey: string) => void;
  /** Dias que tienen al menos un evento, para el puntito. */
  daysWithEvents?: Set<string>;
}

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/**
 * Las 6 filas de 7 dias que cubren el mes, empezando en domingo.
 *
 * Siempre 42 celdas y no "las que hagan falta": con un numero variable, el
 * panel cambia de alto al pasar de mes y todo lo que esta abajo salta. Los
 * dias de los meses vecinos se dibujan apagados en vez de dejar huecos.
 */
function monthGrid(year: number, month: number): Date[] {
  const primero = new Date(year, month, 1);
  const arranque = new Date(year, month, 1 - primero.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(arranque.getFullYear(), arranque.getMonth(), arranque.getDate());
    d.setDate(d.getDate() + i);
    return d;
  });
}

const MiniCalendar: React.FC<Props> = ({ value, todayKey, onPick, daysWithEvents }) => {
  const focused = useMemo(() => fromDateKey(value) ?? new Date(), [value]);

  // El mes visible arranca en el de la fecha enfocada y despues es
  // independiente: se puede hojear noviembre sin mover la grilla.
  const [viewYear, setViewYear] = useState(focused.getFullYear());
  const [viewMonth, setViewMonth] = useState(focused.getMonth());

  // Cuando la agenda salta a otra fecha (una flecha, "hoy", un evento), el
  // mini-calendario la acompaña: quedarse en el mes viejo mostraría una
  // selección que no está en pantalla.
  useEffect(() => {
    setViewYear(focused.getFullYear());
    setViewMonth(focused.getMonth());
  }, [focused]);

  const cells = useMemo(() => monthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const shift = (offset: number) => {
    const d = new Date(viewYear, viewMonth + offset, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => shift(-1)} className="q-icon-btn"
          aria-label="Mes anterior"><FaChevronLeft size={11} /></button>
        <span className="q-label-bold capitalize">{MONTHS[viewMonth]} {viewYear}</span>
        <button type="button" onClick={() => shift(1)} className="q-icon-btn"
          aria-label="Mes siguiente"><FaChevronRight size={11} /></button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {DAY_LABELS_SHORT.map((label) => (
          <span key={label} className="q-eyebrow text-center" style={{ fontSize: 9 }}>
            {label.slice(0, 1)}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((d) => {
          const key = toDateKey(d);
          const outside = d.getMonth() !== viewMonth;
          const isToday = key === todayKey;
          const isPicked = key === value;
          const hasEvents = daysWithEvents?.has(key) ?? false;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              className="relative flex items-center justify-center rounded-md"
              style={{
                height: 28,
                fontFamily: "var(--font-sans)",
                fontSize: 12,
                fontWeight: isPicked || isToday ? 600 : 400,
                background: isPicked ? "var(--accent)" : "transparent",
                color: isPicked
                  ? "#fff"
                  : isToday
                    ? "var(--accent)"
                    : outside
                      ? "var(--text-tertiary)"
                      : "var(--text-secondary)",
                opacity: outside && !isPicked ? 0.5 : 1,
                cursor: "pointer",
                border: "none",
              }}
              aria-label={key}
              aria-current={isPicked ? "date" : undefined}
            >
              {d.getDate()}
              {/* El puntito dice "acá hay algo" sin tener que ir a mirar. No se
                  dibuja sobre el día elegido: ahí el fondo sólido ya lo tapa. */}
              {hasEvents && !isPicked && (
                <span
                  className="absolute rounded-full"
                  style={{
                    bottom: 2, width: 3, height: 3,
                    background: isToday ? "var(--accent)" : "var(--text-tertiary)",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default MiniCalendar;
