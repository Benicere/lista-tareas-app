import { NextRequest } from "next/server";
import { verifyToken, COOKIE_OPTIONS } from "../../../features/auth/utils/jwt";

export async function getSession(req: NextRequest) {
  const token = req.cookies.get(COOKIE_OPTIONS.name)?.value;
  if (!token) return null;
  return verifyToken(token);
}
