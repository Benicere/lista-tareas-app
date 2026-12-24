import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Rutas de auth (redirigen al app si ya estás logueado)
const AUTH_ROUTES = ["/login", "/register"];

// Endpoints de API que NO requieren sesión (login, register, etc.).
// Todo lo demás bajo /api/* se considera protegido por defecto — así no hay
// que mantener una lista de rutas protegidas que se desincroniza al agregar
// endpoints nuevos (ver AUDITORIA.md §S3).
//
// `/api/push/dispatch` es la única excepción que NO es de auth: lo llama una
// máquina (el disparador de avisos), no un navegador, así que no tiene cookie
// de sesión que el middleware pueda validar. No queda abierto: se autentica
// con un secreto compartido DENTRO del handler, y sin ese secreto configurado
// responde 503. Si se saca de esta lista, el disparador recibe 401 y los
// avisos dejan de salir en silencio.
const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/push/dispatch"];

const isProtectedPath = (pathname: string): boolean => {
  if (pathname.startsWith("/app")) return true;
  if (pathname.startsWith("/api/")) {
    return !PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p));
  }
  return false;
};

// Fail-fast: si falta JWT_SECRET, el middleware no debe seguir.
// Usar un secret hardcodeado de fallback (como hacía antes) permitiría a
// cualquiera firmar JWTs válidos con un secret público en GitHub.
const getSecret = (): Uint8Array => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET no configurado en variables de entorno");
  return new TextEncoder().encode(s);
};

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("auth_token")?.value;

  const isProtected = isProtectedPath(pathname);
  const isAuthRoute = AUTH_ROUTES.some((p) => pathname.startsWith(p));

  let isValidSession = false;

  if (token) {
    try {
      await jwtVerify(token, getSecret());
      isValidSession = true;
    } catch {
      isValidSession = false;
    }
  }

  // Proteger rutas sin sesión.
  if (isProtected && !isValidSession) {
    // Una llamada a /api/* espera JSON, no una redirección a HTML: devolvemos
    // 401 para que el cliente (useTaskSync) lo trate como sesión expirada.
    // Las páginas (/app) sí redirigen a /login.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }

  // Evitar que usuario logueado entre a /login o /register
  if (isAuthRoute && isValidSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public/).*)"],
};
