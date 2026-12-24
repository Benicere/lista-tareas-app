import { NextRequest, NextResponse } from "next/server";
import { sendToUser, pushConfigurado } from "../../../../lib/webPush";
import { getSession } from "../../_helpers/session";

/**
 * POST /api/push/test — manda un aviso de prueba a los dispositivos del usuario.
 *
 * Existe para que el usuario pueda comprobar que los avisos llegan SIN esperar
 * a que falten 15 minutos para un evento real. Sin esto, la única forma de
 * saber si funciona es crear un evento falso y esperar — y si no suena, no hay
 * forma de saber en qué punto de la cadena se cortó.
 */
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  if (!pushConfigurado()) {
    return NextResponse.json(
      { error: "Las notificaciones no están configuradas en el servidor" },
      { status: 503 }
    );
  }

  try {
    const result = await sendToUser(session.userId, {
      title: "Prueba de aviso",
      body: "Si ves esto, los avisos de la agenda funcionan.",
      tag: "test",
      url: "/",
    });

    if (result.sent === 0) {
      // Distinguir "no hay dispositivos" de "falló el envío": para el usuario
      // son problemas distintos y la acción a tomar también.
      return NextResponse.json(
        {
          ok: false,
          error:
            result.removed > 0
              ? "El dispositivo ya no estaba registrado. Volvé a activar las notificaciones."
              : "No hay ningún dispositivo con notificaciones activadas.",
          ...result,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo enviar" },
      { status: 500 }
    );
  }
}
