import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";
import { generateId } from "../../../lib/ids";

const MAX_CATEGORIES = 200;
const MAX_TASKS = 2000;

// GET /api/categories — devuelve las categorías del usuario, en orden de creación
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const docs = await appwrite.listAll(
      COLLECTIONS.categories,
      [Query.equal("user_id", session.userId), Query.orderAsc("created_at")],
      MAX_CATEGORIES
    );
    return jsonNoStore({ categories: docs.map((d) => String(d.name ?? "")) });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/categories — agrega una categoría
// Idempotente: el índice único (user_id, name) rebota con 409 y lo tratamos
// como éxito, igual que hacíamos con el 23505 de Postgres.
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Nombre vacío" }, { status: 400 });
  if (name.length > 60) {
    return NextResponse.json({ error: "Nombre demasiado largo (máx. 60)" }, { status: 400 });
  }

  try {
    await appwrite.create(COLLECTIONS.categories, generateId(), {
      user_id: session.userId,
      name,
      created_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    // 409 = el índice único rebotó: ya existe. Idempotencia.
    if (err.isConflict) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// PATCH /api/categories — renombra una categoría y propaga el nuevo nombre a
// todas las tasks del usuario que la usaban (tasks.category es texto, no FK,
// así que el rename hay que propagarlo a mano — ver AUDITORIA.md).
// Body: { from: "Trabajo", to: "Laburo" }
export async function PATCH(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const from = typeof body?.from === "string" ? body.from.trim() : "";
  const to = typeof body?.to === "string" ? body.to.trim() : "";
  if (!from || !to) return NextResponse.json({ error: "Faltan from/to" }, { status: 400 });
  if (to.length > 60) {
    return NextResponse.json({ error: "Nombre demasiado largo (máx. 60)" }, { status: 400 });
  }
  if (from === to) return NextResponse.json({ ok: true });

  try {
    const cats = await appwrite.listAll(
      COLLECTIONS.categories,
      [Query.equal("user_id", session.userId)],
      MAX_CATEGORIES
    );
    const origen = cats.find((c) => c.name === from);
    const destino = cats.find((c) => c.name === to);

    // 1) Renombrar (o fusionar si el destino ya existe).
    if (origen) {
      if (destino) {
        // El nombre destino ya existe: se fusiona, borramos el origen.
        await appwrite.removeIfExists(COLLECTIONS.categories, origen.$id);
      } else {
        await appwrite.update(COLLECTIONS.categories, origen.$id, { name: to });
      }
    }

    // 2) Propagar a todas las tasks que usaban el nombre viejo.
    const tasks = await appwrite.listAll(
      COLLECTIONS.tasks,
      [Query.equal("user_id", session.userId), Query.equal("category", from)],
      MAX_TASKS
    );
    for (const t of tasks) {
      await appwrite.update(COLLECTIONS.tasks, t.$id, { category: to });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// DELETE /api/categories?name=xxx — elimina una categoría por nombre
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const name = req.nextUrl.searchParams.get("name");
  if (!name) return NextResponse.json({ error: "Falta name" }, { status: 400 });

  try {
    const docs = await appwrite.listAll(
      COLLECTIONS.categories,
      [Query.equal("user_id", session.userId), Query.equal("name", name)],
      MAX_CATEGORIES
    );
    for (const d of docs) {
      await appwrite.removeIfExists(COLLECTIONS.categories, d.$id);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
