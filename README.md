# Lista · weekly planner and task manager

[Open the app](https://listatareasv3.vercel.app) · [Español](README.es.md) · [Task list screenshot](docs/tasks.png) · [![CI](https://github.com/Benicere/lista-tareas-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Benicere/lista-tareas-app/actions/workflows/ci.yml)

Move a meeting on your phone while the same week is open on your laptop.
An old response arriving on the laptop used to undo edits. I traced four different ways
that could happen and wrote [the debugging log](docs/DEBUGGING_SYNC.md) and
[regression tests](src/lib/__tests__/syncRaces.test.ts).

![Weekly planner with sample events grouped by category](docs/agenda.png)

Both screenshots use the actual interface with fictional data. The app stores tasks,
checklists and events in Appwrite and sends reminders through Web Push.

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

To run unit tests locally, use Node.js 22, `npm ci` and `npm test`.
For the full app, use a development Appwrite project. Fill in `.env.local` with the endpoint
(including `/v1`), project ID, a server key with schema creation permissions, a fresh JWT secret
and Upstash credentials. Push reminders also need VAPID values and a dispatch secret.
Use an isolated database for the end-to-end suite because it writes to the configured database.

```bash
npm ci
cp .env.example .env.local
# Fill in .env.local before continuing.
node scripts/appwrite-schema.mjs
npm run schema:verify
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

## License

MIT. See [LICENSE](LICENSE).
