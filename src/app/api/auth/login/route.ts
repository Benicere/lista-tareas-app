import { NextRequest, NextResponse } from "next/server";
import { LoginSchema } from "../../../../features/auth/types";
import { verifyPassword } from "../../../../features/auth/utils/passwordHash";
import { signToken, COOKIE_OPTIONS } from "../../../../features/auth/utils/jwt";
import {
  checkRateLimit,
  recordFailedAttempt,
  resetAttempts,
} from "../../../../features/auth/utils/rateLimit";
import { appwrite, Query, COLLECTIONS } from "../../../../lib/appwriteServer";

// Extrae IP real (Vercel pasa x-forwarded-for)
const getIp = (req: NextRequest): string =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Email o contraseña inválidos" }, { status: 400 });
    }

    const { email, password } = parsed.data;
    const ip = getIp(req);
    const emailLower = email.toLowerCase();

    // Verificar rate limit ANTES de tocar la DB
    const blocked = await checkRateLimit(emailLower, ip);
    if (blocked) {
      return NextResponse.json({ error: blocked }, { status: 429 });
    }

    // Buscar usuario por email (índice único en `email`).
    const found = await appwrite.listAll(COLLECTIONS.users, [Query.equal("email", emailLower)], 1);
    const user = found[0]
      ? {
          id: found[0].$id,
          email: String(found[0].email),
          password_hash: String(found[0].password_hash),
        }
      : null;

    // Mensaje genérico — no revelar si el email existe
    const GENERIC_ERROR = "Email o contraseña incorrectos";

    if (!user) {
      // Registrar intento fallido para prevenir enumeración
      const blockMsg = await recordFailedAttempt(emailLower, ip);
      return NextResponse.json({ error: blockMsg ?? GENERIC_ERROR }, { status: 401 });
    }

    const valid = await verifyPassword(password, user.password_hash);

    if (!valid) {
      const blockMsg = await recordFailedAttempt(emailLower, ip);
      return NextResponse.json({ error: blockMsg ?? GENERIC_ERROR }, { status: 401 });
    }

    // Login exitoso: resetear intentos
    await resetAttempts(emailLower, ip);

    const token = await signToken({ userId: user.id, email: user.email });

    const response = NextResponse.json(
      { ok: true, user: { id: user.id, email: user.email } },
      { status: 200 }
    );

    response.cookies.set(COOKIE_OPTIONS.name, token, {
      httpOnly: COOKIE_OPTIONS.httpOnly,
      secure: COOKIE_OPTIONS.secure,
      sameSite: COOKIE_OPTIONS.sameSite,
      path: COOKIE_OPTIONS.path,
      maxAge: COOKIE_OPTIONS.maxAge,
    });

    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
