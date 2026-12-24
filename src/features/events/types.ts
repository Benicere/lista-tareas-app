/**
 * Tipos del dominio "eventos" (Agenda).
 * Single source of truth: si tocas un campo, tocas aqui.
 */

/**
 * El tipo de un evento: el ID de un documento de `event_kinds`, no una union
 * cerrada. Los tipos los edita el usuario (sumar, renombrar, borrar), asi que
 * el conjunto de valores validos no se puede escribir en el codigo.
 *
 * Un id que ya no existe (tipo borrado, o un valor del enum viejo) NO rompe
 * nada: al dibujar degrada al primer tipo del usuario (ver
 * utils/eventKinds.ts). El precio de que sea string es que el compilador ya no
 * atrapa un tipo mal escrito; a cambio, agregar un tipo dejo de ser una
 * migracion de schema.
 */
export type EventKind = string;

/**
 * Regla de repeticion. Hoy solo hay dos casos y a proposito:
 * - "none"   → el evento pasa una sola vez, en `date`.
 * - "weekly" → cae en el MISMO dia de semana y horario que `date`, cada
 *              `repeatEvery` semanas, desde `date` hasta `repeatUntil` (o para
 *              siempre).
 *
 * "Cada N semanas" cubre semana de por medio (N=2) y ciclos mas largos sin
 * agregar un modo nuevo: el caso comun (N=1) es el mismo camino de codigo con
 * el default puesto. Un "mensual" de verdad NO entra aca — "el tercer martes"
 * y "cada 4 semanas" no son lo mismo y mezclarlos daria fechas que se corren.
 *
 * Decision clave: un evento que se repite es UN SOLO documento con una regla,
 * no N copias materializadas en la base. La agenda expande la regla al dibujar
 * (ver utils/eventRecurrence.ts). Materializar 200 clases significaria 200
 * escrituras por edicion, el mismo dato en 200 lugares, y un "desactivar" que
 * tendria que borrar de a uno.
 */
export type EventRepeat = "none" | "weekly";

export interface AgendaEvent {
  id: string;
  title: string;
  /**
   * Fecha del evento en formato yyyy-MM-dd (fecha LOCAL, no UTC — ver punto 10
   * de CLAUDE.md). Si `repeat` es "weekly", es la PRIMERA aparicion: define el
   * dia de semana y desde cuando empieza a repetirse.
   */
  date: string;
  /** Minutos desde medianoche, 0..1439. Arranca aca y dura `duration`. */
  startMinutes: number;
  /** Duracion en minutos, >= 1. start + duration nunca pasa de 1440 (no cruza medianoche). */
  duration: number;
  kind: EventKind;
  notes: string;
  /** Repeticion. Los eventos viejos (sin el campo) son "none". */
  repeat: EventRepeat;
  /**
   * Cada cuantas semanas cae. 1 = todas (el default), 2 = semana de por medio,
   * 3 = cada tres. Siempre >= 1: un 0 haria un bucle infinito al expandir.
   * Solo aplica con repeat "weekly".
   */
  repeatEvery: number;
  /**
   * Ultimo dia en que se repite, yyyy-MM-dd. "" = sin fecha de corte (para
   * siempre). Solo aplica con repeat "weekly".
   */
  repeatUntil: string;
  /**
   * Interruptor on/off de la repeticion. En false el evento sigue existiendo
   * (con sus notas, su horario y su historia) pero deja de aparecer en la
   * agenda. Es lo que pidio Augusto: apagar la cursada cuando termina el
   * cuatrimestre sin perder el evento ni tener que volver a cargarlo.
   *
   * Solo tiene efecto sobre eventos que repiten: uno puntual apagado seria un
   * evento invisible e inexplicable en la agenda.
   */
  active: boolean;
  /**
   * Minutos de antelacion del aviso push. 0 = sin aviso.
   *
   * El default es 0 a proposito: una agenda que ya existia no puede empezar a
   * sonar sola porque se agrego la feature. El aviso se prende evento por
   * evento, nunca de arriba hacia abajo.
   */
  remindBefore: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Una aparicion concreta de un evento en el calendario. Para un evento sin
 * repeticion hay exactamente una; para uno semanal, una por semana.
 *
 * NO se persiste: se calcula al dibujar. El `id` es el del evento de origen —
 * editar o borrar cualquier aparicion afecta a la regla entera, que es
 * justamente lo que se quiere cuando se mueve el horario de una cursada.
 */
export interface EventOccurrence {
  event: AgendaEvent;
  /** Fecha yyyy-MM-dd de ESTA aparicion (puede diferir de event.date si repite). */
  date: string;
}

/** Payload para crear un evento desde el formulario. */
export interface NewEventInput {
  title: string;
  date: string;
  startMinutes: number;
  duration: number;
  kind?: EventKind;
  notes?: string;
  repeat?: EventRepeat;
  repeatEvery?: number;
  repeatUntil?: string;
  remindBefore?: number;
}
