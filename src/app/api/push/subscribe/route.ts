import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../../lib/appwriteServer";
import { getSession } from "../../_helpers/session";
import { jsonNoStore } from "../../_helpers/noStore";

/**
 * Suscripción de un dispositivo a las notificaciones push.
 *
 * El browser entrega un objeto con `endpoint` (la URL a la que se manda el
 * aviso) y dos claves de cifrado. Eso es lo que se guarda: son las credenciales
 * para poder despertar ESE aparato.
 */

// Tope de dispositivos por usuario. Alguien que entra desde muchos navegadores
// acumula suscripciones muertas; sin tope, la tabla crece sin límite y cada
// aviso intenta N envíos fallidos.
const MAX_SUBS_PER_USER = 20;

/**
 * El endpoint puede llegar a 1000 chars y un índice único de Appwrite no pasa
 * de 767 bytes. Se indexa el hash y el endpoint se guarda entero al lado: el
 * hash identifica al dispositivo, el endpoint es lo que se usa para enviarle.
 */
const hashEndpoint = (endpoint: string) =>
  createHash("sha256").update(endpoint).digest("hex");

/**
 * El `$id` se deriva del hash para que re-suscribirse ACTUALICE en vez de
 * duplicar. Sin esto, cada visita agregaría una fila y el usuario recibiría el
 * mismo aviso N veces. Appwrite acepta 36 chars: se recortan del hex, que a
 * 32 caracteres ya hace la colisión irrelevante.
 */
const subDocId = (endpointHash: string) => endpointHash.slice(0, 32);

// POST /api/push/subscribe — registra (o refresca) este dispositivo
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const endpoint = String(body?.subscription?.endpoint ?? "");
  const p256dh = String(body?.subscription?.keys?.p256dh ?? "");
  const auth = String(body?.subscription?.keys?.auth ?? "");

  // Sin cualquiera de las tres la suscripción no sirve para enviar: se rechaza
  // en vez de guardar una fila que después falla en silencio en cada aviso.
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ error: "Suscripción incompleta" }, { status: 400 });
  }
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) {
    return NextResponse.json({ error: "Endpoint inválido" }, { status: 400 });
  }

  const endpointHash = hashEndpoint(endpoint);
  const docId = subDocId(endpointHash);
  const ahora = new Date().toISOString();

  try {
    const existing = await appwrite.find(COLLECTIONS.pushSubscriptions, docId);

    if (existing) {
      // Seguridad: el mismo endpoint no puede cambiar de dueño. Si otro usuario
      // reclama esta suscripción, el aparato recibiría los eventos de un
      // tercero. Pasa de verdad cuando dos cuentas comparten un navegador: la
      // suscripción vieja se reemplaza sólo si el dueño coincide.
      if (existing.user_id !== session.userId) {
        await appwrite.remove(COLLECTIONS.pushSubscriptions, docId);
      } else {
        await appwrite.update(COLLECTIONS.pushSubscriptions, docId, {
          p256dh,
          auth,
          label: String(body?.label ?? existing.label ?? "").slice(0, 120),
          last_seen: ahora,
        });
        return NextResponse.json({ ok: true, updated: true });
      }
    }

    const mias = await appwrite.listAll(
      COLLECTIONS.pushSubscriptions,
      [Query.equal("user_id", session.userId)],
      MAX_SUBS_PER_USER + 5
    );
    if (mias.length >= MAX_SUBS_PER_USER) {
      // Se tira la más vieja en vez de rechazar: el dispositivo que el usuario
      // está usando AHORA importa más que uno que quizás ya no existe.
      const vieja = mias.sort((a, b) =>
        String(a.last_seen ?? a.created_at ?? "").localeCompare(String(b.last_seen ?? b.created_at ?? ""))
      )[0];
      if (vieja) await appwrite.removeIfExists(COLLECTIONS.pushSubscriptions, vieja.$id);
    }

    await appwrite.create(COLLECTIONS.pushSubscriptions, docId, {
      user_id: session.userId,
      endpoint,
      endpoint_hash: endpointHash,
      p256dh,
      auth,
      label: String(body?.label ?? "").slice(0, 120),
      created_at: ahora,
      last_seen: ahora,
    });

    return NextResponse.json({ ok: true, created: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// DELETE /api/push/subscribe — este dispositivo deja de recibir avisos
export async function DELETE(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const endpoint = String(body?.endpoint ?? "");
  if (!endpoint) return NextResponse.json({ error: "Falta endpoint" }, { status: 400 });

  const docId = subDocId(hashEndpoint(endpoint));

  try {
    const doc = await appwrite.find(COLLECTIONS.pushSubscriptions, docId);
    // Ya no está: para el usuario el resultado es el mismo, no es un error.
    if (!doc) return NextResponse.json({ ok: true });
    if (doc.user_id !== session.userId) {
      return NextResponse.json({ error: "Operación no permitida" }, { status: 403 });
    }
    await appwrite.remove(COLLECTIONS.pushSubscriptions, docId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as AppwriteError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}

// GET /api/push/subscribe — cuántos dispositivos tiene registrados el usuario
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return jsonNoStore({ error: "No autorizado" }, { status: 401 });

  try {
    const docs = await appwrite.listAll(
      COLLECTIONS.pushSubscriptions,
      [Query.equal("user_id", session.userId)],
      MAX_SUBS_PER_USER + 5
    );
    // No se devuelven las claves de cifrado: el cliente no las necesita y son
    // credenciales para despertar el aparato.
    return jsonNoStore({
      devices: docs.map((d) => ({
        id: d.$id,
        label: d.label ?? "",
        createdAt: d.created_at ?? null,
        lastSeen: d.last_seen ?? null,
      })),
    });
  } catch (e) {
    const err = e as AppwriteError;
    return jsonNoStore({ error: err.message }, { status: err.status || 500 });
  }
}
