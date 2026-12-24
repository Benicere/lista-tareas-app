import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { withReadMarker, withWriteMarker } from "../../../lib/syncVersion";
import { unchanged } from "../../../lib/docDiff";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";

// Cap de tamaño, mismo criterio que tasks/checklists: muy por encima de uso real.
const MAX_EVENTS = 2000;

const MINUTES_IN_DAY = 1440;
/**
 * `kind` es el ID de un documento de `event_kinds`, que el usuario edita. No
 * hay lista de valores válidos que el server pueda verificar sin una lectura
 * extra por cada POST, así que se guarda como string saneado (36 chars, el
 * largo de un $id).
 *
 * Que apunte a un tipo que ya no existe NO es un error: la agenda degrada al
 * primer tipo del usuario al dibujar (utils/eventKinds.ts). Rechazar el POST
 * sería peor — dejaría la agenda sin poder sincronizar por un tipo borrado,
 * que es exactamente el patrón del bug #2 (un dato malo envenena el batch).
 */
const MAX_KIND_ID = 36;
const REPEATS = ["none", "weekly"];
const DEFAULT_REPEAT = "none";
// 52 semanas ya es "una vez por año". El tope existe sobre todo para que un
// valor absurdo no quede guardado, no porque expandir sea caro.
const MAX_REPEAT_EVERY = 52;
// Una semana de antelación. Más que eso no es un recordatorio.
const MAX_REMIND_BEFORE = 7 * MINUTES_IN_DAY;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Documento de Appwrite → shape camelCase que espera el cliente. */
function docToEvent(d: Record<string, unknown>) {
  return {
    id: d.$id,
    title: d.title ?? "",
    date: d.date ?? "",
    start_minutes: d.start_minutes ?? 0,
    duration: d.duration ?? 60,
    kind: d.kind ?? "",
    notes: d.notes ?? "",
    repeat: d.repeat ?? DEFAULT_REPEAT,
    repeat_every: d.repeat_every ?? 1,
    repeat_until: d.repeat_until ?? "",
    // Los documentos anteriores a la repetición no tienen el atributo: se leen
    // como activos, si no desaparecerían de la agenda de golpe.
    active: d.active !== false,
    remind_before: d.remind_before ?? 0,
    created_at: d.created_at ?? null,
    updated_at: d.updated_at ?? null,
  };
}

/**
 * Payload del cliente → atributos de Appwrite, saneado.
 *
 * El clamp vive TAMBIÉN en el cliente (eventTime.clampToDay), pero el server no
 * confía en el cliente: un start fuera de rango o una duración que cruza
 * medianoche romperían el dibujo de la grilla (el patrón del bug #2: un dato
 * malo envenena el batch).
 */
function eventToDoc(e: Record<string, unknown>, userId: string) {
  const rawStart = Number(e.startMinutes);
  const start = Number.isFinite(rawStart)
    ? Math.max(0, Math.min(MINUTES_IN_DAY - 1, Math.round(rawStart)))
    : 0;

  const rawDuration = Number(e.duration);
  const duration = Number.isFinite(rawDuration)
    ? Math.max(1, Math.min(MINUTES_IN_DAY - start, Math.round(rawDuration)))
    : 60;

  const kind = String(e.kind ?? "").slice(0, MAX_KIND_ID);
  const repeat = REPEATS.includes(String(e.repeat)) ? String(e.repeat) : DEFAULT_REPEAT;

  // El corte solo existe si repite, es una fecha válida y no es anterior al
  // inicio. Un corte previo al arranque daría un evento que no aparece nunca
  // y sin nada visible en la grilla que explique por qué.
  // Un `repeat_every` de 0 o negativo colgaría el bucle de expansión en el
  // cliente: se sanea acá también, el server no confía en el cliente.
  const rawEvery = Math.round(Number(e.repeatEvery));
  const repeatEvery =
    repeat === "weekly" && Number.isFinite(rawEvery)
      ? Math.max(1, Math.min(MAX_REPEAT_EVERY, rawEvery))
      : 1;

  // Una antelación negativa avisaría DESPUÉS del evento; un valor absurdo
  // dejaría el aviso colgado por meses. Se sanea acá también.
  const rawRemind = Math.round(Number(e.remindBefore));
  const remindBefore =
    Number.isFinite(rawRemind) && rawRemind > 0
      ? Math.min(MAX_REMIND_BEFORE, rawRemind)
      : 0;

  const rawUntil = String(e.repeatUntil ?? "");
  const date = String(e.date ?? "");
  const repeatUntil =
    repeat === "weekly" && DATE_RE.test(rawUntil) && rawUntil >= date ? rawUntil : "";

  return {
    user_id: userId,
    title: String(e.title ?? "").slice(0, 300),
    date,
    start_minutes: start,
    duration,
    kind,
    notes: String(e.notes ?? "").slice(0, 2000),
    repeat,
    repeat_every: repeatEvery,
    repeat_until: repeatUntil,
    active: e.active !== false,
    remind_before: remindBefore,
    created_at: e.createdAt ?? new Date().toISOString(),
    updated_at: e.updatedAt ?? new Date().toISOString(),
  };
}

