"use client";
/**
 * Escucha una media query desde JS.
 *
 * El resto de la app resuelve lo responsive con clases `md:` de Tailwind, que
 * alcanza cuando sólo cambia el estilo. Acá hace falta el valor en JS porque
 * la agenda cambia QUÉ renderiza según el ancho: en mobile muestra 3 días en
 * vez de 7, y eso decide el recorte del array de días, no una clase CSS.
 *
 * Va con `useSyncExternalStore` y NO con `useState(false)` + un efecto que
 * corrige. Esa version arrancaba afirmando "esto es escritorio" y se
 * desdecia un render despues, y cada consumidor tenia que esquivar esa
 * mentira por su cuenta: el panel de la agenda derivaba su estado en vez de
 * sincronizarlo con un efecto, y el modal de evento necesitaba una ref leida
 * dentro de un rAF para no enfocar el titulo (y abrir el teclado) en un celu.
 * Dos rodeos distintos, cada uno con su parrafo explicando el mismo problema —
 * el patron que este proyecto ya conoce: un dato que hay que recordar en N
 * lugares se desincroniza. Aca `getSnapshot` corre DURANTE el render, asi que
 * el primer render del cliente ya trae el ancho real y no hay nada que
 * esquivar.
 *
 * El snapshot del server sigue siendo `false`: React admite un valor distinto
 * en el server a proposito, asi que no hay mismatch de hidratacion.
 */
import { useSyncExternalStore, useCallback } from "react";

/**
 * "Pantalla angosta": el MISMO corte donde la nav pasa a hamburguesa (el `md`
 * de Tailwind y el `@media (min-width: 768px)` de globals.css).
 *
 * Vive acá con nombre porque antes la agenda usaba 640px por su cuenta: entre
 * 641 y 767 la nav ya era la mobile pero la agenda se creía de escritorio —
 * abría el panel como columna fija y apagaba el swipe en un ancho que es de
 * tablet táctil. Dos números sin relación declarada en archivos distintos.
 *
 * Si alguna vista necesita un corte propio, que declare el suyo con nombre al
 * lado de éste, en vez de escribir un número suelto.
 */
export const NARROW_QUERY = "(max-width: 767px)";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query]
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    // En el server no hay `window` y no hay ancho que medir. `false` es el
    // mismo default de antes, pero ahora dura un solo render del server en vez
    // de filtrarse al primer render del cliente.
    () => false
  );
}
