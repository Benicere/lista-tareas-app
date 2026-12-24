"use client";
/**
 * La seccion abierta, guardada en el hash de la URL (#agenda).
 *
 * Por que la URL y no localStorage: un F5 en la Agenda te devolvia a Tareas,
 * porque la seccion vivia solo en memoria. La URL es el lugar natural de "en
 * que parte de la app estoy" — sobrevive al refresh sin sumar un segundo lugar
 * donde vive el estado, funciona con Atras/Adelante del navegador, y de yapa
 * deja marcar o compartir un link directo a la agenda.
 *
 * Ademas NO es dato del dominio, asi que no toca la regla del proyecto de no
 * meter localStorage para tareas/checklists/categorias (invariante #1).
 *
 * El hash y no el path: la app es una sola pantalla con secciones, no rutas de
 * Next. Con el path habria que crear una ruta por seccion y montar el arbol
 * entero en cada una, que es mucho mas cambio para el mismo resultado.
 */
import { useState, useEffect, useCallback } from "react";

/** Lee el hash actual, saneado. Devuelve "" si no hay o no es valido. */
function readHash(isValid: (id: string) => boolean): string {
  if (typeof window === "undefined") return "";
  const raw = decodeURIComponent(window.location.hash.replace(/^#/, "")).trim();
  return isValid(raw) ? raw : "";
}

/**
 * @param fallback seccion a mostrar cuando la URL no dice nada util.
 * @param isValid  que ids se aceptan. Se pasa de afuera para que la lista de
 *   secciones siga viviendo en UN solo lugar (Navbar): un hash inventado a
 *   mano (#borrartodo) no puede dejar la app en una seccion inexistente.
 */
export function useHashSection(
  fallback: string,
  isValid: (id: string) => boolean
): [string, (id: string) => void] {
  // Arranca en el fallback y se corrige apenas monta: durante el SSR no hay
  // `window`, y leer el hash directo en el useState desincroniza la
  // hidratacion (el server renderiza "tareas" y el cliente otra cosa).
  const [section, setSection] = useState(fallback);

  useEffect(() => {
    const aplicar = () => setSection(readHash(isValid) || fallback);
    aplicar();
    // Atras/Adelante del navegador tambien cambian la seccion.
    window.addEventListener("hashchange", aplicar);
    return () => window.removeEventListener("hashchange", aplicar);
  }, [fallback, isValid]);

  const go = useCallback(
    (id: string) => {
      setSection(id);
      if (typeof window === "undefined") return;
      const nuevo = `#${id}`;
      if (window.location.hash === nuevo) return;
      // `replaceState` y no asignar location.hash: navegar entre secciones no
      // deberia llenar el historial de entradas que hay que deshacer una por
      // una para salir de la app.
      window.history.replaceState(null, "", nuevo);
    },
    []
  );

  return [section, go];
}
