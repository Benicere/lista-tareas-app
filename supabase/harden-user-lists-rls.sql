-- ============================================================================
-- ENDURECIMIENTO DE RLS PARA user_lists — 2026-06-12
--
-- Contexto: harden-rls.sql (2026-05-13) puso todas las tablas en deny-all,
-- pero user_lists se creó DESPUÉS (migrate-user-lists.sql) con la policy
-- vieja basada en current_setting('app.user_id') — el patrón pre-hardening.
--
-- Hoy esa policy no es explotable (current_setting devuelve NULL para anon,
-- así que no matchea ninguna fila), pero es inconsistente con el resto del
-- esquema y "segura por accidente". La alineamos al patrón deny-all.
--
-- Cómo correrlo: Supabase Dashboard > SQL Editor > New query > Paste > Run.
-- ============================================================================

drop policy if exists "user_lists_own" on user_lists;

alter table user_lists enable row level security;

create policy "user_lists_deny_all" on user_lists
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- Verificación:
-- select policyname, roles, cmd, qual from pg_policies
-- where tablename = 'user_lists';
