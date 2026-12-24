# Auditoría del proyecto — Lista de Tareas 3.0

> **Nota 2026-09-11** — el cuerpo de este informe es del 2026-06-08, cuando el
> backend era Supabase. Sus hallazgos siguen vigentes salvo donde la migración
> a Appwrite los cambió; ver la sección "Revisión post-migración" al final.

**Fecha:** 2026-06-08
**Alcance:** Arquitectura, Seguridad, Código de funcionamiento general, Fórmulas (Analizador), UX/UI.
**Estado del código auditado:** rama `main` tras los fixes de scoring/UX de tiempo del mismo día.

Este documento es el informe de la auditoría completa. Los hallazgos marcados
✅ ya fueron arreglados en la misma pasada; los marcados 📌 quedan como deuda
documentada con su justificación.

---

## Resumen ejecutivo

La base del proyecto es **sólida**: auth con bcrypt cost 12, JWT fail-fast en
cookie httpOnly+sameSite, RLS deny-all + service_role solo en server, rate-limit
en Redis, sync robusto con dirty-flags y flush-antes-de-GET, fórmulas
matemáticamente correctas y arquitectura por capas limpia.

La auditoría encontró **1 vulnerabilidad alta** (IDOR en el bulk upsert), **1
media** (register sin rate-limit + enumeración de emails) y varios puntos
menores de código/UX. Los accionables fueron arreglados; el resto quedó
documentado.

| Severidad | Cantidad | Estado |
|-----------|----------|--------|
| 🔴 Alta   | 1 (S1)   | ✅ arreglada |
| 🟠 Media  | 1 (S2)   | ✅ arreglada |
| 🟡 Baja   | 5        | ✅ **todas arregladas** |
| 🟢 Nit    | 3        | ✅ **todas arregladas** |

> **Segunda pasada (mismo día):** tras la primera tanda (S1, S2, C1, C2, U1),
> se decidió arreglar **todo** lo accionable. S3, S4, C3, F1, F2, U2, U3 y el
> caso de `category` quedaron resueltos. Ya no queda deuda de esta auditoría
> salvo la migración estructural de `category` a FK, que se resolvió por su
> síntoma (rename que propaga) en vez de tocar el schema.

---

## 1. Seguridad

### 🔴 S1 — IDOR en el bulk upsert de tasks/checklists ✅ ARREGLADO

**Archivos:** `src/app/api/tasks/route.ts`, `src/app/api/checklists/route.ts`

La tabla `tasks` (y `checklists`) tiene como PK únicamente `id` (uuid), no la
clave compuesta `(id, user_id)`. El POST hacía:

```ts
upsert(rows, { onConflict: "id" })   // user_id seteado a session.userId en cada row
```

Como el conflict se resuelve por `id`, si un atacante autenticado enviaba el
`id` de una tarea de **otro usuario**, el upsert hacía `UPDATE` de esa fila,
**reasignándole `user_id = atacante`** y sobrescribiendo el contenido. La tarea
de la víctima desaparecía de su cuenta y aparecía en la del atacante. El
`.eq("user_id", ...)` no protege en upsert (solo aplica a select/delete).

**Fix:** antes del upsert, un `SELECT id, user_id WHERE id IN (...)` verifica que
ningún `id` entrante pertenezca a otro usuario. Si alguno es ajeno → `403`.

> Alternativa considerada y descartada por ahora: migrar el PK a `(id, user_id)`.
> Es más limpio pero rompe el `onConflict` actual y requiere migración de datos.
> El check de ownership es defensivo y suficiente.

### 🟠 S2 — `/api/register` sin rate-limit + enumeración de emails ✅ ARREGLADO

**Archivos:** `src/app/api/auth/register/route.ts`, `src/features/auth/utils/rateLimit.ts`

