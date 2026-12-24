"use client";
import { useState, useEffect, useCallback, createContext, useContext } from "react";
import { UserRecord } from "./types";

interface AuthState {
  user: UserRecord | null;
  loading: boolean;
}

interface AuthActions {
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

export type AuthContextValue = AuthState & AuthActions;

export const AuthContext = createContext<AuthContextValue | null>(null);

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
};

/** Hook interno usado por AuthProvider. */
export const useAuthState = (): AuthContextValue => {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [loading, setLoading] = useState(true);

  // Verificar sesión al montar
  useEffect(() => {
    // Sin `no-store` el navegador puede servir una copia guardada de la
    // sesion: despues de cerrar sesion o cambiar de cuenta, `user` volvia
    // con el email anterior.
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => setUser(data.user ?? null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // try/catch: un error de red (o una respuesta no-JSON del server) tiraba una
  // promesa sin manejar y la página de login quedaba sin feedback.
  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUser(data.user);
        return { ok: true };
      }
      return { ok: false, error: data.error ?? "Error al iniciar sesión" };
    } catch {
      return { ok: false, error: "Error de red — revisá tu conexión" };
    }
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUser(data.user);
        return { ok: true };
      }
      return { ok: false, error: data.error ?? "Error al crear la cuenta" };
    } catch {
      return { ok: false, error: "Error de red — revisá tu conexión" };
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);

  return { user, loading, login, register, logout };
};
