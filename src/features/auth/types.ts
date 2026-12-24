import { z } from "zod";

// ─── Schemas de validación ────────────────────────────────────────────────────

export const RegisterSchema = z.object({
  email: z.string().email("Email inválido").max(254, "Email demasiado largo"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    // bcrypt trunca silenciosamente a 72 bytes: más allá de eso los caracteres
    // extra no aportan seguridad y confunden al usuario.
    .max(72, "La contraseña no puede superar los 72 caracteres")
    .regex(/[A-Za-z]/, "La contraseña debe tener al menos una letra")
    .regex(/[0-9]/, "La contraseña debe tener al menos un número"),
});

export const LoginSchema = z.object({
  email: z.string().email("Email inválido").max(254, "Email demasiado largo"),
  // Max generoso (no 72): no rechazar contraseñas largas ya registradas que
  // bcrypt truncó al crear la cuenta. Solo evita payloads absurdos.
  password: z.string().min(1, "La contraseña es requerida").max(1024),
});

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;

export interface UserRecord {
  id: string;
  email: string;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  email: string;
}

export type AuthResult =
  | { ok: true; user: UserRecord; token: string }
  | { ok: false; error: string };
