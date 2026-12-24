import { NextRequest, NextResponse } from "next/server";
import { appwrite, Query, COLLECTIONS } from "../../../../lib/appwriteServer";
import { sendToUser, pushConfigurado } from "../../../../lib/webPush";
import { AgendaEvent } from "../../../../features/events/types";
import {
  dueReminders,
  reminderKey,
  reminderBody,
} from "../../../../features/events/utils/eventReminders";
import { formatRange } from "../../../../features/events/utils/eventTime";

/**
 * POST /api/push/dispatch — revisa qué avisos tocan y los manda.
 *
 * Lo llama el disparador del VPS cada pocos minutos. Es el ÚNICO endpoint sin
 * sesión de usuario: se autentica con un secreto compartido.
 *
 * Por qué la lógica vive acá y no en el script del VPS: así el script es diez
 * líneas de `curl` y toda la decisión (qué avisar, a quién, sin repetir) usa
 * el mismo código que la app. Si el cálculo viviera allá, habría dos fuentes
 * de verdad y la pantalla podría decir una cosa y el aviso llegar a otra hora.
 * También significa que el VPS no necesita credenciales de la base.
 */

/** Cuánto hacia atrás mira, en minutos. Debe cubrir el intervalo del cron. */
const DEFAULT_WINDOW = 6;

/** Tope de usuarios por corrida, para que una llamada no se eternice. */
const MAX_USERS = 200;

/** Doc de Appwrite → AgendaEvent, igual que hace el cliente al leer. */
function docToEvent(d: Record<string, unknown>): AgendaEvent {
  return {
    id: String(d.$id),
    title: String(d.title ?? ""),
    date: String(d.date ?? ""),
    startMinutes: Number(d.start_minutes ?? 0),
    duration: Number(d.duration ?? 60),
    // Resto del enum viejo: el default era "puntual", un valor que ya no
    // significa nada (el tipo es el $id de un documento de `event_kinds`).
    // El aviso push no mira el kind, asi que inventarlo no rompia nada — pero
    // dejaba escrito que el enum sigue vivo. Vacio es lo honesto.
    kind: String(d.kind ?? ""),
    notes: String(d.notes ?? ""),
    repeat: d.repeat === "weekly" ? "weekly" : "none",
    repeatEvery: Number(d.repeat_every ?? 1),
    repeatUntil: String(d.repeat_until ?? ""),
    active: d.active !== false,
    remindBefore: Number(d.remind_before ?? 0),
    createdAt: String(d.created_at ?? ""),
    updatedAt: String(d.updated_at ?? ""),
  };
}

/**
 * Comparación en tiempo constante: un `===` sobre el secreto filtra su
 * contenido por el tiempo que tarda en fallar. Mismo criterio que el resto de
 * la auth del proyecto.
 */
function secretoValido(recibido: string, esperado: string): boolean {
  if (recibido.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < recibido.length; i++) {
    diff |= recibido.charCodeAt(i) ^ esperado.charCodeAt(i);
  }
  return diff === 0;
}

