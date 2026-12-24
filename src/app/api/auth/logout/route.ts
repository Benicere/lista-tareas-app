import { NextResponse } from "next/server";
import { COOKIE_OPTIONS } from "../../../../features/auth/utils/jwt";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_OPTIONS.name, "", {
    httpOnly: COOKIE_OPTIONS.httpOnly,
    secure: COOKIE_OPTIONS.secure,
    sameSite: COOKIE_OPTIONS.sameSite,
    path: COOKIE_OPTIONS.path,
    maxAge: 0, // Borrar el cookie
  });
  return response;
}
