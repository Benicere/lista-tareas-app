"use client";
/**
 * Sync de categorías con el backend.
 * El servidor es la fuente de verdad; los cambios son optimistas en UI.
 */
import { useState, useEffect, useCallback } from "react";

export function useCategories(userId: string | null) {
  const [categories, setCategories] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!userId) {
      setCategories([]);
      setLoaded(true);
      return;
    }
    setLoaded(false);
    let cancelled = false;
    fetch("/api/categories", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((json) => {
        if (cancelled) return;
        setCategories(Array.isArray(json.categories) ? json.categories : []);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [userId]);

  const addCategory = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed || !userId) return;
      // Optimista: agregar local primero
      setCategories((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
      await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      }).catch(() => { /* el siguiente refresh lo corrige */ });
    },
    [userId]
  );

  const removeCategory = useCallback(
    async (name: string) => {
      if (!userId) return;
      setCategories((prev) => prev.filter((c) => c !== name));
      await fetch(`/api/categories?name=${encodeURIComponent(name)}`, {
        method: "DELETE",
      }).catch(() => { /* el siguiente refresh lo corrige */ });
    },
    [userId]
  );

  // Renombra la categoría en el server, que propaga el nuevo nombre a todas las
  // tasks que la usaban (ver /api/categories PATCH). La actualización de las
  // tasks en memoria la hace el caller (TaskContext) para no acoplar este hook
  // al estado de tareas.
  const renameCategory = useCallback(
    async (from: string, to: string) => {
      const t = to.trim();
      if (!userId || !from || !t || from === t) return;
      setCategories((prev) => {
        if (prev.includes(t)) return prev.filter((c) => c !== from); // fusión
        return prev.map((c) => (c === from ? t : c));
      });
      await fetch("/api/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: t }),
      }).catch(() => { /* el siguiente refresh lo corrige */ });
    },
    [userId]
  );

  return { categories, loaded, addCategory, removeCategory, renameCategory };
}
