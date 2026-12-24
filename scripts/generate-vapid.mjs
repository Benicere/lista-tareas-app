/**
 * Genera un par de claves VAPID para Web Push.
 *
 * Correr con: node scripts/generate-vapid.mjs
 *
 * VAPID es como se identifica la app ante el servidor de push del navegador
 * (FCM en Chrome/Android, Mozilla en Firefox). La publica viaja al browser
 * para suscribirse; la privada firma cada envio y NUNCA sale del server.
 *
 * OJO: regenerar el par INVALIDA todas las suscripciones existentes. Cada
 * dispositivo tendria que volver a darle permiso a la app. Solo se regenera si
 * la privada se filtro.
 *
 * Se usa `crypto` del propio Node (curva P-256, la que exige el estandar) en
 * vez de una dependencia: son 10 lineas y evita sumar un paquete al proyecto.
 */
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });

// El JWK ya entrega los componentes en base64url, que es el formato que pide
// el protocolo. Extraerlos del DER a mano es donde se cometen los errores de
// offset (y produce claves que parecen validas pero no lo son).
const jwk = privateKey.export({ format: "jwk" });

// Clave publica en formato "raw uncompressed point": 0x04 + X + Y = 65 bytes.
const publicRaw = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(jwk.x, "base64url"),
  Buffer.from(jwk.y, "base64url"),
]);
const publicKeyB64 = publicRaw.toString("base64url");
const privateKeyB64 = jwk.d;

// Chequeo de tamaño: una clave del largo equivocado es rechazada por el
// servidor de push con un error que no dice por que. Mejor fallar aca.
if (publicRaw.length !== 65) throw new Error(`clave publica de ${publicRaw.length} bytes, deben ser 65`);
if (Buffer.from(privateKeyB64, "base64url").length !== 32) {
  throw new Error("clave privada con largo invalido, deben ser 32 bytes");
}

console.log(`
Par VAPID generado. Pegar en .env.local Y en Vercel (Production + Preview):

NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKeyB64}
VAPID_PRIVATE_KEY=${privateKeyB64}
VAPID_SUBJECT=mailto:tu@email.com

  - La PUBLICA lleva NEXT_PUBLIC_ a proposito: el browser la necesita para
    suscribirse. No es un secreto.
  - La PRIVADA es secreta como JWT_SECRET. En Vercel va como "Sensitive".
  - Regenerar invalida todas las suscripciones: cada dispositivo tiene que
    volver a aceptar las notificaciones.
`);
