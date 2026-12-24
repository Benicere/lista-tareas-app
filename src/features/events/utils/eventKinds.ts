/**
 * Tipos de evento — la paleta de la agenda.
 *
 * Antes eran cinco constantes en este archivo y un `enum` en la base. Ahora los
 * edita el usuario (sumar, renombrar, borrar, recolorear) y viven en la
 * coleccion `event_kinds`, una fila por tipo. Lo que queda aca es la LOGICA
 * pura: los tipos con los que arranca una cuenta, la derivacion del relleno
 * traslucido, y la busqueda que nunca tira.
 *
 * Teoria de color de la semilla (decidida con Augusto):
 * - Fijo     azul indigo   → estructura, institucion, lo que no se mueve (una clase).
 * - Rutina   verde salvia  → repeticion saludable, habito. Reusa --state-done.
 * - Puntual  ambar         → "pasa una sola vez, prestale atencion". Reusa --priority-media.
 * - Social   rosa magenta  → calido, no-productivo: se separa de un plumazo del bloque de obligaciones.
 * - Personal violeta       → reservado para vos. Reusa --priority-critica.
 *
 * El relleno del bloque en la grilla (`soft`) se DERIVA del color, no se
 * guarda: guardar los dos seria el mismo dato en dos lugares, y al recolorear
 * un tipo habria que acordarse de recalcular el segundo.
 */
import { EventKind } from "../types";

export interface EventKindStyle {
  /** Id del documento en `event_kinds`. Es lo que guarda `event.kind`. */
  id: EventKind;
  label: string;
  /** Color solido: filo izquierdo del bloque, dot de la leyenda. */
  color: string;
  /** Relleno traslucido del area del evento. Derivado de `color`. */
  soft: string;
}

/** Cuantos tipos puede tener una cuenta. Mas que esto es una leyenda ilegible. */
export const MAX_EVENT_KINDS = 20;
export const MAX_KIND_NAME = 40;

/** Hex de 6 digitos, con el `#`. Es lo unico que acepta el color picker nativo. */
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX_RE.test(value.trim());

/** Color de reserva cuando lo que llega no es un hex usable. */
export const FALLBACK_KIND_COLOR = "#6B7280";

/**
 * Los tipos con los que arranca una cuenta nueva. No son "los tipos validos":
 * son una semilla. El usuario los renombra, los borra o suma los suyos.
 *
 * El `name` viaja al server tal cual y el indice unico (user_id, name) es el
 * que impide dos "Fijo".
 */
export const SEED_EVENT_KINDS: { name: string; color: string }[] = [
  { name: "Fijo",     color: "#4F6BED" },
  { name: "Rutina",   color: "#5C8B7B" },
  { name: "Puntual",  color: "#D97706" },
  { name: "Social",   color: "#C2557A" },
  { name: "Personal", color: "#7C3AED" },
];

/**
 * Colores que ofrece el selector al crear un tipo. Son los cinco de la semilla
 * mas cinco que contrastan con ellos: alcanza para que dos tipos nuevos no
 * salgan del mismo color por accidente, sin convertir la eleccion en un trabajo.
 */
export const KIND_COLOR_CHOICES = [
  "#4F6BED", "#5C8B7B", "#D97706", "#C2557A", "#7C3AED",
  "#0EA5E9", "#DC2626", "#16A34A", "#A16207", "#475569",
];

/**
 * `#RRGGBB` → `rgba(r, g, b, alpha)`.
 *
 * El bloque del evento se rellena con el mismo tono al 16% para que el area
 * coloreada no compita con el texto. Se deriva en vez de guardarse: un `soft`
 * persistido se desincroniza del `color` en cuanto alguien recolorea el tipo.
 */
