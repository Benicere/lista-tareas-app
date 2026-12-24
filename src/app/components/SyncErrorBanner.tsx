"use client";
import React from "react";
import { useTaskContext } from "../context/TaskContext";

/**
 * Banner visible cuando el sync con el backend falla. Antes este error era
 * silencioso y causaba pérdida de datos (ver DEBUGGING_SYNC.md, hipótesis #6).
 */
const SyncErrorBanner: React.FC = () => {
  const { syncError, retrySync } = useTaskContext();
  if (!syncError) return null;

  // Un mapa y no un ternario: con el ternario, un dominio nuevo (eventos) caía
  // en la rama del otro y el banner mentía sobre qué no se guardó.
  const LABELS: Record<typeof syncError.kind, string> = {
    tasks: "tareas",
    checklists: "checklists",
    events: "eventos de la agenda",
  };
  const label = LABELS[syncError.kind] ?? "datos";

  // El `top` sale del MISMO token que le da altura a la nav, como el padding
  // del contenido: con un 68px escrito a mano, cambiar la altura de la barra
  // dejaba el banner pisándola o flotando despegado. En mobile la nav es más
  // baja, así que el token correcto es otro (lo resuelve la media query).
  return (
    <div
      role="alert"
      className="fixed inset-x-0 z-40 mx-auto max-w-[1080px] px-5 sm:px-8 q-banner-top"
    >
      <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 px-4 py-3 shadow-md flex items-center gap-3 text-sm">
        <span className="flex-1">
          <strong>No se pudieron guardar tus {label}.</strong>{" "}
          <span className="opacity-90">
            {syncError.status ? `${syncError.status} · ` : ""}
            {syncError.message}
          </span>
        </span>
        <button
          onClick={retrySync}
          className="px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
        >
          Reintentar
        </button>
      </div>
    </div>
  );
};

export default SyncErrorBanner;
