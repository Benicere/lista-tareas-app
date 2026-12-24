# Bitácora de debugging — Pérdida de datos en sync

> **Actualizado 2026-09-11** — se agregó el episodio 4 (pérdida de atomicidad
> al migrar de Supabase a Appwrite). Los episodios 1-3 son históricos: pasaron
> cuando el backend era Supabase/Postgres, y se conservan tal cual porque las
> lecciones siguen valiendo.

Documento que rastrea las sesiones de debugging sobre pérdida de datos en el
sync, desde el reporte inicial del 2026-05-12 hasta hoy.

El objetivo es dejar registro de cómo se fue diagnosticando, qué hipótesis
resultaron parcialmente ciertas, cuáles fueron falsos positivos, y dónde
estaba realmente el bug raíz.

---

## Síntomas reportados

1. La página se "retrocedía en el tiempo": una 4ta tarea creada y la edición
   del nombre de la 2da desaparecían.
2. En el celular, hacer pull-to-refresh no traía las 3 tareas que sí se
   veían en PC.
3. Una tarea editada (`"Templates"` → `"Templates 0800 0900"`) volvía a su
   nombre anterior.
4. Tareas creadas en PC no aparecían en el celular al refrescar.
5. Una tarea creada en celular tampoco se reflejaba en PC.
6. Las tareas existentes en PC desaparecieron por completo.
7. **2026-05-13:** El usuario crea 6 tareas, hace click en otra pestaña,
   vuelve y solo queda 1. Network mostraba 3 POSTs con status 500.

---

## Hipótesis investigadas (en orden cronológico)

### Hipótesis 1 — Race condition en la carga inicial *(parcial)*

**Sospecha:** El `useEffect` que cargaba tasks/checklists desde Supabase
podía dispararse de nuevo si `userId` cambiaba, y la respuesta vieja
sobrescribía cambios locales más nuevos.

**Acción tomada:** `commit 12c703a`
- Se agregó un `loadedRef` que bloquea `syncToServer` mientras la carga
  inicial no terminó (evita mandar `[]` al servidor en la ventana entre
  el primer render y el primer fetch).
- Flag `cancelled` en el fetch para descartar respuestas tardías.
- Durante `!loaded` el hook devuelve `remoteTasks` en vez de `[]` para
  no parpadear.
- Si el GET devuelve 401, hacer `logout()` automático en lugar de mostrar
  lista vacía sin explicación.

**Veredicto:** mejora real, pero **no era la causa raíz**. El problema
seguía ocurriendo aún con estos fixes.

---

### Hipótesis 2 — Expiración de sesión por ITP de Safari/iOS *(falso positivo)*

**Sospecha:** Safari Mobile borra cookies de sitios poco visitados
(Intelligent Tracking Prevention). El usuario podía verse forzado a
re-loguearse silenciosamente.

**Acción tomada:** Ninguna — la duración de la cookie (7 días) se mantuvo
porque el usuario lo prefirió así.

**Veredicto:** Posiblemente real en otros contextos, pero no era la causa
acá. El usuario confirmó que en el celular veía su email, es decir, la
sesión estaba activa.

---

### Hipótesis 3 — Side effect en setState + ausencia de debounce *(parcial)*

**Sospecha:** El `fetch` vivía dentro del callback de `setRemoteTasks`,
lo que en React strict mode duplica los POSTs. Sin debounce, escribir
un título letra por letra disparaba N POSTs concurrentes que llegaban
desordenados al servidor.

**Acción tomada:** `commit b0de171`
- Callbacks de `setState` ahora son puros (solo actualizan estado).
- El POST se agenda *después* del `setState`, con debounce de 600ms por
  endpoint.
- Refs (`tasksRef`, `checklistsRef`) guardan el último estado para que
  el flush diferido use la versión más nueva.
- `flushTasksNow` / `flushChecklistsNow` cancelan el debounce y envían
  inmediatamente cuando hace falta (visibility change, beforeunload).
- `beforeunload` usa `navigator.sendBeacon` para no perder cambios
  pendientes al cerrar la pestaña.
