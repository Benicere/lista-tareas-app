import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { withReadMarker, withWriteMarker } from "../../../lib/syncVersion";
import { serializeJson, parseJsonArray, jsonFieldTooLarge } from "../../../lib/jsonField";
import { unchanged } from "../../../lib/docDiff";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";

// Cap de tamaño: uso humano, 2000 es ~10x lo que cualquier usuario real
// tendría (ver §S4).
const MAX_TASKS = 2000;

/** Documento de Appwrite → shape camelCase que espera el cliente. */
function docToTask(d: Record<string, unknown>) {
  return {
    id: d.$id,
    text: d.text ?? "",
    completed: d.completed ?? false,
    failed: d.failed ?? false,
    category: d.category ?? "",
    priority: d.priority ?? "media",
    due_date: d.due_date ?? null,
    notes: d.notes ?? "",
    list_type: d.list_type ?? "hoy",
    estimated_time: d.estimated_time ?? 0,
    actual_time: d.actual_time ?? 0,
    time_mode: d.time_mode ?? "limit",
    time_tracking: d.time_tracking ?? false,
    time_start: d.time_start ?? null,
    subtasks: parseJsonArray(d.subtasks),
    task_order: d.task_order ?? 0,
    expanded: d.expanded ?? false,
    created_at: d.created_at ?? null,
    completed_at: d.completed_at ?? null,
  };
}

/** Payload del cliente → atributos de Appwrite. */
function taskToDoc(t: Record<string, unknown>, userId: string) {
  return {
    user_id: userId,
    text: String(t.text ?? ""),
    completed: t.completed ?? false,
    failed: t.failed ?? false,
    category: t.category ?? "",
    priority: t.priority ?? "media",
    due_date: t.dueDate ?? null,
    notes: t.notes ?? "",
    list_type: t.listType ?? "hoy",
    estimated_time: t.estimatedTime ?? 0,
    actual_time: t.actualTime ?? 0,
    // Degrada a "limit": es lo que significo el estimado siempre, asi que
    // ninguna tarea vieja cambia de sentido.
    time_mode: t.timeMode === "target" ? "target" : "limit",
    time_tracking: t.timeTracking ?? false,
    time_start: t.timeStart ?? null,
    subtasks: serializeJson(t.subtasks),
    task_order: t.order ?? 0,
    expanded: t.expanded ?? false,
    created_at: t.createdAt ?? new Date().toISOString(),
    completed_at: t.completedAt ?? null,
  };
}

// GET /api/tasks — devuelve todas las tareas del usuario
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const { data, version, partial } = await withReadMarker(session.userId, () =>
      appwrite.listAll(
        COLLECTIONS.tasks,
        [Query.equal("user_id", session.userId), Query.orderAsc("task_order")],
        MAX_TASKS
      )
    );

    return jsonNoStore({
      tasks: data.map(docToTask),
      // El cliente usa estos dos para descartar lecturas sucias (ver
      // syncVersion.ts). `partial: true` = se leyó mientras alguien escribía.
      syncVersion: version,
      partial,
    });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/tasks — sincroniza el set de tareas del usuario (diff sync)
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.tasks || !Array.isArray(body.tasks)) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  if (body.tasks.length > MAX_TASKS) {
    return NextResponse.json({ error: "Demasiadas tareas en un solo envío" }, { status: 413 });
  }

  const incoming = body.tasks as Record<string, unknown>[];
  const ids = incoming.map((t) => String(t.id ?? "")).filter(Boolean);

  if (ids.length !== incoming.length) {
    return NextResponse.json({ error: "Hay tareas sin id" }, { status: 400 });
  }
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: "Hay ids duplicados" }, { status: 400 });
  }

  try {
    // Estado actual del usuario en la DB. Lo necesitamos para el diff y para
    // saber qué borrar. Traemos sólo lo del usuario de la sesión.
    const existing = await appwrite.listAll(
      COLLECTIONS.tasks,
      [Query.equal("user_id", session.userId)],
      MAX_TASKS
    );
    const existingById = new Map(existing.map((d) => [d.$id, d]));

    // Seguridad (IDOR): el $id del documento es global, no está namespaceado
    // por usuario. Sin este chequeo, mandar el id de una tarea ajena la
    // pisaría reasignándosela al atacante. Cualquier id que exista en la DB y
    // NO esté en el set del usuario de la sesión es ajeno → 403.
    //
    // Se hace en un solo batch de lecturas por id (no hay `in` eficiente sobre
    // ids ajenos), pero sólo para los ids que no son nuestros.
    const foreignCandidates = ids.filter((id) => !existingById.has(id));
    if (foreignCandidates.length > 0) {
      const checks = await Promise.all(
        foreignCandidates.map(async (id) => {
          const doc = await appwrite.find(COLLECTIONS.tasks, id);
          return doc && doc.user_id !== session.userId;
        })
      );
      if (checks.some(Boolean)) {
        return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
      }
    }

    // Validación de tamaño antes de escribir nada: un subtasks gigante haría
    // fallar la escritura a mitad y dejaría el set inconsistente.
    for (const t of incoming) {
      const serialized = serializeJson(t.subtasks);
      if (jsonFieldTooLarge(serialized)) {
        return NextResponse.json(
          { error: `La tarea "${String(t.text ?? "").slice(0, 40)}" tiene demasiadas subtareas` },
          { status: 413 }
        );
      }
    }

    const nextIds = new Set(ids);
    const toDelete = existing.filter((d) => !nextIds.has(d.$id));

    // Diff sync: sólo escribimos lo que cambió. Un toggle de completado pasa
    // de reescribir 200 documentos a escribir 1 — que es lo que mantiene la
    // ventana de inconsistencia cerrada casi siempre (ver syncVersion.ts).
    const writes: { id: string; data: Record<string, unknown>; isNew: boolean }[] = [];
    for (const t of incoming) {
      const id = String(t.id);
      const data = taskToDoc(t, session.userId);
      const prev = existingById.get(id);
      if (prev && unchanged(prev, data)) continue;
      writes.push({ id, data, isNew: !prev });
    }

    if (writes.length === 0 && toDelete.length === 0) {
      return NextResponse.json({ ok: true, written: 0, deleted: 0, unchanged: incoming.length });
    }

    // Marcamos la ventana de escritura para que un GET concurrente sepa que
    // lo que lea puede estar a medias.
    await withWriteMarker(session.userId, async () => {
      for (const w of writes) {
        if (w.isNew) {
          await appwrite.create(COLLECTIONS.tasks, w.id, w.data);
        } else {
          await appwrite.update(COLLECTIONS.tasks, w.id, w.data);
        }
      }
      for (const d of toDelete) {
        await appwrite.removeIfExists(COLLECTIONS.tasks, d.$id);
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

// DELETE /api/tasks?id=xxx — elimina una tarea
// DELETE /api/tasks?all=true — elimina todas las tareas del usuario
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  const all = req.nextUrl.searchParams.get("all");

  try {
    if (all === "true") {
      const docs = await appwrite.listAll(
        COLLECTIONS.tasks,
        [Query.equal("user_id", session.userId)],
        MAX_TASKS
      );
      await withWriteMarker(session.userId, async () => {
        for (const d of docs) await appwrite.removeIfExists(COLLECTIONS.tasks, d.$id);
      });
      return NextResponse.json({ ok: true });
    }

    if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

    // Sólo borramos si la tarea es del usuario de la sesión (equivalente al
    // filtrado por user_id que hacía la versión anterior).
    const doc = await appwrite.find(COLLECTIONS.tasks, id);
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }

    await appwrite.remove(COLLECTIONS.tasks, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
