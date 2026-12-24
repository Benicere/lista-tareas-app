"use client";

import { useState, useEffect, useRef, useCallback } from "react";

export type ListIndex = "1" | "2" | "3" | "4" | "5" | "6" | "7";
export type ListNames = Record<ListIndex, string>;

const DEFAULTS: ListNames = { "1": "1", "2": "2", "3": "3", "4": "4", "5": "5", "6": "6", "7": "7" };
const DEBOUNCE_MS = 600;

export function useListNames(userId: string | null) {
  const [listNames, setListNames] = useState<ListNames>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Partial<ListNames>>({});

  useEffect(() => {
    if (!userId) {
      setListNames(DEFAULTS);
      setLoaded(true);
      return;
    }
    let cancelled = false;
    fetch("/api/list-names", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (cancelled) return;
        setListNames(json?.names ?? DEFAULTS);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [userId]);

  const updateListName = useCallback((index: ListIndex, name: string) => {
    const trimmed = name.trim() || index; // si queda vacío, vuelve al número
    setListNames(prev => ({ ...prev, [index]: trimmed }));
    pendingRef.current = { ...pendingRef.current, [index]: trimmed };

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      const patch = pendingRef.current;
      pendingRef.current = {};
      fetch("/api/list-names", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names: patch }),
      }).catch(() => { /* visible al próximo cambio */ });
    }, DEBOUNCE_MS);
  }, []);

  return { listNames, loaded, updateListName };
}
