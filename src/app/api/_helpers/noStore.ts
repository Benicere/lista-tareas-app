import { NextResponse } from "next/server";

/**
 * Respuesta JSON que NADIE puede cachear.
 *
 * Por que existe: `/api/*` devuelve datos del usuario que cambian a cada rato.
 * Sin decirlo explicitamente, el navegador (y cualquier CDN en el medio) puede
 * guardar la respuesta y servirla despues sin preguntarle al server.
 *
 * Eso paso de verdad: se edito un evento en el celu, el cambio llego a la base,
 * y la PC siguio mostrando la hora anterior recarga tras recarga. El dato
 * estaba bien en el server; lo que fallaba era que el GET nunca salia.
 *
 * `no-store` es mas fuerte que `no-cache`: prohibe guardar la respuesta, en vez
 * de permitir guardarla y revalidarla. Para datos de sesion es lo correcto —
 * ademas evita que una respuesta con datos de un usuario quede en un cache
 * compartido.
 *
 * La otra mitad de la defensa vive en el cliente: useTaskSync relee con la
 * opcion `cache: "no-store"`. Las dos hacen falta — la cabecera no ayuda si el
 * cliente ni siquiera pregunta, y la opcion del cliente no cubre a un proxy.
 */
export function jsonNoStore(body: unknown, init?: { status?: number }): NextResponse {
  const res = NextResponse.json(body as Record<string, unknown>, init);
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.headers.set("Pragma", "no-cache"); // proxies viejos
  return res;
}
