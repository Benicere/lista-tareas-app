/**
 * Que avisos hay que mandar en un momento dado. Funcion pura: entran eventos y
 * un instante, salen los avisos a enviar. Sin red, sin base, sin React.
 *
 * Vive aca y no en el disparador para que la regla sea UNA sola: la UI muestra
 * "te aviso 15 minutos antes" usando el mismo calculo que decide el envio. Si
 * viviera en el script del server, la pantalla y el aviso podrian discrepar y
 * nadie se enteraria hasta que sonara a la hora equivocada.
 *
 * ── Zona horaria ──────────────────────────────────────────────────────────────
 * Los eventos guardan hora LOCAL (`date` yyyy-MM-dd local + minutos desde
 * medianoche). El disparador corre en un server que casi con seguridad esta en
 * UTC. Por eso NADA aca construye un instante a partir de la hora del sistema:
 * se recibe "que hora local es" como dato de entrada (`nowDateKey` +
 * `nowMinutes`), y quien llama es responsable de calcularlo en la zona del
 * usuario. Derivarlo de `new Date()` en el server correria los avisos 3 horas
 * en ART — el bug de fecha corrida que este proyecto ya tuvo dos veces
 * (ver punto 11 de CLAUDE.md).
 */
import { AgendaEvent } from "../types";
import { expandEvent } from "./eventRecurrence";
import { addDays, fromDateKey, toDateKey, MINUTES_IN_DAY } from "./eventTime";

/** Opciones que ofrece la UI. 0 = sin aviso. */
export const REMINDER_CHOICES = [
  { value: 0, label: "Sin aviso" },
  { value: 5, label: "5 minutos antes" },
  { value: 10, label: "10 minutos antes" },
  { value: 15, label: "15 minutos antes" },
  { value: 30, label: "30 minutos antes" },
  { value: 60, label: "1 hora antes" },
  { value: 120, label: "2 horas antes" },
  { value: 1440, label: "1 día antes" },
];

/** Tope: mas de una semana de antelacion no es un recordatorio, es otra cosa. */
export const MAX_REMIND_BEFORE = 7 * MINUTES_IN_DAY;

/**
 * Antelacion saneada. UN solo lugar donde se decide, igual que repeatEveryOf:
 * un valor negativo avisaria DESPUES del evento, y un dato viejo (sin el
 * campo) vale 0 = sin aviso.
 */
export function remindBeforeOf(e: Pick<AgendaEvent, "remindBefore">): number {
  const raw = Math.round(Number(e.remindBefore));
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(MAX_REMIND_BEFORE, raw);
}

/** Tiene aviso configurado. */
export function hasReminder(e: AgendaEvent): boolean {
  return remindBeforeOf(e) > 0;
}

/** Un aviso concreto a enviar. */
export interface DueReminder {
  event: AgendaEvent;
  /** Fecha yyyy-MM-dd de la aparicion que se avisa. */
  occurrenceDate: string;
  /** Minutos que faltan para que empiece, ya redondeados. */
  minutesUntilStart: number;
}

/**
 * Clave de "ya avise esto". Por APARICION y no por evento: una clase semanal
 * tiene que avisar todas las semanas, asi que la fecha forma parte de la clave.
 * Deterministica a proposito — sirve como `$id` del documento, y entonces
 * mandar dos veces el mismo aviso choca contra el id en vez de duplicarse.
 *
 * Incluye la HORA del evento, no solo el dia. Sin eso, mover un evento el
 * mismo dia despues de que su aviso ya salio deja la marca vieja tapando al
 * aviso nuevo: el usuario cambia la clase de las 9 a las 11 y no le suena
 * nada. La marca representa "ya avise de ESTE evento, a ESTA hora, ESTE dia";
 * si cualquiera de los tres cambia, es un aviso distinto.
 *
 * El formato esta atado a un limite de Appwrite: el `$id` acepta 36 chars y
 * solo [a-zA-Z0-9_]. Se compacta: uuid sin guiones recortado a 20 + fecha sin
 * guiones (8) + minuto de inicio (hasta 4) + 2 separadores = 35 como maximo.
 * Los 20 hex del uuid siguen siendo unicos de sobra en la agenda de una
 * persona.
 */
