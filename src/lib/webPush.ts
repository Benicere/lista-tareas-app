import webpush from "web-push";
import { appwrite, Query, COLLECTIONS } from "./appwriteServer";

/**
 * Envío de notificaciones push.
 *
 * El cifrado de Web Push (ECDH + HKDF + AES-GCM) lo hace `web-push`: es
 * criptografía, y escribirla a mano es donde un error sutil rompe todo en
 * silencio — el push se manda, el servidor responde 201, y al dispositivo no
 * llega nada porque el payload no se puede descifrar.
 *
 * Fail-fast de config, igual que appwriteServer: sin claves VAPID no se puede
 * firmar nada, y descubrirlo en el primer aviso significa un aviso perdido.
 */

let configurado = false;

function configurar(): void {
  if (configurado) return;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;

  const faltan = Object.entries({
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  })
    .filter(([, v]) => !v)
    .map(([k]) => k);

  if (faltan.length > 0) {
    throw new Error(`Faltan variables de Web Push: ${faltan.join(", ")}`);
  }

  webpush.setVapidDetails(subject!, publicKey!, privateKey!);
  configurado = true;
}

export function pushConfigurado(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT
  );
}

export interface PushPayload {
  title: string;
  body: string;
  /** Agrupa avisos: uno nuevo con el mismo tag reemplaza al anterior. */
  tag?: string;
  /** A dónde lleva al tocar la notificación. */
  url?: string;
}

export interface PushResult {
  sent: number;
  /** Suscripciones que el servidor de push declaró muertas y se borraron. */
  removed: number;
  failed: number;
}

/**
 * Manda un aviso a TODOS los dispositivos de un usuario.
 *
 * Las suscripciones muertas se borran solas: cuando un usuario desinstala la
 * app o limpia los datos del navegador, el servidor de push responde 404/410.
 * Eso es definitivo — insistir en cada aviso es trabajo perdido y la tabla
 * crece sin límite. Cualquier otro error (un 500 pasajero del servidor de
 * push) NO borra nada: el dispositivo probablemente siga vivo.
 */
export async function sendToUser(userId: string, payload: PushPayload): Promise<PushResult> {
  configurar();

  const subs = await appwrite.listAll(
    COLLECTIONS.pushSubscriptions,
    [Query.equal("user_id", userId)],
    50
  );

  const result: PushResult = { sent: 0, removed: 0, failed: 0 };
  if (subs.length === 0) return result;

  const cuerpo = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: String(sub.endpoint),
            keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) },
          },
          cuerpo,
          {
            TTL: 60 * 60, // una hora: un aviso de agenda viejo ya no sirve
            // Sin esto el aviso sale con prioridad normal y Android puede
            // agruparlo o demorarlo con el resto del ruido de fondo (sonaba
            // como un "actualizá el sistema"). `high` pide entrega inmediata y
            // saca al dispositivo del modo de ahorro para mostrarlo.
            urgency: "high",
          }
        );
        result.sent++;
        // `last_seen` es lo que permite distinguir un dispositivo vivo de uno
        // que hace meses no recibe nada.
        await appwrite
          .update(COLLECTIONS.pushSubscriptions, sub.$id, { last_seen: new Date().toISOString() })
          .catch(() => {});
      } catch (e) {
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await appwrite.removeIfExists(COLLECTIONS.pushSubscriptions, sub.$id).catch(() => {});
          result.removed++;
        } else {
          result.failed++;
        }
      }
    })
  );

  return result;
}
