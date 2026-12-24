# Lista de Tareas v3.0

App personal de gestión de tareas, checklists y agenda semanal con
sincronización multi-dispositivo, 100% cloud (sin localStorage para datos
del dominio).

**Producción:** https://listatareasv3.vercel.app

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

```bash
npm install
npm run dev        # requiere .env.local (ver docs/ARQUITECTURA.md)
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
