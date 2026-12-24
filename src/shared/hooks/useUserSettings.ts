"use client";
/**
 * Sync de user_settings (dark_mode, analyzer_download) con el backend.
 *
 * Estrategia: GET inicial, PATCH debounced en cambios.
 * Sin sesión: devuelve los defaults pero no persiste.
 */
import { useState, useEffect, useRef, useCallback } from "react";

export interface UserSettings {
  darkMode: boolean;
  /** "+ al Analizador" también descarga el JSON del día. Prendido por
   *  defecto: es la copia propia por si el historial falla (pasó). */
  analyzerDownload: boolean;
}

const DEFAULTS: UserSettings = { darkMode: false, analyzerDownload: true };

export function useUserSettings(userId: string | null) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsRef = useRef<UserSettings>(DEFAULTS);
  const loadedRef = useRef(false);
  const DEBOUNCE_MS = 400;

  useEffect(() => {
    if (!userId) {
      setSettings(DEFAULTS);
      settingsRef.current = DEFAULTS;
      loadedRef.current = true;
      setLoaded(true);
      return;
    }
    loadedRef.current = false;
    setLoaded(false);
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled) return;
        const s: UserSettings = json?.settings
          ? {
              darkMode: !!json.settings.dark_mode,
              analyzerDownload: json.settings.analyzer_download !== false,
            }
          : DEFAULTS;
        setSettings(s);
        settingsRef.current = s;
        loadedRef.current = true;
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        loadedRef.current = true;
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [userId]);

  const persist = useCallback(() => {
    if (!userId || !loadedRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dark_mode: settingsRef.current.darkMode,
          analyzer_download: settingsRef.current.analyzerDownload,
        }),
      }).catch(() => { /* visible al próximo cambio */ });
    }, DEBOUNCE_MS);
  }, [userId]);

  const update = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        settingsRef.current = next;
        return next;
      });
      persist();
    },
    [persist]
  );

  return { settings, loaded, update };
}
