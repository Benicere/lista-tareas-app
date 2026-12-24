import { useState, useCallback, useRef } from "react";

export interface HistoryOptions {
  maxStates?: number;
}

/**
 * Hook generico de historial undo/redo.
 *
 * Los snapshots son POST-mutacion: history[index] es siempre el estado actual
 * confirmado. Undo retrocede a history[index-1], redo avanza a history[index+1].
 * (La version anterior guardaba snapshots PRE-mutacion y restauraba index-1:
 * el primer undo saltaba dos estados y el estado mas nuevo nunca entraba al
 * historial, asi que redo no podia recuperarlo.)
 *
 * Implementado con refs para que push/undo/redo sean estables (identidad
 * constante) y no invaliden memoizaciones del consumidor. `version` (estado)
 * fuerza re-render para que canUndo/canRedo se recalculen.
 */
export function useHistory<T>(options: HistoryOptions = {}) {
  const { maxStates = 50 } = options;

  const historyRef = useRef<T[]>([]);
  const indexRef = useRef(-1);
  const isRestoringRef = useRef(false);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  /** Vacia el historial (ej. al cambiar de usuario). */
  const reset = useCallback(() => {
    historyRef.current = [];
    indexRef.current = -1;
    isRestoringRef.current = false;
    bump();
  }, []);

  /** Guarda un snapshot del estado YA mutado. Trunca la cola de redo. */
  const push = useCallback(
    (snapshot: T) => {
      if (isRestoringRef.current) return;
      const next = historyRef.current.slice(0, indexRef.current + 1);
      next.push(snapshot);
      while (next.length > maxStates) next.shift();
      historyRef.current = next;
      indexRef.current = next.length - 1;
      bump();
    },
    [maxStates]
  );

  const undo = useCallback((): T | null => {
    if (indexRef.current <= 0) return null;
    isRestoringRef.current = true;
    indexRef.current -= 1;
    const snapshot = historyRef.current[indexRef.current];
    bump();
    setTimeout(() => (isRestoringRef.current = false), 100);
    return snapshot;
  }, []);

  const redo = useCallback((): T | null => {
    if (indexRef.current >= historyRef.current.length - 1) return null;
    isRestoringRef.current = true;
    indexRef.current += 1;
    const snapshot = historyRef.current[indexRef.current];
    bump();
    setTimeout(() => (isRestoringRef.current = false), 100);
    return snapshot;
  }, []);

  /** Lee en vivo (funcion estable) — para usar dentro de effects sin staleness. */
  const isEmpty = useCallback(() => historyRef.current.length === 0, []);

  return {
    push,
    undo,
    redo,
    reset,
    isEmpty,
    canUndo: indexRef.current > 0,
    canRedo: indexRef.current < historyRef.current.length - 1,
    isRestoring: isRestoringRef,
  };
}