export function softColor(hex: string, alpha = 0.16): string {
  const clean = isHexColor(hex) ? hex.trim() : FALLBACK_KIND_COLOR;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Fila cruda de `event_kinds` (lo que devuelve /api/event-kinds). */
export interface EventKindRow {
  id: string;
  name: string;
  color: string;
  order: number;
}

/** Fila del server → estilo dibujable. Sanea el color, nunca tira. */
export function toKindStyle(row: EventKindRow): EventKindStyle {
  const color = isHexColor(row.color) ? row.color.trim() : FALLBACK_KIND_COLOR;
  return { id: row.id, label: row.name, color, soft: softColor(color) };
}

/**
 * El estilo de un `kind` dentro de una lista de tipos.
 *
 * NUNCA tira y nunca devuelve undefined: un evento cuyo tipo fue borrado (o un
 * `kind` viejo del enum, de antes de que los tipos fueran editables) cae al
 * primer tipo de la lista. Dibujarlo gris y seguir es infinitamente mejor que
 * romper la grilla entera por un dato huerfano — es el mismo criterio que
 * `jsonField.ts` degradando a array vacio.
 */
export function kindStyleIn(kinds: EventKindStyle[], kind: unknown): EventKindStyle {
  const found = kinds.find((k) => k.id === kind);
  if (found) return found;
  if (kinds.length > 0) return kinds[0];
  return { id: "", label: "Sin tipo", color: FALLBACK_KIND_COLOR, soft: softColor(FALLBACK_KIND_COLOR) };
}

/**
 * El tipo que trae puesto un evento nuevo: el primero de la lista.
 *
 * Es el que el usuario ve arriba de todo, y como el orden lo decide el, el
 * default es su decision y no una constante nuestra.
 */
export function defaultKindId(kinds: EventKindStyle[]): EventKind {
  return kinds.length > 0 ? kinds[0].id : "";
}

/**
 * Sanea el nombre de un tipo. Devuelve "" si no queda nada usable.
 * El recorte va acá y en el server: el cliente no es de fiar.
 */
export function cleanKindName(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_KIND_NAME) : "";
}

/**
 * Sanea un `kind` que llega de afuera (el server, un backup, un dato del enum
 * viejo). No lo valida contra la lista de tipos: el que sanea el borde del sync
 * no la tiene, y aunque la tuviera, pisar un id desconocido con un default
 * perderia la intencion original si ese tipo vuelve a existir.
 *
 * Solo garantiza que sea un string que entre en el atributo (36 chars, el largo
 * de un $id de Appwrite). Lo que no matchea ningun tipo se DIBUJA con el
 * primero del usuario, que es decision de kindStyleIn y no de este saneo.
 */
export function coerceKindId(value: unknown): EventKind {
  return typeof value === "string" ? value.trim().slice(0, 36) : "";
}

/**
 * Los cinco valores del `enum` que `events.kind` tenia antes del 2026-09-21,
 * mapeados al NOMBRE del tipo sembrado que los reemplazo.
 *
 * No es una lista de valores validos (esa no existe: los tipos los edita el
 * usuario). Es un diccionario de traduccion de un formato muerto, y por eso
 * puede vivir hardcodeado: el enum viejo ya no crece.
 */
const LEGACY_KIND_NAMES: Record<string, string> = {
  fijo: "Fijo",
  rutina: "Rutina",
  puntual: "Puntual",
  social: "Social",
  personal: "Personal",
};

/**
 * Traduce un `kind` del enum viejo al $id del tipo que le corresponde a ESTE
 * usuario, buscandolo por nombre entre sus tipos.
 *
 * Existe porque un backup exportado antes del 2026-09-21 trae `kind: "fijo"`, y
 * restaurarlo crudo mete el string muerto en la base: el evento se sigue
 * dibujando (kindStyleIn degrada al primer tipo) pero PIERDE su tipo real y
 * aparece con el color equivocado, indistinguible de lo demas. Le paso a los 7
 * eventos de Augusto: los examenes "Puntual" quedaron pintados de "Fijo".
 *
 * Solo traduce lo que reconoce. Un id que ya apunta a un tipo, o un valor
 * desconocido, pasan intactos: pisarlos con un default perderia la intencion
 * original si ese tipo vuelve a existir (invariante 10undecies).
 */
export function migrateLegacyKind(value: unknown, kinds: EventKindStyle[]): EventKind {
  const id = coerceKindId(value);
  if (!id) return id;
  // Ya es un id valido: no hay nada que traducir.
  if (kinds.some((k) => k.id === id)) return id;

  const nombre = LEGACY_KIND_NAMES[id.toLowerCase()];
  if (!nombre) return id;

  const destino = kinds.find((k) => k.label.toLowerCase() === nombre.toLowerCase());
  return destino ? destino.id : id;
}
