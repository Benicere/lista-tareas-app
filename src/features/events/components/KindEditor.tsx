"use client";
/**
 * La leyenda de tipos, editable en el lugar.
 *
 * Antes era una lista de cinco constantes que no se podian tocar: el color y el
 * nombre estaban en el codigo y en un enum de la base. Ahora se renombra
 * haciendo click en el nombre, se recolorea con el cuadradito, y se suma o
 * borra desde aca mismo — sin una pantalla de configuracion aparte, porque la
 * leyenda ES donde uno se da cuenta de que le falta un tipo.
 *
 * Borrar un tipo NO borra los eventos que lo usaban: quedan dibujados con el
 * primer tipo de la lista. Lo dice la UI antes de borrar, para que nadie crea
 * que se le fue la cursada junto con el color.
 *
 * La lista se PLIEGA porque es lo unico del panel que crece sin tope: los tipos
 * los carga el usuario, y con siete ya empujaba lo que viene despues fuera de
 * la pantalla. Plegada deja ver el color de cada uno igual (los puntitos en el
 * encabezado), que es para lo que uno mira la leyenda el 90% del tiempo —
 * desplegarla es para editar, que es lo raro.
 */
import React, { useState, useEffect } from "react";
import { FaPlus, FaTrash, FaCheck, FaTimes, FaChevronDown, FaChevronRight } from "react-icons/fa";
import { EventKindStyle, KIND_COLOR_CHOICES, MAX_EVENT_KINDS, MAX_KIND_NAME } from "../utils/eventKinds";

interface Props {
  kinds: EventKindStyle[];
  error: string | null;
  clearError: () => void;
  addKind: (name: string, color: string) => Promise<boolean>;
  renameKind: (id: string, name: string) => Promise<boolean>;
  recolorKind: (id: string, color: string) => Promise<boolean>;
  removeKind: (id: string) => Promise<boolean>;
  /** Cuantos eventos usa cada tipo, para avisar antes de borrar. */
  usageByKind: Map<string, number>;
}

