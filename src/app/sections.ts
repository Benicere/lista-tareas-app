/**
 * Las secciones de la app — UN dato en UN solo lugar.
 *
 * De aca leen: el nav de escritorio, el drawer mobile, el titulo de la barra
 * mobile, el ancho que le toca a cada seccion (TaskApp) y la validacion del
 * hash de la URL (useHashSection).
 *
 * Vive en un modulo propio y no adentro de Navbar porque el context tambien
 * las necesita (para validar el hash) y Navbar importa el context: ponerlas
 * en el componente creaba un import circular. Ademas conceptualmente son del
 * dominio, no de la barra que las dibuja.
 */
import {
  FaRegCalendarAlt, FaListUl,
  FaPlus, FaChartBar, FaBrain, FaToolbox,
} from "react-icons/fa";

export interface NavSection {
  id: string;
  label: string;
  /**
   * Etiqueta corta para el nav de escritorio, donde el ancho escasea. Si
   * falta se usa `label`: repetir el mismo texto en los dos obligaba a
   * renombrar en dos lugares y a que alguien se olvidara de uno.
   */
  short?: string;
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  /**
   * `"full"` = la seccion quiere todo el ancho de la pantalla (un calendario,
   * no una columna de lectura). Se declara aca y no con un `if` adentro de
   * TaskApp: asi sumar una seccion obliga a decidirlo donde las secciones se
   * declaran, en vez de agregar un id a una lista de strings en otro archivo.
   */
  layout?: "full";
}

/**
 * La agenda es UNA sola seccion. "Sumar Evento" era la segunda y se fue el
 * 2026-09-21: cargar un evento se hace tocando la franja donde va, adentro del
 * calendario. Un formulario aparte obligaba a salir de la grilla, escribir la
 * fecha y la hora a mano, y volver a buscar la semana para confirmar.
 */
export const NAV_AGENDA: NavSection[] = [
  { id: "agenda", label: "Agenda", icon: FaRegCalendarAlt, layout: "full" },
];

export const NAV_TAREAS: NavSection[] = [
  { id: "tareas",       label: "Tareas",       icon: FaListUl },
  { id: "nuevaTarea",   label: "Nueva tarea",  icon: FaPlus, short: "+ Nueva" },
  { id: "estadisticas", label: "Estadísticas", icon: FaChartBar },
  { id: "analizador",   label: "Analizador",   icon: FaBrain },
  { id: "herramientas", label: "Herramientas", icon: FaToolbox },
];

export const ALL_SECTIONS: NavSection[] = [...NAV_AGENDA, ...NAV_TAREAS];

/** La seccion que arranca cuando la URL no dice otra cosa. */
export const DEFAULT_SECTION = "tareas";

/** La seccion con ese id, o undefined si no existe. */
export const sectionById = (id: string) => ALL_SECTIONS.find((s) => s.id === id);

/**
 * Si ese id es una seccion real. Lo usa el hash de la URL: un `#loquesea`
 * escrito a mano no puede dejar la app mostrando una seccion inexistente.
 */
export const isSectionId = (id: string) => ALL_SECTIONS.some((s) => s.id === id);