export function reminderKey(
  eventId: string,
  occurrenceDate: string,
  startMinutes: number
): string {
  const id = eventId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20);
  const fecha = occurrenceDate.replace(/-/g, "");
  const hora = Math.max(0, Math.round(Number(startMinutes) || 0));
  return `${id}_${fecha}_${hora}`;
}

/**
 * Avisos que corresponden mandar en este momento.
 *
 * @param events      todos los eventos del usuario.
 * @param nowDateKey  fecha LOCAL de hoy (yyyy-MM-dd) en la zona del usuario.
 * @param nowMinutes  minutos desde medianoche LOCAL, ahora.
 * @param windowMinutes cada cuanto corre el disparador. La ventana existe
 *   porque el disparador no corre en el instante exacto: si corre cada 5
 *   minutos y el aviso caia en el minuto 3, sin ventana no se manda NUNCA.
 *   Se mira hacia atras, no hacia adelante: mejor un aviso 2 minutos tarde que
 *   uno 4 minutos temprano.
 */
export function dueReminders(
  events: AgendaEvent[],
  nowDateKey: string,
  nowMinutes: number,
  windowMinutes = 5
): DueReminder[] {
  const hoy = fromDateKey(nowDateKey);
  if (!hoy) return [];

  const out: DueReminder[] = [];
  const window = Math.max(1, Math.round(windowMinutes));

  for (const e of events) {
    const before = remindBeforeOf(e);
    if (before <= 0) continue;

    // Rango de apariciones que podrian estar en ventana. Con antelacion de un
    // dia, el evento a avisar es el de MAÑANA, asi que no alcanza con mirar hoy.
    const desde = nowDateKey;
    const hasta = toDateKey(addDays(hoy, Math.ceil(before / MINUTES_IN_DAY) + 1));

    for (const occ of expandEvent(e, desde, hasta)) {
      const occDate = fromDateKey(occ.date);
      if (!occDate) continue;

      // Minutos desde ahora hasta el inicio de ESA aparicion. Se cuenta en
      // dias enteros + minutos del dia: aritmetica de calendario local, sin
      // pasar nunca por un timestamp (que reintroduciria la zona horaria).
      const diasHasta = Math.round((occDate.getTime() - hoy.getTime()) / 86400000);
      const minutesUntilStart = diasHasta * MINUTES_IN_DAY + e.startMinutes - nowMinutes;

      // El momento de avisar es cuando faltan exactamente `before` minutos.
      // Como el disparador corre cada `window`, se acepta el rango
      // (before - window, before]. Un aviso que ya paso de largo NO se manda:
      // recibir "en 15 minutos tenes clase" cuando la clase empezo hace media
      // hora es peor que no recibir nada.
      if (minutesUntilStart <= before && minutesUntilStart > before - window) {
        out.push({ event: e, occurrenceDate: occ.date, minutesUntilStart });
      }
    }
  }

  return out;
}

/** "en 15 minutos" / "en 1 h" / "ahora" — el cuerpo de la notificacion. */
export function reminderBody(minutesUntilStart: number): string {
  const m = Math.round(minutesUntilStart);
  if (m <= 0) return "Empieza ahora";
  if (m < 60) return `Empieza en ${m} minuto${m === 1 ? "" : "s"}`;
  if (m < MINUTES_IN_DAY) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    if (rest === 0) return `Empieza en ${h} hora${h === 1 ? "" : "s"}`;
    return `Empieza en ${h} h ${rest} min`;
  }
  const d = Math.round(m / MINUTES_IN_DAY);
  return `Empieza en ${d} día${d === 1 ? "" : "s"}`;
}

/** Etiqueta para la UI: "Te aviso 15 minutos antes". */
export function reminderLabel(e: Pick<AgendaEvent, "remindBefore">): string {
  const before = remindBeforeOf(e);
  if (before <= 0) return "";
  const choice = REMINDER_CHOICES.find((c) => c.value === before);
  if (choice) return `Te aviso ${choice.label.toLowerCase().replace(/^sin aviso$/, "")}`.trim();
  if (before < 60) return `Te aviso ${before} minutos antes`;
  if (before % MINUTES_IN_DAY === 0) {
    const d = before / MINUTES_IN_DAY;
    return `Te aviso ${d} día${d === 1 ? "" : "s"} antes`;
  }
  const h = Math.floor(before / 60);
  return `Te aviso ${h} h antes`;
}
