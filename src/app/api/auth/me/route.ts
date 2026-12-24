import { NextRequest } from "next/server";
import { verifyToken, COOKIE_OPTIONS } from "../../../../features/auth/utils/jwt";
import { jsonNoStore } from "../../_helpers/noStore";

// Quien sos: identidad de la sesion. No se cachea NUNCA — una copia guardada
// sobrevive al logout y al cambio de cuenta, y deja al cliente creyendo que
// sigue siendo el usuario anterior.
export async function GET(req: NextRequest) {
  const token = req.cookies.get(COOKIE_OPTIONS.name)?.value;
  if (!token) {
    return jsonNoStore({ user: null }, { status: 401 });
  }

  const session = await verifyToken(token);
  if (!session) {
    return jsonNoStore({ user: null }, { status: 401 });
  }

  return jsonNoStore({ user: { id: session.userId, email: session.email } });
}
