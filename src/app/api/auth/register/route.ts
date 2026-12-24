import { NextRequest, NextResponse } from "next/server";
import { RegisterSchema } from "../../../../features/auth/types";
import { hashPassword } from "../../../../features/auth/utils/passwordHash";
import { signToken, COOKIE_OPTIONS } from "../../../../features/auth/utils/jwt";
import { checkRegisterRateLimit } from "../../../../features/auth/utils/rateLimit";
import { appwrite, AppwriteError, Query, COLLECTIONS } from "../../../../lib/appwriteServer";
import { generateId } from "../../../../lib/ids";
import { SEED_EVENT_KINDS } from "../../../../features/events/utils/eventKinds";

// Extrae IP real (Vercel pasa x-forwarded-for)
const getIp = (req: NextRequest): string =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

const DEFAULT_CATEGORIES = ["Trabajo", "Personal", "Estudio", "Casa", "Salud"];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RegisterSchema.safeParse(body);

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Datos inválidos";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    // Rate limit por IP: corta el abuso de registro y la enumeración de emails
    // vía el 409 "ya existe una cuenta".
    const blocked = await checkRegisterRateLimit(getIp(req));
    if (blocked) {
      return NextResponse.json({ error: blocked }, { status: 429 });
    }

    const { email, password } = parsed.data;
    const emailLower = email.toLowerCase();

    // Chequeo previo (mejor mensaje). La garantía real es el índice único de
    // `email`, que además cubre la carrera entre dos registros simultáneos.
    const existing = await appwrite.listAll(COLLECTIONS.users, [Query.equal("email", emailLower)], 1);
    if (existing.length > 0) {
      return NextResponse.json({ error: "Ya existe una cuenta con ese email" }, { status: 409 });
    }

    const password_hash = await hashPassword(password);
    const userId = generateId();
    const now = new Date().toISOString();

    /**
     * En Postgres esto era create_user_with_settings(): user + settings + 5
     * categorías en UNA transacción. Appwrite no tiene transacciones, así que
     * lo replicamos con rollback manual.
     *
     * El orden importa: primero el user (si el email está duplicado, el índice
     * único rebota acá y no creamos nada más). Si un paso posterior falla,
     * deshacemos lo creado para no dejar un usuario huérfano sin settings —
     * un usuario a medio crear puede loguearse pero la app le falla al leer
     * settings, que es peor que no poder registrarse.
     */
    const created: { collection: string; id: string }[] = [];

    try {
      await appwrite.create(COLLECTIONS.users, userId, {
        email: emailLower,
        password_hash,
        created_at: now,
      });
      created.push({ collection: COLLECTIONS.users, id: userId });

      // $id == user_id, para leerlo con getDocument directo sin query.
      await appwrite.create(COLLECTIONS.userSettings, userId, {
        user_id: userId,
        dark_mode: false,
        accent: "",
        density: "",
        updated_at: now,
        sync_version: 0,
        sync_writing: false,
      });
      created.push({ collection: COLLECTIONS.userSettings, id: userId });

      for (const name of DEFAULT_CATEGORIES) {
        const catId = generateId();
        await appwrite.create(COLLECTIONS.categories, catId, {
          user_id: userId,
          name,
          created_at: now,
        });
        created.push({ collection: COLLECTIONS.categories, id: catId });
      }

      // Los tipos de evento con los que arranca la agenda. Son una SEMILLA:
      // el usuario los renombra, los recolorea o los borra. Sin esto la
      // leyenda arranca vacía y un evento nuevo no tiene qué tipo ponerse.
      for (const [i, seed] of SEED_EVENT_KINDS.entries()) {
        const kindId = generateId();
        await appwrite.create(COLLECTIONS.eventKinds, kindId, {
          user_id: userId,
          name: seed.name,
          color: seed.color,
          kind_order: i,
          created_at: now,
        });
        created.push({ collection: COLLECTIONS.eventKinds, id: kindId });
      }
    } catch (err) {
      // Rollback manual, en orden inverso. Best-effort: si el rollback falla
      // lo logueamos pero igual devolvemos error — no queremos que un fallo
      // de limpieza se presente al usuario como "cuenta creada".
      for (const c of created.reverse()) {
        await appwrite.removeIfExists(c.collection, c.id).catch((e) => {
          console.error(`[register] rollback falló para ${c.collection}/${c.id}:`, e?.message);
        });
      }

      const e = err as AppwriteError;
      if (e.isConflict) {
        return NextResponse.json({ error: "Ya existe una cuenta con ese email" }, { status: 409 });
      }
      console.error("Error creando usuario:", e?.message);
      return NextResponse.json({ error: "Error al crear la cuenta" }, { status: 500 });
    }

    const token = await signToken({ userId, email: emailLower });

    const response = NextResponse.json(
      { ok: true, user: { id: userId, email: emailLower } },
      { status: 201 }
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
    console.error("Register error:", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
