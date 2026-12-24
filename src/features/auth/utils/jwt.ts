import { SignJWT, jwtVerify } from "jose";
import { AuthSession } from "../types";

// JWT_SECRET debe estar en variables de entorno (nunca hardcodeado).
// Si no existe, el servidor no arranca (fail-fast).
const getSecret = (): Uint8Array => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET no configurado en variables de entorno");
  return new TextEncoder().encode(secret);
};

const EXPIRY = "7d";

export const signToken = async (session: AuthSession): Promise<string> => {
  return new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(EXPIRY)
    .sign(getSecret());
};

export const verifyToken = async (token: string): Promise<AuthSession | null> => {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return {
      userId: payload.userId as string,
      email: payload.email as string,
    };
  } catch {
    return null;
  }
};

// Opciones de cookie seguras para Next.js
export const COOKIE_OPTIONS = {
  name: "auth_token",
  httpOnly: true,       // Imposible acceder desde JavaScript (mitiga XSS)
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,  // Mitiga CSRF
  path: "/",
  maxAge: 60 * 60 * 24 * 7,  // 7 días en segundos
} as const;
