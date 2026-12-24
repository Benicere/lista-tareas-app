"use client";
/**
 * Los tipos de evento del usuario, sincronizados con /api/event-kinds.
 *
 * Mismo patron que useCategories: el server es la fuente de verdad y la UI es
 * optimista. La diferencia es que aca un fallo SI se reporta — sumar un tipo
 * puede rebotar con 409 ("ya tenés uno con ese nombre") y el usuario necesita
 * enterarse, en vez de ver el tipo aparecer y desaparecer al siguiente refresh.
 *
 * Los tipos NO pasan por useTaskSync: son pocas filas, se tocan de a una y no
 * hay un array entero que mandar. El diff sync existe para el caso contrario.
 */
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { EventKindRow, EventKindStyle, toKindStyle, cleanKindName } from "./utils/eventKinds";

export interface EventKindsApi {
  /** Listos para dibujar, en el orden del usuario. */
  kinds: EventKindStyle[];
  loaded: boolean;
  /** Ultimo error de una operacion. La UI lo muestra y lo limpia. */
  error: string | null;
  clearError: () => void;
  addKind: (name: string, color: string) => Promise<boolean>;
  renameKind: (id: string, name: string) => Promise<boolean>;
  recolorKind: (id: string, color: string) => Promise<boolean>;
  removeKind: (id: string) => Promise<boolean>;
}

export function useEventKinds(userId: string | null): EventKindsApi {
  const [rows, setRows] = useState<EventKindRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Para volver atras una operacion optimista que el server rechazo. Se guarda
  // en un ref y no en el estado: es el valor de ANTES del cambio, y leerlo del
  // estado dentro del callback daria el de despues.
  const rowsRef = useRef<EventKindRow[]>(rows);
  rowsRef.current = rows;

  const refresh = useCallback(async () => {
    const res = await fetch("/api/event-kinds", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const json = await res.json().catch(() => null);
    if (Array.isArray(json?.kinds)) setRows(json.kinds);
  }, []);

  useEffect(() => {
    if (!userId) {
      setRows([]);
      setLoaded(true);
      return;
    }
    setLoaded(false);
    let cancelled = false;
    fetch("/api/event-kinds", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { kinds: [] }))
      .then((json) => {
        if (cancelled) return;
        setRows(Array.isArray(json.kinds) ? json.kinds : []);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [userId]);

  /**
   * Corre una operacion contra el server y deshace lo optimista si falla.
   * El mensaje del server se muestra tal cual: es el que sabe por que rebotó
   * ("ya tenés un tipo con ese nombre" es mucho mas util que "error").
   */
  const run = useCallback(
    async (previo: EventKindRow[], hacer: () => Promise<Response>): Promise<boolean> => {
      setError(null);
      const res = await hacer().catch(() => null);
      if (res?.ok) {
        // Re-leer y no confiar en lo optimista: el server asigna el id y el
        // orden del tipo nuevo, y adivinarlos aca seria el mismo dato calculado
        // en dos lugares.
        await refresh();
        return true;
      }
      const json = res ? await res.json().catch(() => null) : null;
      setRows(previo);
      setError(json?.error ?? "No se pudo guardar el cambio");
      return false;
    },
    [refresh]
  );

  const addKind = useCallback(
    async (name: string, color: string) => {
      const clean = cleanKindName(name);
      if (!clean || !userId) return false;
      const previo = rowsRef.current;
      if (previo.some((k) => k.name.toLowerCase() === clean.toLowerCase())) {
        setError("Ya tenés un tipo con ese nombre");
        return false;
      }
      // Optimista con un id provisional: el real lo asigna el server y llega
      // con el refresh. Sirve para que el tipo aparezca sin esperar el round-trip.
      setRows([...previo, { id: `nuevo-${Date.now()}`, name: clean, color, order: previo.length }]);
      return run(previo, () =>
        fetch("/api/event-kinds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: clean, color }),
        })
      );
    },
    [userId, run]
  );

  const renameKind = useCallback(
    async (id: string, name: string) => {
      const clean = cleanKindName(name);
      if (!clean || !userId) return false;
      const previo = rowsRef.current;
      if (previo.some((k) => k.id !== id && k.name.toLowerCase() === clean.toLowerCase())) {
        setError("Ya tenés un tipo con ese nombre");
        return false;
      }
      setRows(previo.map((k) => (k.id === id ? { ...k, name: clean } : k)));
      return run(previo, () =>
        fetch("/api/event-kinds", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, name: clean }),
        })
      );
    },
    [userId, run]
  );

  const recolorKind = useCallback(
    async (id: string, color: string) => {
      if (!userId) return false;
      const previo = rowsRef.current;
      setRows(previo.map((k) => (k.id === id ? { ...k, color } : k)));
      return run(previo, () =>
        fetch("/api/event-kinds", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, color }),
        })
      );
    },
    [userId, run]
  );

  const removeKind = useCallback(
    async (id: string) => {
      if (!userId) return false;
      const previo = rowsRef.current;
      if (previo.length <= 1) {
        setError("Tiene que quedarte al menos un tipo");
        return false;
      }
      setRows(previo.filter((k) => k.id !== id));
      return run(previo, () =>
        fetch(`/api/event-kinds?id=${encodeURIComponent(id)}`, { method: "DELETE" })
      );
    },
    [userId, run]
  );

  const kinds = useMemo(() => rows.map(toKindStyle), [rows]);
  const clearError = useCallback(() => setError(null), []);

  return { kinds, loaded, error, clearError, addKind, renameKind, recolorKind, removeKind };
}
