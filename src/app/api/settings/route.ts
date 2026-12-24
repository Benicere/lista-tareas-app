import { NextRequest, NextResponse } from "next/server";
import { appwrite, AppwriteError, COLLECTIONS } from "../../../lib/appwriteServer";
import { getSession } from "../_helpers/session";
import { jsonNoStore } from "../_helpers/noStore";

// GET /api/settings — devuelve el user_settings del usuario
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    // El $id del doc es el user_id, así que va directo sin query.
    const doc = await appwrite.find(COLLECTIONS.userSettings, session.userId);
    if (!doc) return jsonNoStore({ settings: null });

    // sync_version/sync_writing son internos del versionado de escritura
    // (ver syncVersion.ts) — no se exponen al cliente.
    return jsonNoStore({
      settings: {
        user_id: doc.$id,
        dark_mode: doc.dark_mode ?? false,
        accent: doc.accent ?? "",
        density: doc.density ?? "",
        // null en los documentos anteriores al atributo: se lee como prendido.
        analyzer_download: doc.analyzer_download ?? true,
        updated_at: doc.updated_at ?? null,
      },
    });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}

// PATCH /api/settings — actualiza campos del user_settings
export async function PATCH(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  // Whitelist: solo campos conocidos del schema, con el tipo correcto (sin
  // esto se podía guardar cualquier basura). Ojo: sync_version y sync_writing
  // NO están acá a propósito — un cliente no debe poder tocar el versionado.
  const ALLOWED: Record<string, (v: unknown) => boolean> = {
    dark_mode: (v) => typeof v === "boolean",
    accent: (v) => typeof v === "string" && v.length <= 32,
    density: (v) => typeof v === "string" && v.length <= 32,
    analyzer_download: (v) => typeof v === "boolean",
  };
  const patch: Record<string, unknown> = {};
  for (const [k, isValid] of Object.entries(ALLOWED)) {
    if (k in body) {
      if (!isValid(body[k])) {
        return NextResponse.json({ error: `Valor inválido para ${k}` }, { status: 400 });
      }
      patch[k] = body[k];
    }
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nada para actualizar" }, { status: 400 });
  }
  patch.updated_at = new Date().toISOString();

  try {
    await appwrite.update(COLLECTIONS.userSettings, session.userId, patch);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    if (err.isNotFound) {
      return NextResponse.json({ error: "El usuario no tiene settings" }, { status: 404 });
    }
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