El endpoint de registro no tenía rate-limit (a diferencia de login). Combinado
con el `409 "Ya existe una cuenta con ese email"`, permitía **enumerar qué
emails están registrados** sondeando masivamente — justo lo que el login evita
con su mensaje genérico.

**Fix:** nueva función `checkRegisterRateLimit(ip)` (sliding window Upstash, 5
registros/hora por IP, prefix `ratelimit:register`). Aplicada al inicio del POST.
El 409 sigue siendo claro para el usuario legítimo, pero el rate-limit corta el
abuso de sondeo.

### 🟡 S3 — El middleware no cubre todos los endpoints ✅ ARREGLADO

**Archivo:** `src/middleware.ts`

`PROTECTED` listaba rutas a mano y se había quedado corta: faltaban
`/api/settings`, `/api/list-names`, `/api/analyzer`, y listaba `/api/analytics`
que no existe. No era explotable (cada endpoint valida `getSession`), pero la
lista desactualizada confundía.

**Fix:** se invirtió la lógica — todo `/api/*` se protege por defecto salvo una
allowlist `PUBLIC_API_PREFIXES = ["/api/auth/"]`. Imposible que se quede corta al
agregar endpoints. Además, una API protegida sin sesión ahora devuelve **401
JSON** (no un redirect 307 a HTML), que es lo que el cliente espera.

### 🟡 S4 — Sin límite de tamaño de payload en bulk upsert ✅ ARREGLADO

**Fix:** cap de `2000` tareas y `500` checklists por payload, con `413` si se
excede. Muy por encima de uso humano real; protege la cuota de Supabase.

### Lo que está BIEN (no tocar)

- **bcrypt cost 12** (~250ms/hash) — balance correcto fuerza bruta vs UX.
- **JWT fail-fast**: sin `JWT_SECRET` el middleware y el firmador tiran error,
  no hay fallback a secret hardcodeado.
- **Cookie** httpOnly + secure(prod) + sameSite=lax — mitiga XSS y CSRF.
- **service_role solo en server** (sin prefijo `NEXT_PUBLIC_`), RLS deny-all
  como defensa en profundidad.
- **Login anti-enumeración**: mensaje genérico + registra intento fallido
  incluso si el email no existe.
- **Rate-limit de login** en Redis (sliding window) — estado compartido entre
  lambdas, no evadible por instancia.

---

## 2. Arquitectura

Limpia y bien separada por capas (`lib` → `shared` → `features` → `app`). El
refactor desde el monolito de 1500 líneas a hooks de dominio + context
orquestador está bien ejecutado.

### 🟡 C3 — Context value sin memoizar ✅ ARREGLADO

**Archivo:** `src/app/context/TaskContext.tsx`

El objeto `value` del Provider se reconstruía en cada render, re-renderizando a
todos los consumidores. **Fix:** los handlers locales se estabilizaron con
`useCallback`, `useChecklists` se memoizó en el caller, y el `value` se envolvió
en `useMemo` con sus dependencias reales. De paso, `setFilter` y `toggleFocusMode`
pasaron a usar updaters funcionales (más correctos, no capturan estado derivado).

> Refactor del archivo más sensible (orquesta el sync). Type-check y build
> pasan, pero conviene probar la app a fondo (multi-tab) antes de confiar 100%.

### 🟡 deuda vieja — `tasks.category` es TEXT, no FK ✅ RESUELTO (por síntoma)

Renombrar/borrar una categoría dejaba las tasks viejas con el nombre viejo.
En vez de migrar el schema (riesgo sobre datos en producción), se resolvió el
**síntoma de raíz**:
- `removeCategory` ya limpiaba las tasks afectadas (`category → ""`).
- Nuevo `PATCH /api/categories` (rename) que **propaga el nuevo nombre a todas
  las tasks** del usuario en la DB, y maneja la fusión si el destino ya existe.
- `renameCategory` en `useCategories` + `TaskContext` (actualiza tasks en memoria).
- UI: doble-click en una categoría dentro de `TaskForm` para renombrarla.

