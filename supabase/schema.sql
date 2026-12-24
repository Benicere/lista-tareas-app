-- ============================================================================
-- Lista de Tareas 3.0 — Schema SQL para Supabase
-- Correr en: Supabase Dashboard > SQL Editor > New query > Paste > Run
-- ============================================================================

-- Habilitar extensiones necesarias
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ─── USERS ────────────────────────────────────────────────────────────────────
-- Auth simple custom (no usa Supabase Auth).
-- Password se guarda hasheada con bcrypt (cost 12) desde la API route.

create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  email       text unique not null,
  password_hash text not null,
  created_at  timestamptz default now()
);

-- ─── USER SETTINGS ────────────────────────────────────────────────────────────
-- Configuracion por usuario: nombres de listas, tema, accent color, etc.

create table if not exists user_settings (
  user_id     uuid primary key references users(id) on delete cascade,
  dark_mode   boolean default false,
  accent      text default '#4F46E5',
  density     text default 'comoda',
  list_1_name text default '1',
  list_2_name text default '2',
  list_3_name text default '3',
  list_4_name text default '4',
  list_5_name text default '5',
  list_6_name text default '6',
  list_7_name text default '7',
  updated_at  timestamptz default now()
);

-- ─── CATEGORIES ───────────────────────────────────────────────────────────────

create table if not exists categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  name       text not null,
  created_at timestamptz default now(),
  unique (user_id, name)
);

-- ─── TASKS ────────────────────────────────────────────────────────────────────

create table if not exists tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  text             text not null,
  completed        boolean default false,
  failed           boolean default false,
  category         text default '',
  priority         text default 'media' check (priority in ('critica', 'alta', 'media', 'baja')),
  due_date         text,                     -- formato dd/MM/yyyy (compat con app)
  notes            text default '',
  list_type        text not null default 'hoy',
  estimated_time   int default 0,            -- minutos
  actual_time      int default 0,            -- minutos
  time_tracking    boolean default false,
  time_start       timestamptz,
  subtasks         jsonb default '[]',
  task_order       int default 0,
  expanded         boolean default false,
  created_at       timestamptz default now(),
  completed_at     timestamptz
);

create index if not exists idx_tasks_user_id on tasks(user_id);
create index if not exists idx_tasks_list_type on tasks(user_id, list_type);

-- ─── CHECKLISTS ───────────────────────────────────────────────────────────────

create table if not exists checklists (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  title       text not null,
  description text default '',
  color       text default '',
  items       jsonb default '[]',
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index if not exists idx_checklists_user_id on checklists(user_id);

-- ─── ANALYZER HISTORY ─────────────────────────────────────────────────────────
-- Historial del analizador de rendimiento.

create table if not exists analyzer_history (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references users(id) on delete cascade,
  fecha_archivo text not null,
  fecha_subida  timestamptz default now(),
  data          jsonb not null,
  unique (user_id, fecha_archivo)   -- evita duplicados por fecha
);

create index if not exists idx_analyzer_history_user_id on analyzer_history(user_id);

-- ─── ROW LEVEL SECURITY ───────────────────────────────────────────────────────
-- Cada usuario solo puede ver/editar sus propios datos.
-- Estas policies se activan SIEMPRE, incluso si alguien logra pasar el app.

alter table users enable row level security;
alter table user_settings enable row level security;
alter table categories enable row level security;
alter table tasks enable row level security;
alter table checklists enable row level security;
alter table analyzer_history enable row level security;

-- users: solo puede ver/editar su propio registro
-- La API usa la anon key con el user_id extraido del JWT propio (no Supabase Auth).
-- Por eso las policies usan current_setting para pasar el user_id desde la API.
-- Esto es el patron "custom auth + RLS" de Supabase.

create policy "users_self" on users
  using (id::text = current_setting('app.user_id', true));

create policy "user_settings_self" on user_settings
  using (user_id::text = current_setting('app.user_id', true));

create policy "categories_own" on categories
  using (user_id::text = current_setting('app.user_id', true));

create policy "tasks_own" on tasks
  using (user_id::text = current_setting('app.user_id', true));

create policy "checklists_own" on checklists
  using (user_id::text = current_setting('app.user_id', true));

create policy "analyzer_history_own" on analyzer_history
  using (user_id::text = current_setting('app.user_id', true));

-- ─── FUNCION HELPER ───────────────────────────────────────────────────────────
-- Permite insertar un usuario y sus settings en una sola transaccion.

create or replace function create_user_with_settings(
  p_email text,
  p_password_hash text
) returns uuid as $$
declare
  new_user_id uuid;
begin
  insert into users (email, password_hash)
  values (p_email, p_password_hash)
  returning id into new_user_id;

  insert into user_settings (user_id)
  values (new_user_id);

  -- Categorias por defecto
  insert into categories (user_id, name) values
    (new_user_id, 'Personal'),
    (new_user_id, 'Trabajo'),
    (new_user_id, 'Compras'),
    (new_user_id, 'Salud'),
    (new_user_id, 'Educación');

  return new_user_id;
end;
$$ language plpgsql security definer;
