# Archivo histórico — schema de Supabase

> **Sin uso desde el 2026-09-11.** El backend de la app es Appwrite.

Estos `.sql` son de cuando la base era Postgres en Supabase. Se conservan como
registro: documentan el schema original, las migraciones que se corrieron y el
hardening de RLS (incluido el fix del bug #5, RLS abierta con la anon key
pública en el bundle).

**El schema actual** vive en `scripts/appwrite-schema.mjs` (lo crea, idempotente)
y se verifica contra la base real con `npm run schema:verify`.

| Archivo | Qué era |
|---|---|
| `schema.sql` | Schema completo: tablas, índices, la función `create_user_with_settings` |
| `harden-rls.sql` | RLS en deny-all para anon/authenticated (fix del bug #5) |
| `harden-user-lists-rls.sql` | Lo mismo para `user_lists` (2026-07-06) |
| `fix-analyzer-rls.sql` | El que ABRIÓ las policies y causó el bug #5 — se conserva como advertencia |
| `migrate-priority-critica.sql` | Alta del valor `critica` en el enum de prioridad |
| `migrate-user-lists.sql` | Migración de `user_settings.list_N_name` a la tabla `user_lists` |

Equivalencias con Appwrite, por si hay que leer el original:

- Tablas → colecciones. Filas → documentos. `id` (uuid) → `$id`.
- `jsonb` (`subtasks`, `items`, `data`) → String con JSON serializado.
- RLS deny-all → permisos vacíos + `documentSecurity` off.
- `service_role key` → `APPWRITE_API_KEY`.
- `create_user_with_settings()` → replicada en `/api/auth/register` con
  rollback manual (Appwrite no tiene transacciones).
