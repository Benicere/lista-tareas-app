"use client";
import React from "react";
import { FaExternalLinkAlt } from "react-icons/fa";

const HERRAMIENTAS_URL = "https://utilidades-theta.vercel.app/";

/**
 * Sección que embebe la app de Utilidades dentro de la Lista mediante iframe.
 * El iframe llena el espacio disponible debajo del navbar. Se mantiene un
 * link "Abrir en pestaña aparte" por si el usuario prefiere la otra app
 * en su propia ventana (más espacio, mejor para tareas largas).
 */
const HerramientasSection: React.FC = () => {
  return (
    <div className="flex flex-col" style={{ height: "calc(100vh - 140px)" }}>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h1 className="q-h1" style={{ color: "var(--text-primary)" }}>Herramientas</h1>
          <p className="q-meta mt-1">Utilidades embebidas — también podés abrirlas en otra pestaña.</p>
        </div>
        <a
          href={HERRAMIENTAS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="q-icon-btn gap-1.5 px-3 text-xs !rounded-md !w-auto"
          title="Abrir en nueva pestaña"
        >
          <FaExternalLinkAlt size={10} /> Abrir aparte
        </a>
      </div>

      <iframe
        src={HERRAMIENTAS_URL}
        title="Herramientas"
        className="w-full flex-1 rounded-xl border"
        style={{
          background: "var(--surface-card)",
          borderColor: "var(--border-default)",
          minHeight: 500,
        }}
        // sandbox dejado abierto: la app destino es tuya, confías en ella.
        // Si en el futuro cambia el dueño, conviene restringir con
        // sandbox="allow-scripts allow-forms allow-same-origin".
      />
    </div>
  );
};

export default HerramientasSection;
