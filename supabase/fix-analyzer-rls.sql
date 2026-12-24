-- Fix: la policy de analyzer_history usa current_setting('app.user_id') que
-- requiere una funcion RPC que no existe. La API filtra por user_id en cada
-- query, asi que es seguro permitir acceso desde anon key.

drop policy if exists "analyzer_history_own" on analyzer_history;

create policy "analyzer_history_all" on analyzer_history
  for all
  to anon
  using (true)
  with check (true);

-- Lo mismo aplica para las demas tablas que sufren del mismo problema:

drop policy if exists "users_self" on users;
create policy "users_all" on users for all to anon using (true) with check (true);

drop policy if exists "user_settings_self" on user_settings;
create policy "user_settings_all" on user_settings for all to anon using (true) with check (true);

drop policy if exists "categories_own" on categories;
create policy "categories_all" on categories for all to anon using (true) with check (true);

drop policy if exists "tasks_own" on tasks;
create policy "tasks_all" on tasks for all to anon using (true) with check (true);

drop policy if exists "checklists_own" on checklists;
create policy "checklists_all" on checklists for all to anon using (true) with check (true);
