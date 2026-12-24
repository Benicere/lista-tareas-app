-- ============================================================================
-- Migración: agrega 'critica' como prioridad válida en la tabla tasks.
--
-- El CHECK constraint de Postgres no se puede modificar directamente —
-- hay que dropearlo y recrearlo.
--
-- Correr en: Supabase Dashboard > SQL Editor > New query > Paste > Run
-- ============================================================================

-- 1. Buscar el nombre del constraint actual (por si acaso difiere del default)
-- SELECT conname FROM pg_constraint WHERE conrelid = 'tasks'::regclass AND contype = 'c' AND conname LIKE '%priority%';

-- 2. Dropear el constraint viejo
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_priority_check;

-- 3. Recrear con 'critica' incluido
ALTER TABLE tasks
  ADD CONSTRAINT tasks_priority_check
  CHECK (priority IN ('critica', 'alta', 'media', 'baja'));
