# Lista · agenda semanal y tareas

[Abrí la app](https://listatareasv3.vercel.app) · [English](README.md) · [Ver lista de tareas](docs/tasks.png) · [![CI](https://github.com/Benicere/lista-tareas-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Benicere/lista-tareas-app/actions/workflows/ci.yml)

Movés una reunión en el celular mientras tenés la agenda abierta en la compu.
Antes, una respuesta vieja del servidor podía pisar ese cambio. Documenté
[cuatro fallas de sincronización](docs/DEBUGGING_SYNC.md) y dejé
[pruebas de regresión](src/lib/__tests__/syncRaces.test.ts).

![Agenda semanal con eventos de ejemplo por categoría](docs/agenda.png)

Las capturas muestran la interfaz real con datos ficticios. La app guarda tareas,
listas y eventos en Appwrite y manda recordatorios por Web Push.

## Features

- 9 buckets de tareas: **Hoy**, **Mañana** y 7 listas numeradas renombrables.
- Tareas con prioridad, categoría, fecha límite, notas, subtareas y tracking
  de tiempo (estimado vs real).
- Checklists independientes con ítems y subtareas.
- **Agenda semanal** (domingo → sábado) de doble entrada: los eventos se
  dibujan como áreas coloreadas por tipo, con horario al minuto (13:17 a
  16:49 se ve exactamente así). Navegación de semanas sin tope de fecha y
  buscador para saltar a cualquier día.
- **Analizador** de rendimiento: score diario, consistencia, tendencia,
  rachas, patrones por día de semana y por categoría, recomendaciones.
- Undo/redo, copy/paste de tareas entre listas, import/export JSON,
  swap Hoy↔Mañana.
- Sección **Herramientas** que embebe la app de utilidades.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind v4 ·
Appwrite (base de datos; auth propia con JWT en cookie httpOnly) ·
Upstash Redis (rate limit) · Vercel.

> El backend era Supabase/Postgres hasta el 2026-09-11. La migración no tocó
> la frontera `/api/*`: el cliente nunca habló con la base directo, ni antes
> ni ahora.

## Desarrollo

Para los tests unitarios alcanza con Node.js 22, `npm ci` y `npm test`.
Para correr la app, usá un proyecto de desarrollo de Appwrite. Completá `.env.local` con
el endpoint (incluido `/v1`), el ID del proyecto, una clave de servidor que permita crear el esquema,
un secreto JWT propio y los datos de Upstash. Para los avisos configurá también VAPID y el secreto del disparador.
El test de punta a punta escribe en la base configurada. Usá una base aislada.

```bash
npm ci
cp .env.example .env.local
# Completá .env.local antes de seguir.
node scripts/appwrite-schema.mjs
npm run schema:verify
npm run dev
```

Verificación antes de pushear:

```bash
npm test              # tests unitarios (rápido, sin red)
npx tsc --noEmit
npx next build
```

Con el server levantado (`npm run dev`), la prueba que de verdad vale:

```bash
npm run test:e2e      # chequeos contra la app real, verificando en la base
npm run schema:verify # la config real de Appwrite vs. el schema declarado
```

## Documentación

Toda la documentación del proyecto vive en [`docs/`](docs/):

| Documento | Qué es |
|---|---|
| [ARQUITECTURA.md](docs/ARQUITECTURA.md) | Mapa por capas, flujo de sync, seguridad |
| [arquitectura-db.html](docs/arquitectura-db.html) | Diagrama interactivo de la base de datos (forma + dinámica) |
| [DEBUGGING_SYNC.md](docs/DEBUGGING_SYNC.md) | Bitácora de los bugs de sync (4 episodios) y sus lecciones |
| [AUDITORIA.md](docs/AUDITORIA.md) | Informes de las auditorías (2026-06-08, 2026-07-06 y post-migración 2026-09-11) |
| [ANALISIS_MATEMATICO_CALCULOS.md](docs/ANALISIS_MATEMATICO_CALCULOS.md) | Fórmulas del Analizador |
| [BUENAS_PRACTICAS.md](docs/BUENAS_PRACTICAS.md) | Convenciones y anti-patrones del proyecto |

El schema de Appwrite se crea y se verifica con scripts, que son su fuente de
verdad: [`scripts/appwrite-schema.mjs`](scripts/appwrite-schema.mjs) (idempotente)
y [`scripts/appwrite-verify.mjs`](scripts/appwrite-verify.mjs).

La carpeta [`supabase/`](supabase/) queda como **archivo histórico**: son los
SQL de cuando el backend era Postgres. No se usan desde el 2026-09-11.

## Licencia

MIT. Ver [LICENSE](LICENSE).
