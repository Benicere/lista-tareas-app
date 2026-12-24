import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";
import { derivedDocId } from "../../../lib/derivedDocId";

type ListIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const VALID_INDEXES: ListIndex[] = [1, 2, 3, 4, 5, 6, 7];


// GET /api/list-names — devuelve los nombres custom de las 7 listas
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const docs = await appwrite.listAll(COLLECTIONS.userLists, [
      Query.equal("user_id", session.userId),
    ]);

    // Mapa index→nombre; los que no están en DB usan el número como default.
    const names: Record<string, string> = {};
    for (const idx of VALID_INDEXES) names[String(idx)] = String(idx);
    for (const d of docs) {
      names[String(d.list_index)] = String(d.name ?? "");
    }

    return jsonNoStore({ names });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// PATCH /api/list-names — actualiza uno o más nombres
// Body: { names: { "1": "Trabajo", "3": "Gym" } }
export async function PATCH(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.names || typeof body.names !== "object") {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const upserts: { idx: number; name: string }[] = [];
  for (const [key, value] of Object.entries(body.names)) {
    const idx = parseInt(key, 10);
    if (!VALID_INDEXES.includes(idx as ListIndex)) continue;
    // La UI capa a 20 chars (maxLength del input); 40 acá da margen sin dejar
    // que un cliente malicioso guarde nombres kilométricos.
    const name = String(value).trim().slice(0, 40);
    if (!name) continue;
    upserts.push({ idx, name });
  }

  if (upserts.length === 0) {
    return NextResponse.json({ error: "Nada para actualizar" }, { status: 400 });
  }

  try {
    for (const u of upserts) {
      // Antes el $id era el user_id + "_" + el número: 38 caracteres contra
      // el máximo de 36 de Appwrite, así que cada rename rebotaba con 400.
      // Ver lib/derivedDocId.ts.
      await appwrite.upsertByKey(
        COLLECTIONS.userLists,
        { user_id: session.userId, list_index: u.idx },
        derivedDocId(session.userId, u.idx),
        { name: u.name }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
