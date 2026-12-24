-- ============================================================================
-- ENDURECIMIENTO DE RLS — 2026-05-13
--
-- Contexto: las policies anteriores estaban en `using (true) with check (true)`
-- (ver fix-analyzer-rls.sql). Eso permitía que cualquiera con la anon key
-- (que está pública en el bundle del cliente) leyera y modificara TODA la
-- base de datos directamente, saltándose la API.
--
-- Solución: la API ahora usa la SERVICE_ROLE key, que bypasea RLS por
-- diseño. Cerramos las policies al resto del mundo.
--
-- Después de correr este script:
--   ✅ Todo lo que llegue por SERVICE_ROLE (la API) funciona normal.
--   ❌ Cualquier request con anon key recibe 0 filas / acceso denegado.
--   ❌ Si alguien obtiene la anon key del bundle, no puede hacer nada.
--
-- Cómo correrlo: Supabase Dashboard > SQL Editor > New query > Paste > Run.
-- ============================================================================

-- ─── DROP de todas las policies viejas ────────────────────────────────────────

drop policy if exists "analyzer_history_own" on analyzer_history;
drop policy if exists "analyzer_history_all" on analyzer_history;

drop policy if exists "users_self" on users;
drop policy if exists "users_all" on users;

drop policy if exists "user_settings_self" on user_settings;
drop policy if exists "user_settings_all" on user_settings;

drop policy if exists "categories_own" on categories;
drop policy if exists "categories_all" on categories;

drop policy if exists "tasks_own" on tasks;
drop policy if exists "tasks_all" on tasks;

drop policy if exists "checklists_own" on checklists;
drop policy if exists "checklists_all" on checklists;

-- ─── Asegurar RLS habilitado (idempotente) ────────────────────────────────────

alter table users           enable row level security;
alter table user_settings   enable row level security;
alter table categories      enable row level security;
alter table tasks           enable row level security;
alter table checklists      enable row level security;
alter table analyzer_history enable row level security;

-- ─── Policies estrictas (deny-all para anon/authenticated) ────────────────────
-- La API usa SERVICE_ROLE, que tiene el rol BYPASSRLS implícito a nivel de
-- Postgres — no necesita pasar por estas policies. Para el resto:
--   • anon (usado desde el browser con la public key)
--   • authenticated (Supabase Auth — no lo usamos, pero por las dudas)
-- Las policies dicen "ninguna fila visible, ninguna modificación permitida".

create policy "users_deny_all" on users
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "user_settings_deny_all" on user_settings
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "categories_deny_all" on categories
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "tasks_deny_all" on tasks
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "checklists_deny_all" on checklists
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "analyzer_history_deny_all" on analyzer_history
  as restrictive
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- ─── Verificación rápida (corré esto para confirmar) ──────────────────────────
-- select schemaname, tablename, policyname, roles, cmd, qual
-- from pg_policies where schemaname = 'public' order by tablename, policyname;
