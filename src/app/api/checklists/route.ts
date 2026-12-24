import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { withReadMarker, withWriteMarker } from "../../../lib/syncVersion";
import { serializeJson, parseJsonArray, jsonFieldTooLarge } from "../../../lib/jsonField";
import { unchanged } from "../../../lib/docDiff";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";

// Cap de tamaño (ver §S4). 500 es muy por encima de uso real.
const MAX_CHECKLISTS = 500;

function docToChecklist(d: Record<string, unknown>) {
  return {
    id: d.$id,
    title: d.title ?? "",
    description: d.description ?? "",
    color: d.color ?? "",
    items: parseJsonArray(d.items),
    created_at: d.created_at ?? null,
    updated_at: d.updated_at ?? null,
  };
}

function checklistToDoc(c: Record<string, unknown>, userId: string) {
  return {
    user_id: userId,
    title: String(c.title ?? ""),
    description: c.description ?? "",
    color: c.color ?? "",
    items: serializeJson(c.items),
    created_at: c.createdAt ?? new Date().toISOString(),
    updated_at: c.updatedAt ?? new Date().toISOString(),
  };
}

// GET /api/checklists
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const { data, version, partial } = await withReadMarker(session.userId, () =>
      appwrite.listAll(
        COLLECTIONS.checklists,
        [Query.equal("user_id", session.userId), Query.orderAsc("created_at")],
        MAX_CHECKLISTS
      )
    );

    return jsonNoStore({
      checklists: data.map(docToChecklist),
      syncVersion: version,
      partial,
    });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/checklists — diff sync (ver el comentario largo en syncVersion.ts)
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.checklists || !Array.isArray(body.checklists)) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  if (body.checklists.length > MAX_CHECKLISTS) {
    return NextResponse.json({ error: "Demasiadas listas en un solo envío" }, { status: 413 });
  }

  const incoming = body.checklists as Record<string, unknown>[];
  const ids = incoming.map((c) => String(c.id ?? "")).filter(Boolean);

  if (ids.length !== incoming.length) {
    return NextResponse.json({ error: "Hay listas sin id" }, { status: 400 });
  }
  if (new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: "Hay ids duplicados" }, { status: 400 });
  }

  try {
    const existing = await appwrite.listAll(
      COLLECTIONS.checklists,
      [Query.equal("user_id", session.userId)],
      MAX_CHECKLISTS
    );
    const existingById = new Map(existing.map((d) => [d.$id, d]));

    // Seguridad (IDOR): mismo razonamiento que en /api/tasks.
    const foreignCandidates = ids.filter((id) => !existingById.has(id));
    if (foreignCandidates.length > 0) {
      const checks = await Promise.all(
        foreignCandidates.map(async (id) => {
          const doc = await appwrite.find(COLLECTIONS.checklists, id);
          return doc && doc.user_id !== session.userId;
        })
      );
      if (checks.some(Boolean)) {
        return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
      }
    }

    for (const c of incoming) {
      if (jsonFieldTooLarge(serializeJson(c.items))) {
        return NextResponse.json(
          { error: `La lista "${String(c.title ?? "").slice(0, 40)}" tiene demasiados ítems` },
          { status: 413 }
        );
      }
    }

    const nextIds = new Set(ids);
    const toDelete = existing.filter((d) => !nextIds.has(d.$id));

    const writes: { id: string; data: Record<string, unknown>; isNew: boolean }[] = [];
    for (const c of incoming) {
      const id = String(c.id);
      const data = checklistToDoc(c, session.userId);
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
          await appwrite.create(COLLECTIONS.checklists, w.id, w.data);
        } else {
          await appwrite.update(COLLECTIONS.checklists, w.id, w.data);
        }
      }
      for (const d of toDelete) {
        await appwrite.removeIfExists(COLLECTIONS.checklists, d.$id);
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

// DELETE /api/checklists?id=xxx
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  try {
    const doc = await appwrite.find(COLLECTIONS.checklists, id);
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }
    await appwrite.remove(COLLECTIONS.checklists, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
