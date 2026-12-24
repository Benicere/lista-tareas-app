"use client";
/**
 * Los avisos push DE ESTE APARATO: estado, activar, desactivar y probar.
 *
 * Vive en un componente propio porque aparece en DOS lugares: el modal "Mis
 * eventos" y, abajo de todo, el panel de opciones de la agenda. Cuando estaba
 * escrito dentro del modal, en mobile quedaba a dos gestos de distancia y sin
 * ninguna pista de que existiera — el interruptor de "que me avise en este
 * celular" es de este aparato, igual que el resto del panel, y ahi es donde
 * uno lo va a buscar.
 *
 * Duplicar el markup en los dos lugares era la otra opcion, y es exactamente
 * la clase de error que ya costo caro en este proyecto (dos copias del mismo
 * dato que se desincronizan). `compact` cambia el tamano, no el contenido: los
 * dos lados ofrecen lo mismo.
 *
 * El estado llega POR PROP y no de un `usePushNotifications()` propio, que es
 * como estaba escrito primero. Con un hook por instancia, las dos copias
 * quedaban montadas a la vez en escritorio (el panel esta abierto por defecto)
 * y cada una resolvia `subscribed` por su cuenta: desactivar desde el modal
 * dejaba al panel de atras mostrando el puntito verde y un "Probar ahora" que
 * ya no funcionaba. Era el mismo dato en dos lugares, o sea justo lo que este
 * comentario decia estar evitando — deduplicar el markup no alcanza si el
 * estado se duplica un nivel mas abajo. Ahora el dueno es AgendaSection.
 */
import React, { useState } from "react";
import { FaBell } from "react-icons/fa";
import type { UsePush } from "../../../shared/hooks/usePushNotifications";

interface Props {
  /** El estado de los avisos, unico para toda la agenda. */
  push: UsePush;
  /** Version chica, para el panel lateral. El modal usa la grande. */
  compact?: boolean;
}

const PushSettings: React.FC<Props> = ({ push, compact = false }) => {
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  /**
   * Aviso de prueba. Existe para no tener que crear un evento falso y esperar
   * 15 minutos para saber si la cadena entera funciona — y, si no suena, para
   * saber en que punto se corto.
   */
  const sendTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const j = await res.json().catch(() => null);
      setTestMsg(res.ok
        ? "Enviado. Debería aparecer en unos segundos."
        : j?.error ?? "No se pudo enviar el aviso de prueba.");
    } catch {
      setTestMsg("No se pudo contactar al servidor.");
    } finally {
      setTesting(false);
    }
  };

  // `compact` cambia el TAMANO, no el contenido ni lo que se ofrece. Las
  // variantes se nombran una vez acá en vez de repetir el ternario en cada
  // nodo: asi se lee de un vistazo que los dos lados dicen lo mismo, y no hay
  // forma de que una rama se quede atras de la otra.
  const secondaryBtn = compact
    ? "flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold"
    : "px-3 py-2 rounded-lg text-sm font-semibold";
  const stack = compact ? "space-y-2" : "space-y-3";
  const bodyText = compact ? "q-meta" : "q-body";

  return (
    <section
      className={`rounded-xl ${compact ? "p-3" : "p-4"}`}
      style={{ background: "var(--surface-muted)" }}
    >
      <h3 className={`q-eyebrow ${compact ? "mb-2" : "mb-3"} flex items-center gap-1.5`}>
        <FaBell size={10} /> Avisos en este aparato
      </h3>

      {push.state === null ? (
        <p className={bodyText}>Viendo si este aparato puede recibir avisos…</p>
      ) : push.state === "unsupported" ? (
        <p className={bodyText}>
          Este navegador no soporta notificaciones. Los eventos se guardan igual,
          pero los avisos no van a llegar acá.
        </p>
      ) : push.subscribed ? (
        <div className={stack}>
          <p className={`${bodyText} flex items-center gap-2`}>
            <span className="rounded-full flex-none"
              style={{ width: 8, height: 8, background: "var(--state-done)" }} />
            Los avisos están activados en este aparato.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={sendTest} disabled={testing}
              className={secondaryBtn}
              style={{ background: "var(--surface-card)", color: "var(--text-secondary)" }}>
              {testing ? "Enviando…" : "Probar ahora"}
            </button>
            <button type="button" onClick={() => push.disable()}
              className={secondaryBtn}
              style={{ background: "var(--surface-card)", color: "var(--text-secondary)" }}>
              Desactivar
            </button>
          </div>
          {testMsg && <p className="q-meta">{testMsg}</p>}
        </div>
      ) : push.state === "denied" ? (
        <p className={bodyText}>
          Bloqueaste las notificaciones en este navegador. Para volver a habilitarlas:
          tocá el candado en la barra de direcciones → Notificaciones → Permitir, y recargá.
        </p>
      ) : (
        <div className={stack}>
          <p className={bodyText}>
            Activalos para que te avise antes de cada evento, aunque tengas la app cerrada.
          </p>
          <button type="button" onClick={() => push.enable()} disabled={push.state === "subscribing"}
            className={compact
              ? "w-full px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2"
              : "px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2"}
            style={{ background: "var(--accent)", color: "#fff" }}>
            <FaBell size={11} />
            {push.state === "subscribing" ? "Activando…" : "Activar avisos"}
          </button>
        </div>
      )}
      {push.error && (
        <p className="q-meta mt-2" style={{ color: "var(--state-overdue)" }}>{push.error}</p>
      )}
    </section>
  );
};

export default PushSettings;