export async function POST(req: NextRequest) {
  const esperado = process.env.PUSH_DISPATCH_SECRET;
  // Sin secreto configurado el endpoint queda CERRADO, no abierto. Es el
  // criterio opuesto al del rate limit (que prefiere dejar pasar antes que
  // romper el login): acá una puerta abierta deja que cualquiera dispare
  // notificaciones a todos los usuarios.
  if (!esperado) {
    return NextResponse.json({ error: "Dispatch no configurado" }, { status: 503 });
  }

  const recibido = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!recibido || !secretoValido(recibido, esperado)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  if (!pushConfigurado()) {
    return NextResponse.json({ error: "Web Push no configurado" }, { status: 503 });
  }

  const body = await req.json().catch(() => null);

  // La hora LOCAL del usuario entra como dato, NO se deriva de la del server:
  // Vercel corre en UTC y en ART (UTC-3) derivarla acá correría todos los
  // avisos 3 horas. Es el bug de fecha corrida del punto 11 de CLAUDE.md.
  const nowDateKey = String(body?.nowDateKey ?? "");
  const nowMinutes = Number(body?.nowMinutes);
  const window = Number(body?.windowMinutes ?? DEFAULT_WINDOW);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(nowDateKey)) {
    return NextResponse.json({ error: "Falta nowDateKey (yyyy-MM-dd local)" }, { status: 400 });
  }
  if (!Number.isFinite(nowMinutes) || nowMinutes < 0 || nowMinutes > 1439) {
    return NextResponse.json({ error: "nowMinutes inválido (0..1439)" }, { status: 400 });
  }

  const dryRun = body?.dryRun === true;

  try {
    // Sólo los eventos que tienen aviso configurado: sin este filtro se leería
    // la agenda entera de todos los usuarios en cada corrida.
    const docs = await appwrite.listAll(
      COLLECTIONS.events,
      [Query.greaterThan("remind_before", 0)],
      5000
    );

    // Agrupar por usuario: un usuario, una lista de eventos, un envío.
    const porUsuario = new Map<string, AgendaEvent[]>();
    for (const d of docs) {
      const uid = String(d.user_id ?? "");
      if (!uid) continue;
      const list = porUsuario.get(uid);
      if (list) list.push(docToEvent(d));
      else porUsuario.set(uid, [docToEvent(d)]);
    }

    let checked = 0;
    let sent = 0;
    let skipped = 0;
    const detalle: { userId: string; event: string; date: string }[] = [];

    for (const [userId, events] of [...porUsuario].slice(0, MAX_USERS)) {
      const avisos = dueReminders(events, nowDateKey, nowMinutes, window);
      checked += avisos.length;

      for (const aviso of avisos) {
        // La hora entra en la clave: si el evento se mueve dentro del mismo
        // día después de que su aviso salió, el nuevo horario es un aviso
        // distinto y tiene que sonar.
        const key = reminderKey(
          aviso.event.id,
          aviso.occurrenceDate,
          aviso.event.startMinutes
        );

        // Anti-duplicado: el cron corre cada pocos minutos y la ventana hace
        // que el mismo aviso pueda caer dos veces. La marca se CREA antes de
        // enviar — si se creara después, dos corridas simultáneas mandarían
        // ambas. Que el id sea determinístico hace que la segunda choque.
        if (!dryRun) {
          const yaAvisado = await appwrite.find(COLLECTIONS.eventRemindersSent, key);
          if (yaAvisado) {
            skipped++;
            continue;
          }
          try {
            await appwrite.create(COLLECTIONS.eventRemindersSent, key, {
              user_id: userId,
              event_id: aviso.event.id,
              occurrence_date: aviso.occurrenceDate,
              sent_at: new Date().toISOString(),
            });
          } catch {
            // Otra corrida ganó la carrera y creó la marca primero: el aviso
            // es suyo, no se manda dos veces.
            skipped++;
            continue;
          }

          await sendToUser(userId, {
            title: aviso.event.title || "Evento de la agenda",
            body: `${reminderBody(aviso.minutesUntilStart)} · ${formatRange(
              aviso.event.startMinutes,
              aviso.event.duration
            )}`,
            tag: key,
            url: "/",
          });
        }

        sent++;
        detalle.push({
          userId,
          event: aviso.event.title,
          date: aviso.occurrenceDate,
        });
      }
    }

    return NextResponse.json({ ok: true, checked, sent, skipped, dryRun, detalle });
  } catch (e) {
    // El disparador es una máquina: si el error no viaja en la respuesta, nadie
    // lo ve nunca (no hay usuario mirando ni consola abierta del lado del VPS).
    const msg = e instanceof Error ? e.message : "Error en el dispatch";
    console.error("[push/dispatch]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