- **Refresh al volver el foco a la pestaña** (`visibilitychange` /
  `focus`): primero hace flush local, después refetch del servidor —
  así se detectan cambios hechos en otro dispositivo sin recargar.

**Veredicto:** mejora real para edge cases (escritura rápida, cierre de
pestaña, multi-dispositivo). Pero **tampoco era la causa raíz** — el
servidor seguía sin guardar nada.

---

### Hipótesis 4 — Migración localStorage → servidor que pisa datos *(plausible pero no era el problema actual)*

**Sospecha:** La lógica de "migración" detectaba `serverTasks.length === 0 &&
localTasks.length > 0` y disparaba un POST sobrescribiendo el servidor con
localStorage. Si el GET respondía vacío por un error transitorio, el
celular podía pisar las tareas reales con datos viejos suyos.

**Acción tomada:** `commit 7c4eb06`
- Se eliminó toda la lógica de migración automática.
- El servidor pasa a ser la única fuente de verdad cuando hay sesión.
- Para sembrar el servidor desde un dispositivo se usa Import/Export.

**Veredicto:** la migración era peligrosa y bien que se sacó, pero **no
era la causa raíz** del problema actual. El usuario reportó que incluso
una tarea recién creada en PC no aparecía después de refrescar — algo
que no tiene nada que ver con migración.

---

### Hipótesis 5 — IDs no son UUIDs válidos *(causa raíz del primer episodio)*

**Cómo se detectó:** El usuario abrió DevTools → Network → se vio una
request `POST /api/tasks` con **status 500**. La respuesta era:

```json
{"error":"invalid input syntax for type uuid: \"task-1778598074739-eezxjdjyq\""}
```

**Causa:** [src/features/tasks/utils/taskId.ts](../src/features/tasks/utils/taskId.ts)
generaba IDs con el formato `task-{timestamp}-{random}`. La columna `id`
en la tabla `tasks` de Supabase es de tipo **uuid**, así que Postgres
rechazaba el insert con 500.

**Acción tomada:** `commit e143e01`
- `generateTaskId` ahora usa `crypto.randomUUID()` con fallback manual
  para entornos sin la API.

**Veredicto:** ✅ causa raíz del primer episodio. Pero **no fue la última
vez** que el sync rompió de forma silenciosa.

---

### Hipótesis 6 — `createdAt` con formato local rompe el bulk upsert *(causa raíz del 2026-05-13)* ✅

**Cómo se detectó:** El usuario reportó que creó 6 tareas y solo le quedó 1
al volver a la pestaña. En Network → respuesta del POST con 500:

```json
{"error":"date/time field value out of range: \"13/5/2026, 1:01:30\""}
```

**Causa:** `addTask` y `toggleTask` guardaban `createdAt` y `completedAt`
con `new Date().toLocaleString()` — un string localizado en español
(`"13/5/2026, 1:01:30"`) que Postgres no acepta para columnas `timestamptz`.

El payload se manda como **bulk upsert** al endpoint
[/api/tasks](../src/app/api/tasks/route.ts) — todas las tareas en un solo
array. **Una sola fila con `createdAt` inválido hace que Postgres
rechace el batch entero con 500.** Por eso una tarea rota se llevaba
puestas a las que estaban OK.

La que sobrevivió ese día (`"Almuerzo 1100 a 1300"`) fue la única que
alcanzó a entrar en un POST anterior antes de que el envenenamiento
empezara.

Lo que agravó el problema: el cliente **ignoraba el `r.ok` del fetch**,
así que el 500 era completamente silencioso. La UI mostraba las tareas
como si todo estuviera bien, hasta que un refresh on focus traía el
estado vacío del servidor y pisaba la memoria.

**Acción tomada:** sesión del 2026-05-13.

