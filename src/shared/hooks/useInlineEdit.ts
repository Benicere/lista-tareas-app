import { useState, useRef, useEffect, RefObject } from "react";

export interface InlineEditApi<T, El extends HTMLElement = HTMLInputElement> {
  /** Si la celda esta en modo edicion. */
  isEditing: boolean;
  /** Valor temporal mientras se edita. */
  value: T;
  /** Setter del valor temporal (controlled input). */
  setValue: (v: T) => void;
  /** Ref para enfocar el input al entrar en edicion. */
  ref: RefObject<El | null>;
  /** Iniciar edicion (snapshot del valor actual). */
  start: () => void;
  /** Cancelar edicion descartando cambios. */
  cancel: () => void;
  /** Confirmar edicion: llama a onSave si cambio. */
  commit: () => void;
  /** Handler comun para onKeyDown: Enter -> commit, Esc -> cancel. */
  handleKeyDown: (e: React.KeyboardEvent<El>) => void;
  /** Handler para onBlur que confirma. */
  handleBlur: () => void;
}

/**
 * Hook generico para edicion inline.
 * Reemplaza los pares (isEditingX, editedX, ref) repetidos en Task.tsx.
 *
 * @example
 *   const title = useInlineEdit(task.text, (v) => updateTask({ ...task, text: v }));
 *   <input ref={title.ref} value={title.value} onChange={e => title.setValue(e.target.value)}
 *          onBlur={title.handleBlur} onKeyDown={title.handleKeyDown} />
 */
export function useInlineEdit<T, El extends HTMLElement = HTMLInputElement>(
  initial: T,
  onSave: (newValue: T) => void
): InlineEditApi<T, El> {
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState<T>(initial);
  const ref = useRef<El | null>(null);

  // Si el valor externo cambia mientras NO estamos editando, sincronizar.
  useEffect(() => {
    if (!isEditing) setValue(initial);
  }, [initial, isEditing]);

  // Enfocar al entrar en edicion.
  useEffect(() => {
    if (isEditing && ref.current) {
      ref.current.focus();
      if ("select" in ref.current && typeof (ref.current as unknown as HTMLInputElement).select === "function") {
        (ref.current as unknown as HTMLInputElement).select();
      }
    }
  }, [isEditing]);

  const start = () => {
    setValue(initial);
    setIsEditing(true);
  };

  const cancel = () => {
    setValue(initial);
    setIsEditing(false);
  };

  const commit = () => {
    setIsEditing(false);
    if (value !== initial) onSave(value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<El>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  };

  return {
    isEditing,
    value,
    setValue,
    ref,
    start,
    cancel,
    commit,
    handleKeyDown,
    handleBlur: commit,
  };
}
