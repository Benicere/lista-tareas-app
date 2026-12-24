-- ============================================================================
-- Migración: reemplaza list_1_name..list_7_name de user_settings
--            por la tabla user_lists (1NF correcta).
--
-- Pasos:
--   1. Crear tabla user_lists
--   2. Backfill desde user_settings
--   3. Drop columnas viejas de user_settings
--
-- Correr en: Supabase Dashboard > SQL Editor > New query > Paste > Run
-- ============================================================================

-- ─── 1. Crear tabla ───────────────────────────────────────────────────────────

create table if not exists user_lists (
  user_id    uuid not null references users(id) on delete cascade,
  list_index smallint not null check (list_index between 1 and 7),
  name       text not null,
  primary key (user_id, list_index)
);

alter table user_lists enable row level security;

create policy "user_lists_own" on user_lists
  using (user_id::text = current_setting('app.user_id', true));

-- ─── 2. Backfill desde user_settings ─────────────────────────────────────────
-- Por cada usuario copia los nombres custom que tenga.
-- Si una columna es NULL o vacía, no se inserta (el API devuelve el default numérico).

insert into user_lists (user_id, list_index, name)
select user_id, 1, list_1_name from user_settings where list_1_name is not null and list_1_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 2, list_2_name from user_settings where list_2_name is not null and list_2_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 3, list_3_name from user_settings where list_3_name is not null and list_3_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 4, list_4_name from user_settings where list_4_name is not null and list_4_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 5, list_5_name from user_settings where list_5_name is not null and list_5_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 6, list_6_name from user_settings where list_6_name is not null and list_6_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

insert into user_lists (user_id, list_index, name)
select user_id, 7, list_7_name from user_settings where list_7_name is not null and list_7_name <> ''
on conflict (user_id, list_index) do update set name = excluded.name;

-- ─── 3. Drop columnas viejas ──────────────────────────────────────────────────
-- Solo correr DESPUÉS de verificar que el backfill salió bien.
-- Verificación: select count(*) from user_lists;  → debería ser > 0

alter table user_settings
  drop column if exists list_1_name,
  drop column if exists list_2_name,
  drop column if exists list_3_name,
  drop column if exists list_4_name,
  drop column if exists list_5_name,
  drop column if exists list_6_name,
  drop column if exists list_7_name;
