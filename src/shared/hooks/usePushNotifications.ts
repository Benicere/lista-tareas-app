"use client";
/**
 * Permiso y suscripcion a las notificaciones push.
 *
 * Tres estados posibles del navegador y hay que distinguirlos, porque la accion
 * del usuario es distinta en cada uno:
 * - "default"  → nunca se pregunto: se puede pedir.
 * - "granted"  → ya dijo que si.
 * - "denied"   → dijo que no. NO se puede volver a preguntar por codigo: hay
 *                que decirle que lo cambie desde la configuracion del sitio,
 *                o el boton no hace nada y parece roto.
 */
import { useState, useEffect, useCallback } from "react";

export type PushState =
  | "unsupported" // el navegador no tiene push (Safari sin instalar, etc.)
  | "default" // se puede pedir permiso
  | "granted" // permiso dado
  | "denied" // el usuario dijo que no
  | "subscribing"; // pidiendo, en curso

export interface UsePush {
  /** null mientras el navegador todavía no respondió. */
  state: PushState | null;
  /** Este dispositivo está suscrito y registrado en el server. */
  subscribed: boolean;
  error: string | null;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

/** base64url → Uint8Array, que es lo que pide `applicationServerKey`. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Nombre legible del aparato, para distinguirlo en la lista de dispositivos. */
function deviceLabel(): string {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad/i.test(ua);
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navegador";
  const so = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad/i.test(ua)
      ? "iPhone"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac/i.test(ua)
          ? "Mac"
          : "";
  return [browser, so || (mobile ? "Celular" : "Compu")].filter(Boolean).join(" · ");
}

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export function usePushNotifications(): UsePush {
  // Arranca en null = "todavía no sé". Distinto de "unsupported", que es una
  // afirmación: decirle "tu navegador no soporta avisos" a alguien que sí los
  // soporta lo deja sin el botón y sin forma de activarlos. Mientras es null
  // la UI muestra el camino normal.
  const [state, setState] = useState<PushState | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Estado inicial. Se resuelve en el efecto: durante el SSR no hay
  // `navigator`, y decidir en el render daría un mismatch de hidratación
  // (mismo criterio que useMediaQuery).
  useEffect(() => {
    if (!supported()) {
      setState("unsupported");
      return;
    }
    setState(Notification.permission as PushState);

    // ¿Este dispositivo ya está suscrito? Se le pregunta al navegador, no se
    // asume por el permiso: se puede tener permiso y no estar suscrito (es
    // justo el caso de un aparato nuevo donde el usuario ya aceptó en otro).
    //
    // OJO: `serviceWorker.ready` NUNCA resuelve si no hay un SW registrado —
    // en un dispositivo donde todavía no se activó, la promesa queda colgada
    // para siempre y `subscribed` no se resuelve nunca. Por eso se consulta
    // el registro existente, que sí resuelve con undefined.
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => (reg ? reg.pushManager.getSubscription() : null))
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => setSubscribed(false));
  }, []);

  const enable = useCallback(async () => {
    if (!supported()) return setError("Este navegador no soporta notificaciones");

    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) return setError("Faltan las claves de notificaciones en el servidor");

    setError(null);
    setState("subscribing");
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        setState(permiso as PushState);
        // No es un error del sistema: el usuario eligió que no.
        if (permiso === "denied") {
          setError("Bloqueaste las notificaciones. Se cambia desde la configuración del sitio (el candado en la barra de direcciones).");
        }
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      // Reusar la suscripción existente si ya hay una: volver a suscribirse
      // genera otro endpoint y el aparato quedaría duplicado.
      const existente = await reg.pushManager.getSubscription();
      const sub =
        existente ??
        (await reg.pushManager.subscribe({
          // Obligatorio en Chrome: promete que cada push muestra algo visible.
          // Sin esto el navegador rechaza la suscripción.
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        }));

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), label: deviceLabel() }),
      });
      if (!res.ok) {
        // El navegador quedó suscrito pero el server no lo sabe: se deshace,
        // porque una suscripción que el server desconoce no recibe nada y el
        // usuario vería el botón en "activado" sin que le llegue jamás un aviso.
        await sub.unsubscribe().catch(() => {});
        const j = await res.json().catch(() => null);
        throw new Error(j?.error ?? "No se pudo registrar el dispositivo");
      }

      setSubscribed(true);
      setState("granted");
    } catch (e) {
      setSubscribed(false);
      setState(supported() ? (Notification.permission as PushState) : "unsupported");
      // (el estado vuelve al real del navegador: si el usuario canceló, es
      // "default" y el botón sigue disponible para reintentar)
      setError(e instanceof Error ? e.message : "No se pudieron activar las notificaciones");
    }
  }, []);

  const disable = useCallback(async () => {
    if (!supported()) return;
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // Primero el server: si se desuscribe el navegador y falla el server,
        // queda una fila muerta que intenta enviar a un endpoint que ya no
        // existe en cada aviso.
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setSubscribed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron desactivar");
    }
  }, []);

  return { state, subscribed, error, enable, disable };
}