/** Compara el doc existente contra el nuevo para saltear escrituras iguales. */
// GET /api/events — devuelve todos los eventos del usuario
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const { data, version, partial } = await withReadMarker(session.userId, () =>
      appwrite.listAll(
        COLLECTIONS.events,
        [Query.equal("user_id", session.userId), Query.orderAsc("date")],
        MAX_EVENTS
      )
    );

    return jsonNoStore({
      events: data.map(docToEvent),
      // El cliente descarta la respuesta si `partial` (ver syncVersion.ts).
      syncVersion: version,
      partial,
    });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/events — sincroniza el set de eventos del usuario (diff sync)
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.events || !Array.isArray(body.events)) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  if (body.events.length > MAX_EVENTS) {
    return NextResponse.json({ error: "Demasiados eventos en un solo envío" }, { status: 413 });
  }

  const incoming = body.events as Record<string, unknown>[];
  const ids = incoming.map((e) => String(e.id ?? "")).filter(Boolean);

  if (ids.length !== incoming.length) {
    return NextResponse.json({ error: "Hay eventos sin id" }, { status: 400 });
  }
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: "Hay ids duplicados" }, { status: 400 });
  }

  // La fecha es la clave de la columna en la agenda: un formato inválido deja
  // el evento invisible para siempre (no matchea ninguna columna). Se rechaza
  // acá en vez de guardar basura en silencio.
  const fechaInvalida = incoming.find((e) => !DATE_RE.test(String(e.date ?? "")));
  if (fechaInvalida) {
    return NextResponse.json(
      { error: `Fecha inválida en "${String(fechaInvalida.title ?? "").slice(0, 40)}"` },
      { status: 400 }
    );
  }

  try {
    const existing = await appwrite.listAll(
      COLLECTIONS.events,
      [Query.equal("user_id", session.userId)],
      MAX_EVENTS
    );
    const existingById = new Map(existing.map((d) => [d.$id, d]));

    // Seguridad (IDOR): mismo razonamiento que en /api/tasks — el $id es global,
    // así que cualquier id que exista en la DB y no sea del usuario de la sesión
    // es ajeno y no se puede pisar.
    const foreignCandidates = ids.filter((id) => !existingById.has(id));
    if (foreignCandidates.length > 0) {
      const checks = await Promise.all(
        foreignCandidates.map(async (id) => {
          const doc = await appwrite.find(COLLECTIONS.events, id);
          return doc && doc.user_id !== session.userId;
        })
      );
      if (checks.some(Boolean)) {
        return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
      }
    }

    const nextIds = new Set(ids);
    const toDelete = existing.filter((d) => !nextIds.has(d.$id));

    const writes: { id: string; data: Record<string, unknown>; isNew: boolean }[] = [];
    for (const e of incoming) {
      const id = String(e.id);
      const data = eventToDoc(e, session.userId);
      const prev = existingById.get(id);
      if (prev && unchanged(prev, data)) continue;
      writes.push({ id, data, isNew: !prev });
    }

    if (writes.length === 0 && toDelete.length === 0) {
      return NextResponse.json({ ok: true, written: 0, deleted: 0, unchanged: incoming.length });
    }

    await withWriteMarker(session.userId, async () => {
      for (const w of writes) {
        if (w.isNew) {
          await appwrite.create(COLLECTIONS.events, w.id, w.data);
        } else {
          await appwrite.update(COLLECTIONS.events, w.id, w.data);
        }
      }
      for (const d of toDelete) {
        await appwrite.removeIfExists(COLLECTIONS.events, d.$id);
      }
    });

    return NextResponse.json({
      ok: true,
      written: writes.length,
      deleted: toDelete.length,
      unchanged: incoming.length - writes.length,
    });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// DELETE /api/events?id=xxx — elimina un evento
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  try {
    const doc = await appwrite.find(COLLECTIONS.events, id);
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }
    await appwrite.remove(COLLECTIONS.events, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