const KindEditor: React.FC<Props> = ({
  kinds, error, clearError, addKind, renameKind, recolorKind, removeKind, usageByKind,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  // El color del tipo nuevo rota por la paleta segun cuantos haya: dos tipos
  // seguidos no salen del mismo color por no haber tocado el selector.
  const [newColor, setNewColor] = useState(KIND_COLOR_CHOICES[0]);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  // Arranca PLEGADA: el panel se abre para ir a una fecha o ver que hay, no
  // para editar los tipos. Es estado de la sesion y no se persiste — un
  // localStorage por esto seria otro dato mas que mantener sincronizado, y el
  // costo de reabrirla es un click.
  const [open, setOpen] = useState(false);

  // Un error de los tipos (nombre repetido, tope alcanzado) se explica solo si
  // se ve la lista: plegada, el mensaje quedaria suelto abajo del panel sin
  // decir de que tipo habla. Se abre sola para que el mensaje tenga contexto.
  useEffect(() => {
    if (error) setOpen(true);
  }, [error]);

  const startAdding = () => {
    setNewColor(KIND_COLOR_CHOICES[kinds.length % KIND_COLOR_CHOICES.length]);
    setNewName("");
    setAdding(true);
    clearError();
  };

  const submitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const ok = await addKind(newName, newColor);
    if (ok) { setAdding(false); setNewName(""); }
  };

  const submitRename = async (id: string) => {
    const ok = await renameKind(id, draftName);
    if (ok) setEditingId(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2 gap-2">
        {/* El encabezado ENTERO abre y cierra: un objetivo grande, que en un
            celular importa mas que el chevron solo. */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 min-w-0 flex-1 bg-transparent border-none cursor-pointer p-0 text-left"
          aria-expanded={open}
          title={open ? "Plegar los tipos" : "Ver y editar los tipos"}
        >
          {open
            ? <FaChevronDown size={9} style={{ color: "var(--text-tertiary)", flex: "none" }} />
            : <FaChevronRight size={9} style={{ color: "var(--text-tertiary)", flex: "none" }} />}
          <span className="q-eyebrow">Tipos</span>
          {/* Plegada, los puntitos siguen siendo la leyenda: que color es cada
              cosa se ve sin abrir nada. */}
          {!open && kinds.length > 0 && (
            <span className="flex items-center gap-1 min-w-0 ml-1">
              {kinds.map((k) => (
                <span key={k.id} className="rounded-full flex-none" title={k.label}
                  style={{ width: 7, height: 7, background: k.color }} />
              ))}
            </span>
          )}
        </button>
        {open && kinds.length < MAX_EVENT_KINDS && !adding && (
          <button type="button" onClick={startAdding} className="q-icon-btn flex-none"
            title="Sumar un tipo" aria-label="Sumar un tipo">
            <FaPlus size={10} />
          </button>
        )}
      </div>

      {open && (
      <div className="space-y-1">
        {kinds.map((k) => {
          const usa = usageByKind.get(k.id) ?? 0;
          const confirming = confirmingId === k.id;
          return (
            <div key={k.id} className="flex items-center gap-2 min-w-0">
              {/* El color se cambia con el input nativo: abre el picker del
                  sistema, que ya sabe de accesibilidad y de pantallas táctiles
                  mejor que una grilla de cuadraditos nuestra. */}
              <label className="flex-none relative cursor-pointer" title={`Color de ${k.label}`}>
                <span className="block rounded-full"
                  style={{ width: 12, height: 12, background: k.color }} />
                <input
                  type="color"
                  value={k.color}
                  onChange={(e) => recolorKind(k.id, e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  style={{ width: 12, height: 12 }}
                  aria-label={`Color de ${k.label}`}
                />
              </label>

              {editingId === k.id ? (
                <form
                  className="flex items-center gap-1 flex-1 min-w-0"
                  onSubmit={(e) => { e.preventDefault(); submitRename(k.id); }}
                >
                  <input
                    className="q-input"
                    style={{ padding: "2px 6px", fontSize: 12, height: 26 }}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={MAX_KIND_NAME}
                    autoFocus
                    onKeyDown={(e) => { if (e.key === "Escape") setEditingId(null); }}
                    aria-label={`Nuevo nombre para ${k.label}`}
                  />
                  <button type="submit" className="q-icon-btn flex-none" aria-label="Guardar">
                    <FaCheck size={10} />
                  </button>
                  <button type="button" className="q-icon-btn flex-none"
                    onClick={() => setEditingId(null)} aria-label="Cancelar">
                    <FaTimes size={10} />
                  </button>
                </form>
              ) : confirming ? (
                // La confirmación reemplaza a la fila en vez de abrir un modal:
                // es una decisión chica y sacar un diálogo encima de la agenda
                // para borrar una etiqueta es desproporcionado.
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span className="q-meta truncate">
                    {usa > 0 ? `¿Borrar? ${usa} evento${usa === 1 ? "" : "s"} lo usa${usa === 1 ? "" : "n"}` : "¿Borrar?"}
                  </span>
                  <button type="button" className="q-icon-btn flex-none"
                    onClick={async () => { await removeKind(k.id); setConfirmingId(null); }}
                    style={{ color: "var(--state-overdue)" }} aria-label="Confirmar borrado">
                    <FaCheck size={10} />
                  </button>
                  <button type="button" className="q-icon-btn flex-none"
                    onClick={() => setConfirmingId(null)} aria-label="Cancelar">
                    <FaTimes size={10} />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => { setEditingId(k.id); setDraftName(k.label); clearError(); }}
                    className="q-meta truncate flex-1 text-left bg-transparent border-none cursor-pointer p-0"
                    style={{ font: "inherit", color: "var(--text-secondary)", fontSize: 12 }}
                    title="Tocá para renombrar"
                  >
                    {k.label}
                  </button>
                  {kinds.length > 1 && (
                    <button type="button" className="q-icon-btn flex-none"
                      onClick={() => { setConfirmingId(k.id); clearError(); }}
                      title={`Borrar ${k.label}`} aria-label={`Borrar ${k.label}`}>
                      <FaTrash size={9} />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      )}

      {open && adding && (
        <form onSubmit={submitNew} className="flex items-center gap-2 mt-2">
          <label className="flex-none relative cursor-pointer" title="Color del tipo nuevo">
            <span className="block rounded-full" style={{ width: 12, height: 12, background: newColor }} />
            <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer" style={{ width: 12, height: 12 }}
              aria-label="Color del tipo nuevo" />
          </label>
          <input
            className="q-input" style={{ padding: "2px 6px", fontSize: 12, height: 26 }}
            value={newName} onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre del tipo" maxLength={MAX_KIND_NAME} autoFocus
            onKeyDown={(e) => { if (e.key === "Escape") setAdding(false); }}
            aria-label="Nombre del tipo nuevo"
          />
          <button type="submit" className="q-icon-btn flex-none" aria-label="Sumar">
            <FaCheck size={10} />
          </button>
          <button type="button" className="q-icon-btn flex-none" onClick={() => setAdding(false)}
            aria-label="Cancelar">
            <FaTimes size={10} />
          </button>
        </form>
      )}

      {error && (
        <p className="q-meta mt-2" style={{ color: "var(--state-overdue)" }} role="alert">{error}</p>
      )}
    </div>
  );
};

export default KindEditor;