La migración a `category_id uuid` sigue siendo el fix estructural ideal, pero ya
no hay inconsistencia de datos observable.

---

## 3. Código de funcionamiento general

### 🟡 C1 — Comentario desactualizado en TaskContext ✅ ARREGLADO

El header de `TaskContext.tsx` listaba `shared/hooks/useLocalStorage.ts` como
capa de persistencia, pero localStorage fue eliminado (bug #4, app cloud-only).
Corregido a `useTaskSync.ts`.

### 🟡 C2 — Import no regeneraba IDs ✅ ARREGLADO

`importTasks` / `importChecklists` / `importAllData` insertaban las entidades
con sus IDs originales. Importar un backup **propio** colisionaba con los IDs ya
presentes y el upsert (`onConflict:id`) los pisaba en vez de agregar copias
(`pasteTasks` sí regeneraba, era inconsistente). Fix: se regeneran los IDs al
importar.

### Lo que está BIEN

- `useTasksOps`: updates 100% inmutables, `setTasks((prev) => ...)` evita stale
  closures, `reorderTasks` reindexa `order` (fix bug #3).
- `useTaskSync`: dirty-flags, flush-antes-de-GET en focus (evita el race del
  GET pisando cambios), `sendBeacon` en unload. Muy bien pensado.
- Manejo de errores de sync visible vía `SyncErrorBanner` (`role="alert"`).

---

## 4. Fórmulas (Analizador)

Todas las fórmulas son **matemáticamente correctas** y están documentadas en
`ANALISIS_MATEMATICO_CALCULOS.md`: promedio ponderado del score diario, CV para
consistencia, regresión lineal para tendencia, contador secuencial para racha,
buckets para categorías/días.

### 🟡 F1 — Efecto secundario del fix de score sin tiempo ✅ ARREGLADO

Tras el fix de score (bug #16), `cumplimientoPlan` podía dar valores bajos con
pocas tareas cronometradas y disparar recomendaciones temporales poco
representativas.

**Fix:** `generateRecommendations` ahora recibe `tareasConTiempo` y las reglas
que comparan tiempo (1, 3 y el fallback positivo) exigen un mínimo de 5 tareas
con tiempo estimado. Sin esos datos, no opinan sobre tiempo (mismo principio de
muestra mínima que el resto del analizador). El fallback positivo cae a usar solo
`exitoTareas` cuando no hay datos de tiempo.

### 🟢 F2 — Doble umbral de "mejor/peor día" ✅ ARREGLADO

El `5` mágico de `computeWeekdayStats` se extrajo a la constante
`WEEKDAY_GAP_MIN` con un comentario que aclara que es un umbral **distinto y a
propósito** del de `generateRecommendations` (gap ≥ 15): uno decide el texto del
chip de la grilla, el otro si vale una recomendación accionable. Comportamiento
intacto, confusión eliminada.

---

## 5. UX / UI

### 🟢 U1 — Dead code en TaskForm ✅ ARREGLADO

`convertFromDateInput` estaba declarada y nunca usada (generaba warning de
build). Eliminada.

### 🟢 U2 — Categoría "Sin categoría" como string vs vacío ✅ ARREGLADO

`TaskForm.handleSubmit` ahora guarda `category: ""` (no el literal "Sin
categoría") cuando el usuario no elige. La representación interna es `""` en toda
la app; "Sin categoría" es solo la etiqueta de UI del `<option value="">`.

### 🟢 U3 — EvolutionChart sin accesibilidad / etiquetas solapadas ✅ ARREGLADO

**Archivo:** `src/features/analytics/components/EvolutionChart.tsx`

**Fix:** el `<svg>` ahora tiene `role="img"` + un `aria-label` que describe el
gráfico (cantidad de días, promedio, primero→último) para lectores de pantalla.
Las etiquetas del eje X se muestran con densidad reducida (1 de cada N, ~12 máx,
primero y último siempre) para que no se solapen con muchos días.

### Lo que está BIEN

- Tokens CSS custom consistentes, dark mode via clase en `<html>`.
- Estados de carga/error de sync visibles y accionables (Reintentar).
- El input inline de minutos (agregado hoy) elimina el flujo tosco de
  expandir → Marcar → escribir.

---

## Checklist de fixes aplicados en esta auditoría

**Primera pasada:**
- [x] S1 — IDOR: check de ownership antes del upsert en tasks y checklists
- [x] S2 — rate-limit de registro por IP + corte de enumeración de emails
- [x] C1 — comentario desactualizado de localStorage en TaskContext
- [x] C2 — regeneración de IDs al importar tasks/checklists
- [x] U1 — eliminado dead code `convertFromDateInput`

**Segunda pasada (arreglar todo lo accionable):**
- [x] S3 — middleware protege `/api/*` por defecto (allowlist `/api/auth/`) + 401 JSON
- [x] S4 — cap de tamaño de payload en bulk upsert (2000 tasks / 500 checklists)
- [x] C3 — `useMemo`/`useCallback` en TaskContext (+ updaters funcionales)
- [x] F1 — recomendaciones de tiempo exigen ≥5 tareas con tiempo estimado
- [x] F2 — umbral de "mejor/peor día" extraído a constante + documentado
- [x] U2 — "Sin categoría" se guarda como `""` (representación única)
- [x] U3 — `role="img"` + aria-label + densidad de etiquetas en EvolutionChart
- [x] `category` — rename que propaga a tasks (PATCH + UI doble-click), sin migrar schema

## Deuda restante (estructural, opcional)

- [ ] `tasks.category` TEXT → FK `category_id uuid` — fix estructural ideal.
      Ya no hay inconsistencia de datos observable (el rename propaga), así que
      es opcional. Requiere migración de datos en producción.

## Verificación

- `npx tsc --noEmit` ✅
- `npx next build` ✅
- Pendiente: prueba manual de la app (sobre todo multi-tab, por el refactor C3
  del context y el sync).

---
---

# Auditoría integral — 2026-07-06

**Alcance:** los ~85 archivos del proyecto, archivo por archivo (config, API
routes, features, shared, componentes, SQL). Segunda auditoría completa,
posterior a la del 2026-06-08.
**Commits:** `f14d753` (auditoría + fixes), `9479634` y `616af05` (saga del
sync, ver abajo), más `30911a8` (import a lista activa) y `51ce44a`
(Descargar todo).

## Bugs reales encontrados y arreglados

| # | Bug | Archivo(s) |
|---|-----|-----------|
| 1 | **Undo/redo roto de fábrica**: guardaba snapshot PRE-mutación pero restauraba `history[index-1]` → el primer undo saltaba dos estados; el estado más nuevo nunca entraba al historial (redo no podía volver). Reescrito `useHistory` con refs y snapshots POST-mutación. De paso la memoización del Provider pasó de decorativa a real (`tasksOps` y `saveToHistory` eran de identidad nueva por render). | `features/history/useHistory.ts`, `app/context/TaskContext.tsx` |
| 2 | **Pills "Todas"/"Sin categoría" vaciaban la lista**: guardaban el literal `"todas"`/`"sin-categoria"` y el filtro buscaba tareas con esa categoría/prioridad exacta → cero resultados. | `TaskContext.tsx` (toggleFilter), `taskFilters.ts`, `TaskFilters.tsx` |
| 3 | **Drag & drop con filtros activos movía la tarea equivocada** (índices sobre la lista filtrada vs reorder sobre la completa). Solo se protegía `sortBy`. | `TaskList.tsx` |
| 4 | **Fecha UTC en estadísticas**: después de las 21:00 (ART) `toISOString()` etiquetaba el JSON con el día siguiente — verificado en los datos reales del historial del usuario. | `TaskStats.tsx`, `AdvancedPerformanceAnalyzer.tsx` |
| 5 | **Sync (3 capas, ver DEBUGGING_SYNC.md episodio 3)**: GET de onFocus pisaba cambios tras flush fallido; GETs stale vs POSTs posteriores; GETs emitidos con POST en vuelo → el cliente llegaba a BORRAR del server sus propias tareas recién creadas. | `useTaskSync.ts` |
| 6 | **Analizador**: re-subir la misma fecha no refrescaba la UI; FileReader sin `onerror` colgaba la subida; eliminar/limpiar sin check de `res.ok`. | `useAnalyzer.ts` |
| 7 | **Estados inconsistentes**: fallida+completada simultáneas; subtareas con `Date.now()` como id; `pasteTasks` no-funcional; `window.event` en rename de listas. | `useTasksOps.ts`, `Task.tsx`, `TaskContext.tsx`, `TaskList.tsx` |

## Hardening

- `analyzer` DELETE valida id entero (antes `parseInt` sin chequear).
- `settings` PATCH valida tipo y largo de cada campo (antes solo whitelist de claves).
- Caps de longitud server-side: categorías (60), nombres de listas (40).
- Password: máx 72 en registro (límite real de bcrypt), mensaje claro; login con
  máx laxo para no romper cuentas existentes.
- `useAuth`: try/catch de red en login/register/logout (antes un error de red
  dejaba la página sin feedback).
- CSP: `connect-src` reducido a `'self'` (el browser ya no habla con Supabase).
- RLS de `user_lists` alineada al patrón deny-all (`supabase/harden-user-lists-rls.sql`,
  ejecutado en producción el 2026-07-06 y verificado con `pg_policies`).

## Limpieza

- Borrados: `src/app/types/taskTypes.ts` (tipos fósiles v1), `.eslintrc.json`
  (duplicado del flat config), `@types/bcryptjs` y `@types/react-icons`
  (obsoletos, ambas libs traen tipos propios).
- Warnings de ESLint del build: de 14 a **cero**.
- `.env.local` actualizado: eliminada la referencia a la anon key revocada,
  agregada `SUPABASE_SERVICE_ROLE_KEY` (dev local volvía a funcionar).

## Decisiones conscientes (no tocado)

- `npm audit`: 2 moderate en `postcss` vía Next — build-time, riesgo práctico
  bajo; se resuelve con el próximo upgrade de Next.
- `theme.ts`/`cls.ts`/`useTheme`: sin consumidores hoy, pero documentados como
  sistema de migración incremental de estilos. Se conservan.
- TOCTOU teórico en el check anti-IDOR del upsert: ventana de microsegundos
  sobre UUIDs aleatorios — no explotable en la práctica.
- Nested `DragDropContext` en ChecklistList: no oficialmente soportado por la
  lib pero funciona; se documenta por si algún update lo rompe.

## Verificación

- `npx tsc --noEmit` ✅ y `npx next build` ✅ sin un solo warning.
- Sync verificado punta a punta contra la base (consulta directa con
  service_role): import de 8 tareas persistidas en `list_type='3'`,
  `task_order` 0..7, total consistente.


---

# Revisión post-migración a Appwrite (2026-09-11)

Migración de Supabase/Postgres a Appwrite. La frontera `/api/*` se mantuvo
intacta: mismos contratos HTTP, mismo camelCase, el cliente no se enteró.

## Qué se revisó y sigue en pie

- **Anti-IDOR (§S1).** Sobrevivió, adaptado. El `$id` del documento en Appwrite
  es global igual que el PK de Postgres, así que el riesgo es el mismo: mandar
  el id de una tarea ajena la pisaría. Ahora se rechaza con 403 cualquier id
  que exista en la base y no pertenezca al usuario de la sesión. Verificado en
  vivo: `npm run test:e2e` incluye el intento de robo y confirma contra la base
  que la tarea de la víctima queda intacta.
- **Rate limit (§S2).** Sin cambios — Upstash Redis, no dependía del backend de
  datos. Se comprobó funcionando durante las pruebas (devolvió 429 al repetir
  registros desde la misma IP).
- **Autorización en cada route (§S3).** Sin cambios, y ahora con un test de
  salud que falla si un handler nuevo no valida sesión.
- **Cap de tamaño.** `MAX_TASKS = 2000` y `MAX_CHECKLISTS = 500` se mantienen.

## Qué cambió

- **Sin transacciones.** El `upsert` transaccional de Postgres se reemplazó por
  N escrituras sueltas. Compensado con versionado server-side + diff sync (ver
  `DEBUGGING_SYNC.md` episodio 4). Es el hallazgo estructural de esta pasada.
- **Sin RLS.** Las colecciones tienen permisos vacíos + `documentSecurity` off,
  el equivalente al deny-all. La API key bypasea permisos, igual que la
  `service_role` bypaseaba RLS. **El aislamiento real lo hace el filtro por
  `user_id` en cada endpoint**, no la base — igual que antes.
- **Sin función SQL transaccional.** `create_user_with_settings()` se replicó
  en el endpoint de register con rollback manual en orden inverso. Si falla la
  creación de settings o de las categorías, se deshace todo: no quedan usuarios
  huérfanos. Hay tests para los dos puntos de falla.
- **`analyzer_history.id`:** era `bigint` autoincremental, pasó a `$id` string.
  Se corrigió el tipo en las 4 capas del cliente, incluido el schema Zod que lo
  validaba como `z.number()` y habría rebotado en runtime.
- **Campos JSON.** `subtasks`, `items` y `data` van como String con JSON
  serializado (Appwrite no tiene `jsonb`). El serializar/deserializar vive en
  `lib/jsonField.ts` y es defensivo: un campo corrupto degrada a vacío en vez
  de tumbar el request entero.

## Hallazgo nuevo: los tests unitarios daban falsa confianza

74 tests en verde, `tsc` limpio, build limpio — y la app **no arrancaba**.
Register devolvía 500 porque esta versión de Appwrite espera las queries como
JSON, no como el string `equal("attr", [...])` de buena parte de su
documentación. Afectaba a todos los endpoints que filtran por usuario.

Los mocks hablaban un dialecto inventado. De ahí salió `scripts/e2e-appwrite.mjs`.

## Deuda documentada

- 📌 **El GET sigue trayendo el set completo.** El diff sync optimizó la
  escritura, no la lectura. Con cientos de tareas no molesta; si escala,
  paginar o mandar sólo lo cambiado desde una versión.
- 📌 **El chequeo anti-IDOR hace una lectura por id desconocido.** Con payloads
  normales (pocas tareas nuevas por vez) es despreciable. Un import masivo de
  tareas nuevas haría N lecturas.
- 📌 **`npm audit`:** los 2 moderate de `postcss` siguen ahí; se va con el
  próximo upgrade de Next.

## Verificación

- `npm test` ✅ 103 tests (round-trip de serialización, las tres ventanas del
  episodio 3, IDOR, índices únicos, timestamps, reorder, register con rollback,
  tiempo y layout de la agenda, y salud estructural del código).
- `npm run test:e2e` ✅ 51 chequeos contra la app real corriendo, **verificando
  contra la base** en cada paso, no contra la respuesta HTTP.
- `npm run schema:verify` ✅ la config real de Appwrite coincide con el schema
  declarado (8 colecciones, 54 atributos, 11 índices, permisos vacíos).

> Los números de arriba se actualizaron el **2026-09-15** al sumar la agenda
> (colección `events`, endpoint `/api/events`, 29 tests unitarios nuevos y 17
> chequeos e2e nuevos). La auditoría en sí es la del 2026-09-11.
- `npx tsc --noEmit` ✅ y `npx next build` ✅ sin warnings.
