/**
 * Rate limiter para intentos de login, backed by Upstash Redis.
 *
 * Antes vivía en memoria con un Map, lo que en Vercel serverless se reseteaba
 * por instancia y permitía a un atacante eludir el límite cayendo en distintas
 * lambdas. Ahora usa Redis serverless (Upstash) — estado compartido entre
 * todas las instancias y persistente.
 *
 * Configuración requerida en Vercel:
 *   UPSTASH_REDIS_REST_URL
 *   UPSTASH_REDIS_REST_TOKEN
 *
 * Si las variables no están configuradas, el rate limit queda DESACTIVADO
 * (no bloquea ningún login). Se prefiere "puerta abierta" a "puerta rota"
 * para no dejar a usuarios reales afuera por un problema de config — pero
 * loguea un warning para que sea obvio que falta configuración.
 *
 * Límite: 5 intentos fallidos en 15 min por (email + IP). Tras agotarlos,
 * bloqueo de 15 min.
 */
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const WINDOW_S = 15 * 60; // 15 minutos
const MAX_ATTEMPTS = 5;
const BLOCK_DURATION_S = 15 * 60;

const restUrl = process.env.UPSTASH_REDIS_REST_URL;
const restToken = process.env.UPSTASH_REDIS_REST_TOKEN;

let limiter: Ratelimit | null = null;
let redis: Redis | null = null;

if (restUrl && restToken) {
  redis = new Redis({ url: restUrl, token: restToken });
  // Sliding window: cuenta intentos en los últimos WINDOW_S segundos.
  limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(MAX_ATTEMPTS, `${WINDOW_S} s`),
    analytics: false,
    prefix: "ratelimit:login",
  });
} else if (process.env.NODE_ENV === "production") {
  console.warn(
    "[rateLimit] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN no configurados. Rate limit deshabilitado."
  );
}

const makeKey = (email: string, ip: string): string =>
  `${email.toLowerCase()}:${ip}`;

const blockKey = (email: string, ip: string): string =>
  `block:${makeKey(email, ip)}`;

/**
 * Verifica si el par (email, IP) está bloqueado. Devuelve mensaje de error
 * si está bloqueado, o null si puede continuar.
 *
 * No consume cupo del rate limit — solo lee. El consumo se hace en
 * recordFailedAttempt al fallar el login.
 */
export const checkRateLimit = async (
  email: string,
  ip: string
): Promise<string | null> => {
  if (!redis) return null;
  const k = blockKey(email, ip);
  const blockedUntil = await redis.get<number>(k);
  if (!blockedUntil) return null;
  const remainingMs = blockedUntil - Date.now();
  if (remainingMs <= 0) {
    await redis.del(k);
    return null;
  }
  const remainingMin = Math.ceil(remainingMs / 60000);
  return `Demasiados intentos. Intentá de nuevo en ${remainingMin} minuto${remainingMin > 1 ? "s" : ""}.`;
};

/**
 * Registra un intento fallido. Devuelve mensaje de bloqueo si el usuario
 * agotó sus intentos (y queda bloqueado por BLOCK_DURATION_S), o un mensaje
 * informativo si le quedan pocos intentos, o null en otro caso.
 */
export const recordFailedAttempt = async (
  email: string,
  ip: string
): Promise<string | null> => {
  if (!limiter || !redis) return null;
  const key = makeKey(email, ip);
  const { success, remaining } = await limiter.limit(key);

  if (!success) {
    // Cupo agotado → bloquear explícitamente por BLOCK_DURATION_S.
    const blockedUntil = Date.now() + BLOCK_DURATION_S * 1000;
    await redis.set(blockKey(email, ip), blockedUntil, { ex: BLOCK_DURATION_S });
    return `Cuenta bloqueada temporalmente por ${BLOCK_DURATION_S / 60} minutos.`;
  }

  return remaining <= 2
    ? `Contraseña incorrecta. ${remaining} intento${remaining > 1 ? "s" : ""} restante${remaining > 1 ? "s" : ""}.`
    : null;
};

// ─── Rate limit de registro (por IP) ──────────────────────────────────────────
// Independiente del de login: limita cuántas cuentas se pueden crear desde una
// misma IP en una ventana. Sin esto, un atacante puede spammear /api/register
// para enumerar emails (el 409 revela qué emails ya existen) o crear cuentas
// basura en masa.
const REGISTER_MAX = 5;          // cuentas
const REGISTER_WINDOW_S = 60 * 60; // por hora

let registerLimiter: Ratelimit | null = null;
if (redis) {
  registerLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(REGISTER_MAX, `${REGISTER_WINDOW_S} s`),
    analytics: false,
    prefix: "ratelimit:register",
  });
}

/**
 * Verifica y consume cupo de registro para una IP. Devuelve mensaje de error
 * si está bloqueada, o null si puede continuar. Si Redis no está configurado,
 * no bloquea (misma política "puerta abierta" que el resto).
 */
export const checkRegisterRateLimit = async (ip: string): Promise<string | null> => {
  if (!registerLimiter) return null;
  const { success } = await registerLimiter.limit(ip);
  if (!success) {
    return "Demasiados registros desde esta red. Probá de nuevo más tarde.";
  }
  return null;
};

/** Resetea intentos tras login exitoso. */
export const resetAttempts = async (email: string, ip: string): Promise<void> => {
  if (!redis) return;
  // El sliding window de Upstash no expone un "reset" directo, pero podemos
  // borrar la key interna que usa. El prefix es el que pusimos en el constructor.
  const key = makeKey(email, ip);
  await Promise.all([
    redis.del(`ratelimit:login:${key}`),
    redis.del(blockKey(email, ip)),
  ]);
};
