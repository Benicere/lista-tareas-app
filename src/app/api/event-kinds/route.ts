/**
 * Los tipos de evento del usuario (la leyenda de colores de la agenda).
 *
 * Modelado como /api/categories: CRUD directo, una fila por tipo. NO usa el
 * diff sync de /api/events — son pocas filas, se tocan de a una y a mano, y no
 * hay un array entero que el cliente pueda mandar de golpe.
 *
 * Decision: borrar un tipo NO borra los eventos que lo usaban. El evento queda
 * con un `kind` huerfano y la agenda lo dibuja con el primer tipo de la lista
 * (ver utils/eventKinds.ts). Borrar los eventos junto con el tipo seria
 * destruir datos que el usuario no pidio borrar: el que quiso sacar era el
 * color, no la clase de los martes.
 */
import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";
import { generateId } from "../../../lib/ids";
import {
  MAX_EVENT_KINDS,
  MAX_KIND_NAME,
  isHexColor,
  FALLBACK_KIND_COLOR,
} from "../../../features/events/utils/eventKinds";

/** Documento → shape que espera el cliente. */
const docToKind = (d: Record<string, unknown>) => ({
  id: String(d.$id),
  name: String(d.name ?? ""),
  // Un color corrupto no puede dejar la leyenda en blanco: degrada al gris.
  color: isHexColor(d.color) ? String(d.color).trim() : FALLBACK_KIND_COLOR,
  order: Number(d.kind_order ?? 0),
});

const cleanName = (value: unknown): string =>
  typeof value === "string" ? value.trim().slice(0, MAX_KIND_NAME) : "";

const cleanColor = (value: unknown): string =>
  isHexColor(value) ? String(value).trim().toUpperCase() : FALLBACK_KIND_COLOR;

// GET /api/event-kinds — los tipos del usuario, en el orden que el eligio
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const docs = await appwrite.listAll(
      COLLECTIONS.eventKinds,
      [Query.equal("user_id", session.userId), Query.orderAsc("kind_order")],
      MAX_EVENT_KINDS
    );
    return jsonNoStore({ kinds: docs.map(docToKind) });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/event-kinds — suma un tipo. Body: { name, color }
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const name = cleanName(body?.name);
  if (!name) return NextResponse.json({ error: "Poné un nombre" }, { status: 400 });

  try {
    const existing = await appwrite.listAll(
      COLLECTIONS.eventKinds,
      [Query.equal("user_id", session.userId)],
      MAX_EVENT_KINDS + 1
    );
    if (existing.length >= MAX_EVENT_KINDS) {
      return NextResponse.json(
        { error: `No podés tener más de ${MAX_EVENT_KINDS} tipos` },
        { status: 409 }
      );
    }

    // El nuevo va al final: el orden lo decide el usuario y un tipo recién
    // creado no tiene por qué meterse en el medio de su leyenda.
    const nextOrder = existing.reduce((max, d) => Math.max(max, Number(d.kind_order ?? 0)), -1) + 1;
    const id = generateId();
    await appwrite.create(COLLECTIONS.eventKinds, id, {
      user_id: session.userId,
      name,
      color: cleanColor(body?.color),
      kind_order: nextOrder,
      created_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    const err = e as AppwriteError;
    // El índice único (user_id, name) rebotó: ya tiene un tipo con ese nombre.
    // Acá NO es idempotencia como en categories: el cliente pidió crear uno
    // nuevo y necesita saber que el nombre está tomado, si no se queda esperando
    // un tipo que nunca aparece.
    if (err.isConflict) {
      return NextResponse.json({ error: "Ya tenés un tipo con ese nombre" }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// PATCH /api/event-kinds — renombra o recolorea. Body: { id, name?, color? }
//
// No hace falta propagar nada a los eventos: `event.kind` guarda el ID, no el
// nombre. Es la diferencia con /api/categories, donde `task.category` es texto
// y renombrar obliga a reescribir cada tarea.
export async function PATCH(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  const updates: Record<string, unknown> = {};
  if (body?.name !== undefined) {
    const name = cleanName(body.name);
    if (!name) return NextResponse.json({ error: "Poné un nombre" }, { status: 400 });
    updates.name = name;
  }
  if (body?.color !== undefined) updates.color = cleanColor(body.color);
  if (Object.keys(updates).length === 0) return NextResponse.json({ ok: true });

  try {
    const doc = await appwrite.find(COLLECTIONS.eventKinds, id);
    if (!doc) return NextResponse.json({ error: "Ese tipo no existe" }, { status: 404 });
    // IDOR: el $id es global, así que hay que confirmar de quién es el documento.
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }
    await appwrite.update(COLLECTIONS.eventKinds, id, updates);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    if (err.isConflict) {
      return NextResponse.json({ error: "Ya tenés un tipo con ese nombre" }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// DELETE /api/event-kinds?id=xxx — saca un tipo de la leyenda
//
// Los eventos que lo usaban NO se tocan: quedan con un kind huérfano que la
// agenda dibuja con el primer tipo. Ver el comentario de arriba.
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  try {
    const doc = await appwrite.find(COLLECTIONS.eventKinds, id);
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }

    // El último tipo no se borra: sin ninguno, un evento nuevo no tendría qué
    // ponerse y la leyenda quedaría vacía sin forma obvia de volver a llenarla.
    const all = await appwrite.listAll(
      COLLECTIONS.eventKinds,
      [Query.equal("user_id", session.userId)],
      MAX_EVENT_KINDS + 1
    );
    if (all.length <= 1) {
      return NextResponse.json(
        { error: "Tiene que quedarte al menos un tipo" },
        { status: 409 }
      );
    }

    await appwrite.removeIfExists(COLLECTIONS.eventKinds, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
