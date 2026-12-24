/**
 * Service worker — muestra los avisos de la agenda.
 *
 * Esto NO corre en la pestaña: queda instalado en el dispositivo y el sistema
 * operativo lo despierta cuando llega un push, aunque el navegador este
 * cerrado. Por eso es un archivo suelto en /public y no parte del bundle.
 *
 * Es deliberadamente chico y sin dependencias: cualquier error aca es invisible
 * (no hay consola abierta cuando corre) y puede dejar al usuario sin avisos sin
 * que nadie se entere.
 */

/** Llega un aviso: el SO despierta este worker solo para mostrarlo. */
self.addEventListener("push", (event) => {
  // Sin datos no hay nada que mostrar, pero igual hay que notificar algo: si el
  // handler termina sin mostrar nada, Chrome muestra un aviso generico feo
  // ("Este sitio se actualizo en segundo plano").
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || "Evento de la agenda";
  const options = {
    body: payload.body || "",
    icon: "/check-circle.svg",
    badge: "/check-circle.svg",
    // Agrupa por evento: si por algun motivo llegan dos avisos del mismo, el
    // segundo REEMPLAZA al primero en vez de apilarse.
    tag: payload.tag || "agenda",
    // Que suene y vibre aunque el aviso reemplace a otro con el mismo tag.
    renotify: Boolean(payload.tag),
    // Queda en la barra hasta que el usuario la toca: un aviso de clase que se
    // auto-descarta a los 5 segundos no sirve si el celu estaba en el bolsillo.
    requireInteraction: true,
    // `silent: false` explicito: sin declararlo, algunos Android aplican el
    // default del canal de Chrome, que puede estar en silencioso. Declararlo
    // pide el sonido de notificacion del sistema.
    //
    // OJO: el sonido NO se puede elegir desde la web — sale el del sistema, y
    // si el canal "Sitios" de Chrome esta silenciado en Ajustes de Android,
    // ninguna opcion de aca lo revierte. Eso se cambia en el telefono.
    silent: false,
    vibrate: [200, 100, 200],
    data: { url: payload.url || "/" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

/** Tocar el aviso abre la agenda. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    // Si ya hay una pestaña de la app abierta se reusa en vez de abrir otra:
    // abrir una quinta pestaña de la misma app es molesto.
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      for (const tab of tabs) {
        if (tab.url.includes(self.location.origin) && "focus" in tab) {
          tab.focus();
          if ("navigate" in tab) tab.navigate(url).catch(() => {});
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});

/**
 * El navegador puede rotar la suscripcion por su cuenta (pasa cada tanto).
 * Si no se re-registra la nueva, el dispositivo deja de recibir avisos en
 * silencio — el usuario cree que estan andando y no llega nada.
 */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const nueva = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: event.oldSubscription
            ? event.oldSubscription.options.applicationServerKey
            : undefined,
        });
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: nueva.toJSON() }),
        });
      } catch {
        // Sin consola ni usuario mirando: no hay nada util que hacer con el
        // error mas que no romper el SO.
      }
    })()
  );
});

/** Tomar control apenas se instala, sin esperar a que se cierren las pestañas. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