1. **Fix raíz** — `new Date().toLocaleString()` → `new Date().toISOString()`
   en los 3 sitios donde se generaba el timestamp
   ([useTasksOps.ts:38,62](../src/features/tasks/useTasksOps.ts#L38),
   [TaskContext.tsx:347](../src/app/context/TaskContext.tsx#L347)).
2. **Defensa en profundidad** — helper
   [`isoDate.ts`](../src/shared/lib/isoDate.ts) con `toIsoOrNow`/`toIsoOrNull`.
   Aplicado en `taskToPayload`/`checklistToPayload`: aunque entre un dato
   viejo con formato inválido, se normaliza antes de salir al server.
3. **Validación de UUIDs en payload** — `ensureUuid()` regenera el ID si
   no matchea el regex de UUID v4. Cubre el caso de la hipótesis 5 si
   alguna vez vuelve.
4. **Visibilidad de errores** — `syncTasksNow`/`syncChecklistsNow` ahora
   chequean `r.ok` y exponen `syncError` desde el hook. El componente
   [`SyncErrorBanner`](../src/app/components/SyncErrorBanner.tsx) lo muestra
   con un botón de "Reintentar". El próximo bug de este tipo va a ser
   visible en segundos, no en horas de debugging.

**Veredicto:** ✅ **CAUSA RAÍZ DEFINITIVA** del segundo episodio.

---

### Cambio estructural — Eliminación total de `localStorage` *(2026-05-13)*

Durante esta sesión también se descubrió que `localStorage` seguía siendo
fuente de bugs aunque ya no se usara como "fallback de sincronización":

- El hook `useLocalStorage` mantenía un array de tasks en memoria con un
  `useEffect` que sobreescribía la key en cada cambio. Tareas zombies del
  pre-fix de UUIDs (`task-...`) quedaron persistidas y la UI las hidrataba.
- Categorías y `darkMode` vivían en localStorage, por lo que no se
  sincronizaban entre dispositivos.

**Acción tomada:** la app pasa a ser **100% cloud-only**. Sin sesión, no
hay datos.

- Eliminados: `useLocalStorage.ts`, `useSupabaseTable.ts` (código muerto) y
  `MigrationModal.tsx` (sin uso desde el commit `7c4eb06`) — sin link porque
  ya no existen en el repo, justamente.
- Nuevos endpoints: [/api/settings](../src/app/api/settings/route.ts) (dark
  mode, accent, density) y [/api/categories](../src/app/api/categories/route.ts).
- Nuevos hooks: [useUserSettings](../src/shared/hooks/useUserSettings.ts) y
  [useCategories](../src/shared/hooks/useCategories.ts).
- [useAnalyzer](../src/features/analytics/useAnalyzer.ts): sacado el split
  entre `cloudHistorial` y `localHistorial`. Sin sesión, no hay historial.

El schema de Supabase ya tenía las tablas `user_settings` y `categories`
desde [supabase/schema.sql](../supabase/schema.sql) — solo faltaban los
endpoints y los hooks.

---

### Hipótesis 7 — GET stale pisa mutaciones locales y el cliente borra sus propias tareas del server *(causa raíz del episodio 3, 2026-07-06)* ✅

**Síntoma:** al importar 8 tareas desde un JSON, salía el alert de éxito, las
tareas aparecían en pantalla y **a los ~2 segundos desaparecían sin rastro**.
Network mostraba todos los requests en 200 — ni un solo error.

**Cómo se detectó:** tres fuentes cruzadas. (1) Consulta directa a la tabla
`tasks` con la service_role key: las 8 tareas **no estaban en la base** —
el server nunca las recibió (o las recibió y algo las borró). (2) El texto del
alert confirmaba qué versión del bundle corría el cliente. (3) El screenshot de
Network mostraba una **ráfaga de ~20 requests** a `/api/tasks`: cada alt-tab
del usuario (2 monitores + DevTools) disparaba `focus`/`visibilitychange` →
flush + GET concurrentes.

**Causa (en tres capas, se necesitaron tres fixes):**

1. **Capa 1 — GET de onFocus tras flush fallido** (`f14d753`): si el flush
   fallaba, el GET siguiente aplicaba el estado del server pisando los cambios
   locales no confirmados. Fix: guard por dominio — con `dirty=true` el GET no
   aplica. *Necesario pero no suficiente.*

2. **Capa 2 — GET emitido antes de un POST posterior** (`9479634`): el diálogo
   de elegir archivo dispara `focus` al cerrarse → sale un GET; el import
   agrega tareas; el POST del debounce las persiste; el GET (que salió ANTES
   del POST) resolvía último y pisaba el estado local con datos pre-import.
   Fix: contador de POSTs — si un POST **arrancó** después de que el GET
   saliera, la respuesta del GET se descarta. *Tampoco suficiente.*

3. **Capa 3 — GET emitido MIENTRAS un POST está en vuelo** (`616af05`, la
   definitiva): un GET que sale durante un POST en vuelo recibe del server el
   estado **pre-commit** de ese POST. Ningún POST nuevo "arrancó después", así
   que pasaba el guard de la capa 2, pisaba `tasksRef`… y acá lo destructivo:
   el siguiente flush comparaba `lastSyncedTaskIdsRef` (que el POST exitoso
   había actualizado con las 8 tareas nuevas) contra el estado local ya pisado
   (sin las 8) → interpretaba que el usuario las había borrado → **les mandaba
   DELETE al server**. El cliente creaba las tareas y las asesinaba él mismo,
   con todos los requests en 200. Fix: contador de POSTs **en vuelo**
   (`tasksPostsInFlightRef`) — con un POST volando, ninguna respuesta de GET
   se aplica. Además, throttle de 2s + candado en el handler de
   focus/visibilitychange (los dos eventos disparan juntos y multiplicaban
   las ventanas de carrera).

**Veredicto:** ✅ causa raíz del episodio 3, verificado punta a punta:
UI estable + alert correcto + consulta directa a la base con las 8 filas en
`list_type='3'` y `task_order` 0..7.

---

## Mapa final de cambios

| Commit / sesión   | Qué cambia                                                       | ¿Causa raíz?       |
| ----------------- | ---------------------------------------------------------------- | ------------------ |
| `12c703a`         | Race conditions en carga inicial, detección de 401              | No, pero útil      |
| `b0de171`         | Debounce, callbacks puros, refresh on focus, sendBeacon          | No, pero útil      |
| `7c4eb06`         | Eliminar migración localStorage → servidor                       | No, pero peligroso |
| `e143e01`         | Generar UUIDs v4 para los IDs                                    | ✅ episodio 1      |
| 2026-05-13        | ISO timestamps + saneamiento de payload + visibilidad de errores | ✅ episodio 2      |
| 2026-05-13        | Eliminación total de `localStorage` (cloud-only)                 | Prevención        |
| `f14d753`         | Guard dirty en GET + syncs serializados + deletes reintentados   | Capa 1 episodio 3  |
| `9479634`         | GET descartado si un POST arrancó después                        | Capa 2 episodio 3  |
| `616af05`         | GET descartado con POST en vuelo + throttle de focus             | ✅ episodio 3      |

---

## Lecciones

1. **Chequear `r.ok` en todo fetch.** El código del cliente ignoraba
   silenciosamente errores 500 del servidor durante meses. Esta lección
   ya estaba escrita acá después del primer episodio — pero el bug
   volvió en otra forma porque la lección no se había implementado.
   Ahora sí: `SyncErrorBanner` muestra cualquier 500 con un botón de
   reintento. **Convertir lecciones en código, no en notas.**

2. **DevTools → Network es la fuente de verdad.** Toda la investigación
   teórica (race conditions, debounce, migración) era válida pero no
   explicaba el síntoma actual. El status 500 en Network lo dijo en
   segundos, tanto en el episodio 1 como en el 2.

3. **Bulk upserts son frágiles: una fila rota envenena todas.** Cuando
   un endpoint manda N filas en un solo `upsert`, cualquier validación
   estricta del DB (UUID, timestamptz, check constraints) puede tirar
   abajo el batch entero. Saneamiento en el cliente es obligatorio,
   no opcional. Alternativa más robusta: enviar diff (solo los IDs que
   cambiaron) en vez de bulk. No se hizo por simplicidad.

4. **Cualquier API del browser que produce strings localizados es un
   campo minado para serializar a JSON/SQL.** `toLocaleString`,
   `toLocaleDateString`, `toLocaleTimeString` — todos producen output
   distinto según el idioma del SO. Para persistencia, usar siempre
   `toISOString()` o un formato canónico explícito (`dd/MM/yyyy` para
   `dueDate`, por ejemplo, que es un `text` en el schema).

5. **Datos en localStorage sobreviven a fixes del código.** Un cambio
   en el generador de IDs no limpia los IDs viejos persistidos. Cada
   migración de formato necesita un saneamiento en la hidratación. Lo
   resolvimos eliminando localStorage por completo, lo que es más
   simple que mantener N migraciones acumuladas.

6. **"Todo 200" no significa "todo bien".** En el episodio 3 no había un
   solo error de red: el sistema funcionaba "correctamente" en cada
   request individual, pero el ORDEN de las respuestas producía pérdida
   de datos y hasta deletes espurios. Cuando todo da 200 y hay pérdida
   visual, es race condition: mirar el orden y el Payload, no el status.

7. **Un fix de carrera necesita cubrir las tres ventanas.** GET-antes,
   GET-durante y GET-después de un POST son casos distintos. Cubrimos
   "antes" (dirty flag) y "después" (contador de arranques) y el bug
   siguió vivo en "durante" (POST en vuelo). Enumerar las ventanas
   temporales explícitamente antes de dar por cerrado un fix de carrera.

8. **Verificar contra la base, no contra la pantalla.** La UI puede
   mentir en los dos sentidos (mostrar lo que no persistió, ocultar lo
   que sí). La consulta directa a la tabla con la service_role key fue
   lo que separó "el POST nunca llegó" de "llegó y algo lo borró".

---

## Episodio 4 — La atomicidad que desapareció (2026-09-11)

**Este episodio es distinto a los tres anteriores: no hubo pérdida de datos.**
El problema se identificó por diseño, ANTES de que ocurriera, al migrar de
Supabase a Appwrite. Queda documentado porque es la misma clase de bug que los
episodios 1-3, y porque la solución cambió la forma del sync.

### El problema

Con Supabase, `POST /api/tasks` hacía:

```js
db.from("tasks").upsert(rows, { onConflict: "id" })
```

Eso no era una llamada a una API: era **una transacción de Postgres**. Hasta
2000 filas entraban o no entraba ninguna, y ningún GET concurrente veía estado
intermedio.

Appwrite no tiene bulk upsert ni transacciones. El mismo POST se convierte en N
`createDocument`/`updateDocument` sueltos. Y eso atraviesa la frontera
`/api/*` aunque el contrato HTTP no cambie, porque `useTaskSync` no depende
sólo de que el POST responda `{ok:true}` — **depende de CUÁNDO commitea**.

El guard `tasksPostsInFlightRef` (episodio 3) existe para tapar la ventana
"GET emitido mientras el POST vuela". Con Postgres esa ventana terminaba en un
instante puntual: el commit. Con N escrituras sueltas es un **rango de
segundos** donde la base está genuinamente a medias, y un GET que caiga ahí
trae datos **reales pero incompletos** — peor que datos viejos, porque el
cliente los aplica como verdad y el siguiente flush BORRA del server lo que
"faltaba".

### Por qué los 4 guards del cliente no alcanzaban

Los guards de `loadFromServer` (generación, dirty, contador de POSTs, POSTs en
vuelo) viven en **la pestaña que escribe**. En una segunda pestaña esos
contadores están en cero: lee la base partida al medio sin enterarse.

No es hipotético — Augusto usa dos monitores comparando pestañas en vivo.

### La solución: versionado server-side + diff sync

**1. Marcador de escritura** (`src/lib/syncVersion.ts`). Dos atributos en
`user_settings`:

- `sync_writing`: `true` mientras una escritura multi-documento está en curso.
- `sync_version`: se incrementa al terminar cada escritura.

El GET lee el marcador ANTES y DESPUÉS de leer los datos. Si al empezar había
una escritura en curso, o si la versión cambió en el medio, la respuesta sale
con `partial: true` y el cliente la **descarta** en vez de aplicarla (quinto
guard de `loadFromServer`).

Es **detección, no prevención**: no evita que la base esté a medias, evita que
alguien CREA una lectura a medias.

**2. Diff sync.** El POST compara el estado entrante contra el de la base y
escribe **sólo lo que cambió**. Un toggle de completado pasó de reescribir 200
documentos a escribir 1. Así la ventana casi nunca se abre. La respuesta ahora
incluye `{written, deleted, unchanged}` — visible en Network, útil para
diagnosticar.

Esto cierra el pendiente que figuraba al pie de este documento desde el
2026-07-06 ("enviar solo los IDs que cambiaron").

**3. `endWrite` va en `finally`.** Si la escritura explota a mitad, el marcador
se libera igual. Dejarlo trabado en `true` haría que TODOS los GETs futuros se
descarten y la app se congele mostrando estado viejo — peor que la ventana que
tapa. Hay un test explícito de esto.

### El bug que ningún test unitario podía ver

Durante la migración, los 74 tests unitarios pasaban en verde y el build salía
limpio. Al correr la app de verdad (`npm run dev` + registro real), **register
devolvía 500**.

Causa: esta versión de Appwrite espera las queries como JSON
(`{"method":"equal","attribute":"user_id","values":["..."]}`), no como el string
`equal("user_id", ["..."])` que aparece en buena parte de la documentación.
Afectaba a TODOS los endpoints que filtran por usuario.

Los mocks hablaban mi dialecto imaginario, no el de Appwrite. Por eso existe
ahora `scripts/e2e-appwrite.mjs`: 32 chequeos contra la app real, verificando
cada paso contra la base.

**Lección:** un mock que no habla el protocolo real del servicio da falsa
confianza. "Que esté vivo no significa que funcione" (principio 10 de
alpha_bot) aplica también a los tests: que pasen en verde no significa que
prueben algo.

### Lecciones nuevas

9.  **La atomicidad es parte del contrato, aunque no esté en el contrato HTTP.**
    Cambiar de backend puede romper suposiciones del cliente sin cambiar una
    sola firma de función. Al migrar, preguntá no sólo "¿qué devuelve?" sino
    "¿cuándo se hace visible?".
10. **Los guards del cliente no protegen contra otros clientes.** Cualquier
    invariante que dependa de contadores locales se evapora con dos pestañas.
    Lo que tiene que ser global, va en el server.
11. **Un test que no puede fallar no protege.** Los chequeos de salud de
    `health.test.ts` se verificaron inyectando violaciones a propósito y
    confirmando que las detectan.

---

## Episodio 5 — Cada día del Analizador pisaba al anterior (2026-10-03)

### El síntoma

Augusto tocó "+ al Analizador" el 1/10 y el 2/10. Al día siguiente el 1/10
no estaba. Todos los requests habían dado 200.

### La causa

El $id de cada entrada se armaba así:

```ts
`${userId}_${fecha}`.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 36)
```

El user_id es un UUID de 36 caracteres, el máximo que acepta Appwrite. El
corte dejaba SOLO el user_id: la fecha nunca entraba. Todas las fechas de un
usuario daban el mismo $id, y cada carga hacía update del único documento.
La base lo confirmó: un solo documento, creado el 1/10 a las 23:45 y
actualizado el 2/10 a las 23:51 con la fecha nueva.

El mismo patrón, sin el corte, rompía otro endpoint en silencio: el $id de
`user_lists` era user_id + "_" + número, 38 caracteres. Appwrite lo rechazaba
con 400, y renombrar una lista no funcionó nunca desde la migración.

### Por qué nadie lo vio

El único test copiaba el $id roto y probaba UNA fecha. Con una sola fecha un
$id constante es indistinguible de uno correcto. El e2e no tocaba ni el
Analizador ni los nombres de listas.

### El arreglo

- **`lib/derivedDocId.ts`**: hash de las partes, 32 caracteres. Entra siempre.
- **`appwrite.upsertByKey`**: busca por la clave natural (los campos del índice
  único) y actualiza ese documento, tenga el $id que tenga. El documento viejo
  con $id roto se sigue encontrando, sin migración.
- **Un test de salud** prohíbe armar un $id concatenando el user_id en un
  endpoint. Verificado: saltó sobre un comentario que citaba el formato viejo.
- **e2e**: dos fechas dan dos entradas, re-enviar reemplaza sin tocar al otro
  día, y renombrar una lista queda en la base.
- **"+ al Analizador" descarga una copia** (switch, prendido por defecto). La
  descarga sale ANTES del envío, así queda aunque falle la red.

### La recuperación

Las 9 tareas del 1/10 seguían en la lista "mañana": el swap las movió 14
segundos después del envío y no se tocaron más. Se reconstruyó la entrada con
la misma función que arma el JSON en la app (`buildDayStats`), con "hoy" = 1/10
para las vencidas, y se escribió con su propio $id. La fecha de subida es la
del envío original.

### Lección nueva

12. **Un test con un solo caso no distingue un valor constante de uno
    correcto.** Si la identidad de algo depende de un campo, el test tiene que
    variar ese campo. Es la misma familia que "verificar contra la fila
    correcta": acá había que verificar contra DOS filas.

---

## Estado actual (2026-09-15)

- ✅ Tareas, checklists y eventos de agenda se persisten con IDs UUID y
  timestamps ISO.
- ✅ `taskToPayload`/`checklistToPayload` sanean cualquier dato roto
  antes de salir al servidor.
- ✅ Sync con debounce 600ms, refresh al volver el foco, flush on unload.
- ✅ Carga inicial protegida contra race conditions y respuestas tardías.
- ✅ 401 dispara logout automático.
- ✅ Errores de POST/DELETE son visibles via `SyncErrorBanner` con botón
  de reintento.
- ✅ App 100% cloud — sin localStorage para ningún dato del dominio
  (tasks, checklists, categorías, settings, analyzer).
- ✅ GETs de refresh no aplican su respuesta si: hay cambios locales sin
  confirmar (dirty), un POST arrancó después del GET, hay un POST en
  vuelo, **o el server marcó la lectura como `partial`** (quinto guard,
  2026-09-11). POSTs serializados en cadena. DELETEs fallidos se reintentan.
- ✅ Handler de focus/visibilitychange con throttle de 2s + candado
  (los dos eventos disparan juntos).
- ✅ Cambio de usuario invalida GETs en vuelo (generation counter).
- ✅ **Diff sync** (2026-09-11): el POST escribe sólo los documentos que
  cambiaron. Cierra el pendiente que estaba acá desde el 2026-07-06.
- ✅ **Backend: Appwrite** desde 2026-09-11 (antes Supabase/Postgres).
  Sin transacciones, compensado con el marcador de escritura.
- ✅ Suite de tests: `npm test` (103 unitarios, incluidos los de carrera del
  episodio 3, los de salud estructural y los de tiempo/layout de la agenda) y
  `npm run test:e2e` (51 chequeos contra la app real, requiere `npm run dev`
  levantado).
- ✅ **Tercer dominio sincronizado** (2026-09-15): `events`. Al sumarlo, la
  maquinaria de sync (refs, los cinco guards, encadenado de POSTs, dirty,
  beacon) se extrajo a un helper genérico en `useTaskSync` en vez de
  triplicarse. Razón: copiar cinco guards a mano tres veces es la forma más
  probable de que a uno se le escape alguno, y cada guard tapa una ventana
  que YA causó pérdida de datos. El helper es la aplicación de "un dato en un
  solo lugar" a una regla de concurrencia.
- ℹ️ El guard `partial` descarta el GET **entero** si cualquiera de los tres
  dominios vino sucio, aunque los otros dos estuvieran limpios: el marcador es
  por usuario, no por colección, así que "sucio" sólo dice que había una
  escritura en curso, no cuál. Descartar de más cuesta un refresh; aplicar de
  menos cuesta datos.
- ⚠️ **Deuda conocida:** el GET sigue trayendo el set completo de tareas.
  El diff sync optimizó la escritura, no la lectura. Con pocos cientos de
  tareas no molesta; si algún día pesa, paginar o mandar sólo lo cambiado
  desde una versión.
