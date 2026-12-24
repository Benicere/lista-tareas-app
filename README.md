# Lista de Tareas v3 — tasks, checklists and a weekly planner

> **Status:** in production, used daily · Reviewed: 24/12/2026 · 🇪🇸 [Español](README.es.md)
>
> **Live:** https://listatareasv3.vercel.app

A personal task manager with multi-device sync and push reminders. All domain data lives in the
cloud, nothing in `localStorage`. The interface is in Spanish.

## Features

- Nine task buckets: **Today**, **Tomorrow** and seven renamable lists. Tasks have priority,
  category, due date, notes, subtasks and time tracking (estimated vs actual).
- Standalone checklists with items and subtasks.
- **Weekly planner** (Sunday → Saturday): events are drawn as colored areas by type, to the minute,
  with drag to move, recurrence and push reminders that arrive even with the app closed.
- **Performance analyzer**: daily score, consistency, trend, streaks, weekday and category
  patterns. The formulas are documented in [docs/ANALISIS_MATEMATICO_CALCULOS.md](docs/ANALISIS_MATEMATICO_CALCULOS.md).
- Undo/redo, copy/paste between lists, JSON import/export.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind 4 · Appwrite (database) · own auth
with bcrypt and JWT in an httpOnly cookie · Upstash Redis (rate limiting) · Web Push (VAPID) ·
Vercel. A tiny Python script on a VPS triggers the reminders every minute.

The backend was Supabase/Postgres until 2026-09-11. The migration did not touch the `/api/*`
boundary: the client never talked to the database directly, before or after.

## Engineering highlights

- **Server-side isolation.** Every endpoint filters by the session's user; a security audit found
  an IDOR in the bulk upsert and it was fixed with tests ([docs/AUDITORIA.md](docs/AUDITORIA.md)).
- **Sync that survives races.** Dirty flags, flush-before-GET, server-side versioning and diff
  sync. Four real sync bugs and their lessons are written up in [docs/DEBUGGING_SYNC.md](docs/DEBUGGING_SYNC.md).
- **Tests that hit reality.** Several hundred unit tests (vitest), plus an end-to-end script that runs
  against the real app and verifies each step **in the database**, not in the HTTP response. It
  exists because the unit tests once passed while the app could not even register a user.
- **Schema as code.** The Appwrite schema is created and verified by scripts
  ([`scripts/appwrite-schema.mjs`](scripts/appwrite-schema.mjs), [`scripts/appwrite-verify.mjs`](scripts/appwrite-verify.mjs)).

## Run it

```bash
npm install
cp .env.example .env.local   # fill in Appwrite, JWT secret, Upstash and VAPID keys
npm run dev
```

Checks before pushing:

```bash
npm test               # unit tests, fast, no network
npx tsc --noEmit
npx next build
npm run test:e2e       # with the dev server running: checks against the real app and database
npm run schema:verify  # real Appwrite config vs the declared schema
```

## Documentation

| Document | What it is |
|---|---|
| [ARQUITECTURA.md](docs/ARQUITECTURA.md) | Layers, sync flow, security |
| [arquitectura-db.html](docs/arquitectura-db.html) | Interactive diagram of the database |
| [DEBUGGING_SYNC.md](docs/DEBUGGING_SYNC.md) | The sync bugs and what they taught |
| [AUDITORIA.md](docs/AUDITORIA.md) | Security and code audits |
| [ANALISIS_MATEMATICO_CALCULOS.md](docs/ANALISIS_MATEMATICO_CALCULOS.md) | Analyzer formulas |
| [BUENAS_PRACTICAS.md](docs/BUENAS_PRACTICAS.md) | Project conventions and anti-patterns |
| [scripts/vps/README.md](scripts/vps/README.md) | The reminder trigger on the VPS |

The [`supabase/`](supabase/) folder is kept as history: the SQL from the Postgres era.
