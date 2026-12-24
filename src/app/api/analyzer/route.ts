import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../lib/appwriteServer";
import { serializeJson, parseJsonValue, jsonFieldTooLarge } from "../../../lib/jsonField";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";
import { derivedDocId } from "../../../lib/derivedDocId";
import { toDayKey } from "../../../features/analytics/utils/dayKey";

const MAX_ENTRIES = 1000;

function docToEntry(d: Record<string, unknown>) {
  return {
    id: d.$id,
    fecha_archivo: d.fecha_archivo ?? "",
    fecha_subida: d.fecha_subida ?? null,
    data: parseJsonValue(d.data, null),
  };
}

// GET /api/analyzer — devuelve el historial del usuario
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const docs = await appwrite.listAll(
      COLLECTIONS.analyzerHistory,
      [Query.equal("user_id", session.userId), Query.orderAsc("fecha_archivo")],
      MAX_ENTRIES
    );
    // Devuelve datos del usuario: no se cachea. Este GET se quedo afuera del
    // fix original (4a85ecf) y mostraba historial viejo igual que los otros.
    return jsonNoStore({ entries: docs.map(docToEntry) });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// POST /api/analyzer — guarda una entrada en el historial
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.fecha || !body?.data) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  // Normalizada: "01/10/2026" y "2026-10-01" son el mismo día y tienen que
  // caer en la misma entrada, no en dos.
  const fecha = toDayKey(String(body.fecha));
  if (!fecha) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });

  const serialized = serializeJson(body.data, "null");

  // Appwrite topea en ~1MB por documento y los JSON del Analizador pueden
  // pasarlo. Error claro en vez de un 500 críptico desde Appwrite.
  if (jsonFieldTooLarge(serialized)) {
    const mb = (Buffer.byteLength(serialized, "utf8") / 1_000_000).toFixed(2);
    return NextResponse.json(
      {
        error: `El archivo del Analizador es demasiado grande (${mb} MB). El máximo por entrada es 0.9 MB.`,
      },
      { status: 413 }
    );
  }

  try {
    // Un día por usuario: la identidad es (user_id, fecha_archivo), el índice
    // único de la colección. Antes el $id se armaba concatenando y cortando a
    // 36 caracteres, la fecha quedaba afuera y cada carga PISABA la anterior.
    // Se busca por la clave para encontrar también los documentos viejos.
    const doc = await appwrite.upsertByKey(
      COLLECTIONS.analyzerHistory,
      { user_id: session.userId, fecha_archivo: fecha },
      derivedDocId(session.userId, fecha),
      { fecha_subida: new Date().toISOString(), data: serialized }
    );
    return NextResponse.json({ entry: docToEntry(doc) });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// DELETE /api/analyzer?id=xxx — elimina una entrada
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // El id pasó de bigint a string con la migración a Appwrite: ya no se valida
  // como número (antes: Number.isInteger). La pertenencia se chequea abajo.
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  try {
    const doc = await appwrite.find(COLLECTIONS.analyzerHistory, id);
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }
    await appwrite.remove(COLLECTIONS.analyzerHistory, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
