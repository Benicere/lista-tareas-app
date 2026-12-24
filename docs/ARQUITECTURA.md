# Arquitectura — Lista de Tareas 3.0

> **Actualizado 2026-09-11** — backend migrado de Supabase/Postgres a Appwrite.
> La frontera `/api/*` no cambió: el cliente sigue sin saber qué hay del otro
> lado. Ver `DEBUGGING_SYNC.md` episodio 4 para qué sí cambió y por qué.

Mapa conceptual de quién depende de quién. Se lee de arriba (UI) hacia abajo (datos).
Las flechas `→` significan "usa / depende de".

---

## Vista general por capas

```
┌─────────────────────────────────────────────────────────────────────┐
│  BROWSER (React)                                                     │
│                                                                      │
│   page.tsx ──────────────────────────────────────────────────────┐  │
│      │                                                            │  │
│      ▼                                                            ▼  │
│   AuthProvider (features/auth/AuthProvider.tsx)        Navbar.tsx   │
│      │                                                    │         │
│      ▼                                                    │         │
│   TaskProvider (app/context/TaskContext.tsx) ◄────────────┘         │
│      │                                                              │
│      │  cablea estos hooks:                                         │
│      ├──→ useTaskSync        (shared/hooks/useTaskSync.ts)          │
│      ├──→ useUserSettings    (shared/hooks/useUserSettings.ts)      │
│      ├──→ useCategories      (shared/hooks/useCategories.ts)        │
│      ├──→ useTasksOps        (features/tasks/useTasksOps.ts)        │
│      ├──→ useChecklists      (features/checklists/useChecklists.ts) │
│      ├──→ useEventsOps       (features/events/useEventsOps.ts)      │
│      ├──→ useEventKinds      (features/events/useEventKinds.ts)     │
│      └──→ useHistory         (features/history/useHistory.ts)       │
│              undo/redo con snapshots POST-mutación (ref-based)      │
│                                                                      │
│   Componentes UI → useTaskContext() → TaskProvider                  │
│   ┌──────────────┬──────────────┬──────────────┬─────────────────┐  │
│   │  TaskList    │  TaskStats   │  Navbar      │  ChecklistList  │  │
│   │  Task        │  TaskForm    │  Analizador  │  HerramientasS. │  │
│   │ AgendaSection │  EventModal  │  KindEditor  │  MiniCalendar   │  │
│   └──────────────┴──────────────┴──────────────┴─────────────────┘  │
│                                                                      │
│   TaskList.tsx ──→ useListNames (shared/hooks/useListNames.ts)      │
│   Analizador   ──→ useAnalyzer  (features/analytics/useAnalyzer.ts) │
└─────────────────────────────────────────────────────────────────────┘
          │  fetch("/api/*")
          ▼
┌─────────────────────────────────────────────────────────────────────┐
│  SERVER (Next.js API Routes — /app/api/*)                            │
│                                                                      │
│   middleware.ts ──→ verifica JWT en cookie antes de cada request    │
│                                                                      │
│   Cada route hace:                                                   │
│   route.ts ──→ getSession()  (api/_helpers/session.ts)              │
│            └──→ appwrite.*   (lib/appwriteServer.ts)                │
│                                                                      │
│   Endpoints:                                                         │
│   ┌─────────────────┬──────────────────────────────────────────┐    │
│   │ /api/auth/*     │ login, register, logout, me              │    │
│   │ /api/tasks      │ GET (carga), POST (diff sync), DELETE    │    │
│   │ /api/checklists │ ídem para checklists                     │    │
│   │ /api/events     │ ídem para eventos de la agenda           │    │
│   │ /api/categories │ GET, POST, PATCH (rename), DELETE        │    │
│   │ /api/settings   │ GET, PATCH (dark_mode, accent, density)  │    │
│   │ /api/list-names │ GET, PATCH (nombres de listas 1-7)       │    │
│   │ /api/analyzer   │ GET, POST (upsert), DELETE               │    │
│   └─────────────────┴──────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘
          │  APPWRITE_API_KEY (nunca expuesta al cliente)
          ▼
┌─────────────────────────────────────────────────────────────────────┐
│  APPWRITE (colecciones con permisos vacíos + documentSecurity off)   │
│  Migrado desde Supabase/Postgres el 2026-09-11.                      │
│                                                                      │
│   users ──────────────────────────────────────────────────────────┐ │
│      │                                                             │ │
│      ├──→ user_settings   (1:1, dark_mode, accent, density)       │ │
│      │                                                             │ │
│      ├──→ user_lists      (1:N, nombres custom de listas 1-7)     │ │
│      │       PK: (user_id, list_index)                            │ │
│      │                                                             │ │
│      ├──→ categories      (1:N, nombre de categorías del usuario) │ │
│      │       UNIQUE(user_id, name)                                │ │
│      │                                                             │ │
│      ├──→ tasks           (1:N, todas las tareas del usuario)     │ │
│      │       list_type: "hoy"|"mañana"|"1".."7"                  │ │
│      │       subtasks: jsonb  (subtareas embebidas)               │ │
│      │       category: text → referencia a categories.name ⚠️     │ │
│      │                        (debería ser FK, ver deuda técnica) │ │
│      │                                                             │ │
│      ├──→ checklists      (1:N, checklists del usuario)           │ │
│      │       items: jsonb  (ítems y subtareas embebidos)          │ │
│      │                                                             │ │
│      ├──→ events          (1:N, eventos de la agenda semanal)     │ │
│      │       date: text yyyy-MM-dd (LOCAL, no datetime)           │ │
│      │       start_minutes + duration: int, minutos desde 00:00   │ │
│      │       kind: fijo|rutina|puntual|social|personal            │ │
│      │                                                             │ │
│      └──→ analyzer_history (1:N, historial del analizador)        │ │
│               UNIQUE(user_id, fecha_archivo)                      │ │
│                                                                    │ │
│   Función SQL:                                                     │ │
│   create_user_with_settings(email, hash)                           │ │
│      → inserta users + user_settings + 5 categorías default       │ │
└────────────────────────────────────────────────────────────────────┘

         ℹ️  tasks.category es TEXT, no FK. El rename/borrado de categorías
             PROPAGA a las tasks (PATCH/DELETE /api/categories), así que no
             hay inconsistencia observable. Migrar a category_id uuid sigue
             siendo el fix estructural ideal pero ya no urgente (ver AUDITORIA.md).
```

---

## Flujo de sync de tareas (el más complejo)

```
Usuario edita una tarea
        │
        ▼
setTasks() en TaskContext
        │
        ▼
useTaskSync.setTasks()
   ├── actualiza tasksRef.current
   ├── marca tasksDirtyRef = true
   └── scheduleTasksSync()  ←── debounce 600ms
                │
         600ms después
                │
                ▼
        syncTasksNow()   ←── se ENCADENA al sync anterior (nunca dos POSTs
           │                 del mismo dominio en paralelo)
           ├── tasksPostCounterRef++  y  tasksPostsInFlightRef++
           ├── buildTasksPayload()
           │     ├── reasigna order 0..N por listType (ignora t.order viejo)
           │     └── taskToPayload() → sanitiza timestamps con toIsoOrNow/toIsoOrNull
           │
           ├── POST /api/tasks  → diff sync (escribe SÓLO lo que cambió;
           │                       responde {written, deleted, unchanged})
           │
           ├── Si error → setSyncError + tasksDirtyRef = true
           └── Si ok    → DELETE de IDs que ya no existen
                          (DELETE fallido queda en lastSynced → se reintenta)
                          lastSyncedTaskIdsRef = nuevos IDs

loadFromServer() (GET) — guards al aplicar la respuesta, POR DOMINIO.
Se DESCARTA la respuesta si:
   ├── cambió el usuario mientras el GET volaba      (loadGenRef)
   ├── hay cambios locales sin confirmar             (tasksDirtyRef)
   ├── un POST arrancó después de salir el GET       (tasksPostCounterRef)
   └── hay un POST en vuelo en este momento          (tasksPostsInFlightRef)
Sin estos guards, un GET stale pisaba mutaciones locales y el siguiente
flush hasta borraba filas del server (DEBUGGING_SYNC.md, episodio 3).

Eventos que fuerzan flush inmediato (sin esperar debounce):
   visibilitychange / focus  → flushTasksNow() + await loadFromServer()
                               con throttle de 2s + candado busy
                               (ambos eventos disparan juntos)
   beforeunload / pagehide   → navigator.sendBeacon() si dirty
```

---

## Dependencias entre hooks (dentro del browser)

```
TaskContext
    │
    ├── useTaskSync ──→ fetch /api/tasks
    │       └── depende de: toIsoOrNow, toIsoOrNull (shared/lib/isoDate.ts)
    │
    ├── useUserSettings ──→ fetch /api/settings
    │
    ├── useListNames ──→ fetch /api/list-names   (nuevo)
    │
    ├── useCategories ──→ fetch /api/categories
    │
    ├── useTasksOps ──→ solo modifica el array de tasks en memoria
    │       └── depende de: generateTaskId, formatTaskDate
    │
    └── useChecklists ──→ solo modifica el array de checklists en memoria

useAnalyzer (independiente de TaskContext)
    └──→ fetch /api/analyzer
         └── parseStatsFile → DayStatsSchema (Zod)
```

---

## Seguridad

```
Browser
  └── nunca tiene la APPWRITE_API_KEY
  └── nunca importa appwriteServer (verificado por health.test.ts)
  └── toda operación de DB va por /api/*

Middleware (middleware.ts)
  └── valida JWT en cookie antes de cada request
  └── TODO /api/* protegido por default, salvo la allowlist
      PUBLIC_API_PREFIXES = ["/api/auth/"] — imposible que la lista se
      quede corta al agregar endpoints (fix de AUDITORIA.md §S3)
  └── API sin sesión → 401 JSON; páginas sin sesión → redirect /login
  └── de todos modos la autorización REAL la hace cada route con
      getSession() — el middleware es defensa redundante, no la única barrera

API Routes  ←── ACÁ vive la autorización real
  └── getSession() → verifica JWT → extrae userId
  └── filtra SIEMPRE por user_id en select/delete
  └── upsert: valida ownership de los id ANTES de escribir (anti-IDOR,
      ver AUDITORIA.md §S1) porque el PK es solo `id`, no (id, user_id)
  └── appwrite.* → la API key bypasea permisos de colección
  └── colecciones con permisos vacíos + documentSecurity off
      (equivalente al deny-all de las RLS de Supabase; defensa en
      profundidad, el aislamiento real lo hace el filtro por user_id)

Rate limit (auth routes)
  └── Upstash Redis sliding window
  └── login:    5 intentos fallidos / 15 min por (email + IP)
  └── register: 5 cuentas / hora por IP (corta enumeración de emails)
  └── si Redis no está configurado → desactivado con warning (no bloquea)
```

---

## Archivos clave para arrancar rápido

| Querés entender...         | Arrancá por...                              |
|----------------------------|---------------------------------------------|
| Cómo se sincronizan tasks  | `shared/hooks/useTaskSync.ts`               |
| Cómo se orquesta todo      | `app/context/TaskContext.tsx`               |
| Cómo se autentica          | `features/auth/useAuth.ts` + `api/auth/*`  |
| El schema de la DB         | `scripts/appwrite-schema.mjs` (fuente de verdad) + `docs/arquitectura-db.html` (diagrama) |
| Verificar la DB real       | `npm run schema:verify`                     |
| La agenda (tiempo y layout)| `src/features/events/utils/`                |
| La repetición de eventos   | `features/events/utils/eventRecurrence.ts`  |
| La capa de acceso a datos  | `src/lib/appwriteServer.ts`                 |
| El versionado de escritura | `src/lib/syncVersion.ts`                    |
| El CRUD de tareas          | `features/tasks/useTasksOps.ts`             |
| Undo/redo                  | `features/history/useHistory.ts`            |
| Historial de bugs graves   | `docs/DEBUGGING_SYNC.md`                    |
| Hallazgos de las auditorías | `docs/AUDITORIA.md`                        |
| Fórmulas del Analizador    | `docs/ANALISIS_MATEMATICO_CALCULOS.md`      |
| Los tests                  | `npm test` · `npm run test:e2e` (con dev levantado) |

---

## La agenda

Agregada el 2026-09-15. **Una sola** sección de la nav desde el 2026-09-21,
cuando "Sumar Evento" se fue: cargar un evento se hace tocando la franja donde
va, adentro del calendario. Un formulario aparte obligaba a salir de la grilla,
escribir la fecha y la hora a mano, y volver a buscar la semana para confirmar
que había quedado bien — la mitad del formulario la resuelve el gesto.

### Por qué el tiempo se guarda en minutos y no como timestamp

Un evento vive dentro de un día y se dibuja sobre una columna de 24 horas. Lo
que la UI necesita para posicionarlo es *"cuántos minutos pasaron desde la
medianoche"*, así que eso es lo que se guarda:

- `date` — `yyyy-MM-dd`, **texto**, hora LOCAL.
- `start_minutes` — entero 0..1439.
- `duration` — entero, minutos.

Guardar un `datetime` obligaría a convertir zona horaria en cada render solo
para volver al mismo número, y reintroduciría el bug de la fecha corrida: en
ART (UTC-3), `new Date("2031-08-26")` cae el 25. Es el mismo criterio por el
que `tasks.due_date` es texto y por el que las estadísticas usan fecha local
(punto 10 de CLAUDE.md).

**Consecuencia buscada:** un evento de **13:17 a 16:49** se guarda como
`start_minutes: 797, duration: 212` y se dibuja exacto. La grilla NO tiene
celdas de hora — las líneas horarias son fondo, y cada bloque se posiciona con
`top = start/1440` y `height = duration/1440` en porcentaje. El horario
arbitrario no es un caso borde, es el caso normal.

**Un evento no cruza la medianoche.** `clampToDay` recorta lo que se pasaría
de las 23:59 (23:50 + 2h → 23:50–24:00). El clamp está en el cliente *y* en el
server: el server no confía en el cliente, porque un `start` fuera de rango
rompería el dibujo de la columna para siempre.

### Repetición: una regla, no N copias

Agregada el 2026-09-15. El caso que la motiva es una cursada: la misma clase,
el mismo día y horario, durante meses. Cargarla veinte veces a mano no es una
agenda, es una planilla.

**La decisión:** un evento que se repite es **un solo documento con una regla**,
y la agenda la expande al dibujar (`utils/eventRecurrence.ts`).

| Campo | Qué guarda |
|---|---|
| `repeat` | `none` \| `weekly` |
| `repeat_every` | cada cuántas semanas: 1 = todas, 2 = de por medio, 3 = cada tres |
| `repeat_until` | `yyyy-MM-dd`, o `""` = sin fecha de corte |
| `active` | on/off de la repetición, sin borrar nada |

**"Cada N semanas" en vez de un modo nuevo.** Semana de por medio y "cada 3"
son el mismo cálculo con otro número, así que el caso común (N=1) recorre
exactamente el mismo código con el default puesto. Un **mensual de verdad NO
entra acá**: "el tercer martes del mes" y "cada 4 semanas" no son lo mismo (12
vs 13 apariciones al año, y las fechas se corren). Si algún día hace falta, va
como un `repeat` nuevo, no estirando este.

**La fase se cuenta desde `date`, nunca desde el borde del rango visible.** Con
semana de por medio, la ventana que se está dibujando puede caer en una semana
"sin": la alineación redondea hacia arriba a un múltiplo del ciclo *contado
desde el ancla*. Calcularla desde el inicio del rango haría que la clase
apareciera en la semana equivocada según por dónde estuvieras navegando — un
bug que la grilla mostraría como "a veces está, a veces no".

`repeatEveryOf()` es el único lugar donde se decide ese número: un `0` haría un
bucle de expansión que nunca avanza, así que se sanea al leer, al escribir y en
el server.

La alternativa —materializar una copia por semana— se descartó a propósito:

- Sería **el mismo dato en N lugares**. Cambiar el aula = 16 escrituras.
- Rompería el **diff sync**: cada edición reescribiría el bloque entero.
- Un evento "para siempre" no tiene un N finito que materializar.
- Apagarlo tendría que borrar de a uno, y prenderlo de nuevo sería recrear.

El costo de expandir al vuelo es despreciable porque **solo se expande la
ventana visible** (7 días en desktop, 3 en mobile): el trabajo no depende de
cuántas semanas repita el evento, sino de cuántas están en pantalla.

**`EventOccurrence` es una aparición concreta** (evento + la fecha de esa
columna) y **no se persiste**. Lleva el `id` del evento de origen, así que
editar o borrar cualquier aparición afecta a la regla entera — que es
exactamente lo que se quiere cuando se mueve el horario de una cursada. En la
grilla, la `key` de React es `id@fecha`: el mismo evento cae en varias columnas
y solo el id se repetiría.

**El on/off no borra.** `active: false` saca el evento de la agenda pero
conserva horario, notas y corte: es para cuando termina el cuatrimestre y la
cursada del que viene arranca igual. Se apaga desde el detalle de la agenda o
desde el modal "Mis eventos", que es el único lugar donde un evento apagado
sigue siendo visible — esconderlo ahí también sería un callejón sin salida.

**`active` solo aplica a los que repiten.** Un evento puntual apagado sería
invisible en la grilla y sin forma de encontrarlo; `isEventVisible` lo ignora
para esos.

**Degradación:** un evento sin los campos (cargado antes de esta feature, o
venido de un backup viejo) se lee como `none`/`active: true`/`repeat_every: 1`. El default al
revés haría desaparecer de la agenda todo lo ya cargado. Un `repeat_until`
anterior al inicio se descarta en vez de ocultar el evento — preferimos repetir
de más antes que un evento invisible sin explicación. Ambos criterios están en
el cliente *y* en el server.

### Crear y mover con el gesto (2026-09-21)

Cargar un evento empieza mirando el calendario: *"quiero algo el martes a las
cuatro"*. La sección "Sumar Evento" rompía ese flujo — había que salir de la
grilla, escribir a mano la fecha y la hora que ya se estaban viendo, guardar, y
volver a buscar la semana para confirmar. **La agenda pasó a ser la única
puerta:**

| Gesto | Qué hace |
|---|---|
| Click en una franja vacía | Abre el modal con esa fecha y hora, duración 1h |
| Arrastrar sobre vacío | Lo mismo, pero la duración la marca el arrastre |
| Arrastrar un evento | Lo mueve de día y de hora |
| Click en un evento | Abre su detalle |

**El snap es de 15 minutos** (`utils/agendaDrag.ts`). Es el paso con el que la
gente piensa una agenda ("y cuarto", "y media") y evita que un píxel de más deje
un evento de 13:07 a 14:23. Un evento que **ya existe** con minutos finos (13:17,
cargado a mano) *no* se redondea solo: el snap aplica cuando el usuario arrastra,
que es cuando está diciendo "ponelo acá".

Toda la aritmética vive en un módulo puro y con tests — entra la posición del
puntero ya convertida a fracción de la columna, sale el minuto. Los bordes que
cubre:

- **Arrastrar hacia arriba vale igual que hacia abajo.** Se ordenan los extremos
  en vez de exigir que el segundo sea mayor: exigirlo sería una regla que la mano
  no conoce.
- **Nunca sale un evento de 0 minutos.** Un arrastre de dos píxeles da el paso
  mínimo; un bloque de duración 0 no se puede ni ver ni volver a tocar.
- **Mover respeta dónde se agarró el evento.** Uno de 2hs agarrado por el medio y
  soltado a las 14:30 arranca a las 14:00, no a las 14:30. Sin eso el bloque
  salta una hora al empezar a arrastrar.
- **Mover no recorta.** Si el evento no entra hasta el final del día se apoya
  contra las 24:00: el gesto decía "movelo", no "acortalo".
- **Crear no cambia de columna a mitad del gesto.** El evento nace en el día
  donde se apoyó el dedo; si no, estirar hacia abajo cerca del borde cambiaría la
  fecha sin que nadie lo pidiera.

Un **umbral de 4px** separa el click del arrastre: sin él, un click con la mano
temblorosa crea un evento de 15 minutos en vez de abrir el modal.

Los listeners de `pointermove`/`pointerup` van en **`window`, no en el
elemento**: al arrastrar hasta el borde el dedo se sale de la grilla y ahí el
elemento deja de recibirlos — el arrastre quedaría pegado esperando un "solté"
que nunca llega.

**En mobile el drag está apagado.** Ahí el dedo sobre la grilla ya significa
"cambiar de días" (swipe), y un gesto no puede querer decir dos cosas. En el
teléfono se crea tocando, que abre el modal con una hora puesta.

### El detalle sale al lado del evento, no centrado (2026-09-21)

Tocar un evento abre un globito **pegado al bloque**, como en cualquier
calendario de escritorio. La primera versión lo centraba en la pantalla con un
velo oscuro detrás, y estaba mal: centrarlo obliga a buscar con la vista a
dónde saltó el contenido y rompe la conexión entre el bloque que se tocó y lo
que se abrió. Al lado, el evento sigue a la vista y el globito dice "esto es de
ese".

Por lo mismo, **la capa que cierra al tocar afuera es transparente**, no un
velo: oscurecer el calendario sería centrarlo de nuevo con otro disfraz.

La ubicación es una función pura (`utils/popoverPosition.ts`) — entra el
rectángulo del bloque y el tamaño de la ventana, sale la posición. Las reglas:

- **Por defecto a la derecha**, porque se lee de izquierda a derecha y el
  detalle "sigue" al bloque.
- **El evento del sábado abre hacia la izquierda**: en la última columna no hay
  lugar a la derecha y el globito se saldría de la pantalla.
- **Si no entra de ningún lado** (ventana angosta), se apoya contra el borde con
  su margen: preferimos que tape un poco el evento antes que salirse.
- **Verticalmente se alinea con el tope del evento** y sube lo justo para entrar.
  Alinear con el tope es lo que lo hace leer como "el detalle de ESE bloque";
  centrarlo contra el evento lo despega cuando el evento es largo.

El bloque se encuentra por un `data-occ="{id}@{fecha}"` — la misma clave que
identifica la aparición, porque un evento semanal cae en varias columnas y solo
el id se repetiría. Así no hay que arrastrar un ref por el hook del drag.

La medición va en `useLayoutEffect` (antes del pintado, si no se ve un frame
arriba a la izquierda y después el salto) y **mide también el globito**, porque
su alto depende del contenido — un evento con notas y repetición es bastante más
alto que uno pelado, y de ese alto depende si hay que subirlo. Mientras no se
midió se dibuja con `visibility: hidden`: tiene que estar en el DOM para poder
medirse, pero no puede verse fuera de lugar.

Un resize o un scroll de la grilla mueven el bloque, así que el globito se
recalcula en vez de quedar flotando lejos de su evento.

### Los tipos de evento los edita el usuario (2026-09-21)

Antes eran cinco constantes en el código **y** un `enum` en la base: agregar
"Yoga" era una migración de schema, y renombrar "Social" a "Juntadas" era
imposible. Ahora son documentos de la colección `event_kinds`, una fila por
tipo, editables desde la propia leyenda del panel (`KindEditor.tsx`).

| Campo | Qué guarda |
|---|---|
| `name` | Único por usuario (índice `user_id, name`) |
| `color` | Hex `#RRGGBB` |
| `kind_order` | El orden lo decide el usuario, no la fecha de creación |

**`events.kind` guarda el ID, no el nombre.** Es la diferencia con
`categories`, donde `task.category` es texto y renombrar obliga a reescribir
cada tarea (ver el PATCH de `/api/categories`). Acá renombrar es **una sola
escritura** y ningún evento se entera.

**El relleno translúcido del bloque se deriva del color**, no se guarda:
guardar los dos sería el mismo dato en dos lugares, y al recolorear un tipo
habría que acordarse de recalcular el segundo.

**Borrar un tipo NO borra los eventos que lo usaban.** El que se quiso sacar era
el color, no la clase de los martes. El evento queda con un `kind` huérfano y la
agenda lo dibuja con el primer tipo del usuario (`kindStyleIn`). Por lo mismo,
el server **acepta** un `kind` que no existe: rechazarlo dejaría la agenda sin
poder sincronizar nunca más por un tipo borrado, que es exactamente el patrón
del bug #2 (un dato malo envenena el batch entero). La UI avisa cuántos eventos
usan el tipo antes de confirmar.

**No pasan por el diff sync.** Son pocas filas, se tocan de a una y no hay un
array entero que mandar; el diff sync existe para el caso contrario. `useEventKinds`
es CRUD optimista con **rollback visible**: un 409 por nombre repetido se
muestra, no se traga — si no, el tipo aparecería y desaparecería al siguiente
refresh sin que nadie entienda por qué.

**El último tipo no se puede borrar.** Sin ninguno, un evento nuevo no tendría
qué ponerse y la leyenda quedaría vacía sin forma obvia de volver a llenarla.

La migración (`scripts/migrate-event-kinds.mjs`) convirtió `kind` de enum a
string, sembró los cinco tipos a cada usuario y remapeó cada evento al ID que le
corresponde **a su dueño**. Es idempotente. El orden importa: **lee todos los
eventos ANTES de borrar el atributo**, porque borrar un atributo en Appwrite
borra su valor en todos los documentos — si se borrara primero, no habría forma
de saber qué tipo tenía cada evento y todos quedarían iguales.

### La línea del momento presente (2026-09-21)

Una línea horizontal que cruza **solo la columna de hoy**, a la altura de la hora
actual, con la hora en el eje. Contesta "¿dónde estoy parado?" sin leer el eje
de horas.

Solo en la columna de hoy y no en las siete: cruzando toda la grilla competiría
con las líneas de hora, que ya dicen lo mismo. Acá la marca significa *estás
acá*, no *son las 18:40*.

`nowMark()` es puro y **recibe el `Date` de afuera** — mismo criterio que
`dueReminders` (invariante 10septies): la hora local entra como dato, así se
testea a cualquier hora sin congelar el reloj. Usa `getHours()`/`getMinutes()` y
no una cuenta sobre el timestamp: en los días con cambio de horario el día no
dura 1440 minutos y restar medianoche correría la línea una hora entera.

**El primer tick se alinea al cambio de minuto** (`msUntilNextMinute`) y recién
después pasa a cada 60s. Sin eso, abriendo a las 18:40:59 la línea se quedaría
mostrando 18:40 hasta las 18:41:59 — casi un minuto de atraso permanente, justo
en lo único que esta línea tiene que hacer bien.

Lleva `pointer-events: none`: está por encima de la columna, y sin eso tocar
justo sobre la línea no abriría el modal de crear.

### El mini-calendario del panel (2026-09-21)

El buscador de fecha era un `<input type="date">` con un botón "Buscar": abrir el
picker del navegador, elegir, confirmar — tres gestos para ir a un día. Ahora el
mes está **siempre dibujado** en el panel y elegir es un click, con la ventaja de
ver de un vistazo en qué parte del mes se está.

Son **siempre 42 celdas** (6 filas × 7), con los días de los meses vecinos
apagados. Con un número variable de filas el panel cambiaría de alto al pasar de
mes y todo lo que está abajo saltaría.

Los días con eventos llevan un puntito. Se expande **un mes y medio** alrededor
del día enfocado, no solo la semana visible: el mini-calendario muestra el mes
entero, y marcar solo los siete días en pantalla haría parecer vacío todo el
resto.

### Navegación en mobile: swipe

En pantalla angosta la agenda muestra 3 días, así que moverse es constante.
Obligar a subir hasta la flecha del encabezado cada vez —scrollear arriba,
mirar, tocar, volver a bajar— hacía el uso más lento que la propia agenda.
**Deslizar el dedo sobre la grilla corre el tramo**, como pasar la hoja de un
calendario de papel.

El riesgo real no es detectar el gesto, es **robarle el scroll al dedo**: la
grilla son 24 horas de scroll vertical, y un swipe demasiado sensible deja la
agenda sin poder bajarse —peor que no tener swipe. Dos defensas:

- **Ratio 1.4** (`shared/lib/swipe.ts`): el gesto tiene que ser *claramente*
  más horizontal que vertical. Con 1.0 una diagonal a 45° ya contaría como
  swipe; la banda muerta deja que el dedo que baja en diagonal siga scrolleando.
- **`touch-action: pan-y pinch-zoom`** en el contenedor: le reparte los ejes al
  browser ("el vertical y el zoom son tuyos, el horizontal lo manejo yo"). Sin
  esto, en iOS el swipe horizontal dispara el gesto de *volver atrás* del
  navegador y el usuario se va de la app.

  **`pinch-zoom` va explícito y no se puede sacar.** La primera versión del
  swipe entró con `pan-y` a secas, que permite *solo* el paneo vertical: dejó
  la agenda sin poder agrandarse con dos dedos. La grilla tiene texto de
  10-11px, así que el zoom no es un lujo — quitárselo al usuario es un
  problema de accesibilidad. Hay un test de salud que falla si alguien vuelve
  a poner un `touch-action` que omita el zoom, y otro que prohíbe
  `user-scalable=no` en el viewport.

La decisión del gesto es **función pura** (`decideSwipe`), separada del hook
que traduce los eventos táctiles (`shared/hooks/useSwipe.ts`) — el mismo
criterio de "el cálculo va separado del I/O" que el resto de la agenda. El hook
lee el final del gesto de **`changedTouches`, no de `touches`**: en `touchend`
el dedo ya se levantó y `touches` viene vacío, así que leerlo de ahí haría que
el swipe no funcionara nunca. Tiene test propio por eso.

Solo se activa en mobile: en desktop no hay gesto táctil que interpretar y las
flechas del teclado ya cubren la navegación.

### Layout de eventos solapados

Dos eventos que se pisan no pueden ocupar el mismo rectángulo. `eventLayout.ts`
agrupa en *clusters* los que se solapan, reparte cada cluster en carriles
(greedy: el primero libre) y le da a cada bloque `1/N` del ancho de la columna.
Cuando aparece un hueco el cluster se corta y los siguientes vuelven a usar el
ancho completo. Es función pura: entra una lista de eventos, sale geometría en
porcentajes; el componente solo traduce a CSS. Desde la repetición trabaja
sobre **apariciones** (`EventOccurrence`), no sobre eventos: dos clases de la
misma cursada en semanas distintas no se solapan entre sí.

### La paleta con la que arranca una cuenta

Desde el 2026-09-21 los tipos **no son una lista fija** (ver arriba): esto es la
**semilla** con la que nace una cuenta, en `SEED_EVENT_KINDS`. El usuario la
renombra, la recolorea o la reemplaza entera. Cada tipo tiene un color sólido
(filo izquierdo de 3px, que es lo que el ojo usa para identificar) y un relleno
al 16% derivado de ese color.

| Tipo | Color | Lectura |
|---|---|---|
| Fijo | azul índigo `#4F6BED` | estructura, institución, lo que no se mueve (una clase) |
| Rutina | verde salvia `#5C8B7B` | repetición saludable, hábito (reusa `--state-done`) |
| Puntual | ámbar `#D97706` | pasa una sola vez (reusa `--priority-media`) |
| Social | rosa magenta `#C2557A` | cálido, no-productivo: se separa del bloque de obligaciones |
| Personal | violeta `#7C3AED` | reservado (reusa `--priority-critica`) |

### Navegación de semanas

La semana va de **domingo a sábado**. El desplazamiento es aritmética de días
sobre un `Date` local (`setDate`, que normaliza el desborde de mes y año), así
que **no hay tope de fecha**: 1998 y 2031 funcionan igual. El mini-calendario del panel
salta a la semana que contiene el día elegido, resaltando su columna. Las flechas ← y → del teclado mueven de semana cuando el foco no está
en un input.

### Sync

`events` es el tercer dominio de `useTaskSync`, con la **misma** maquinaria que
tasks y checklists: debounce de 600ms, POST encadenado, diff sync server-side,
marcador de escritura y los cinco guards del GET. Esa maquinaria está extraída
en un helper genérico (`DomainRefs` + `syncDomain`/`flushDomain`/
`scheduleDomain`) justamente porque al sumar el tercer dominio, copiar los
cinco guards a mano era la forma más segura de que a uno se le escapara alguno.

---

## Notas de comportamiento (decisiones de producto)

- **Importar tareas** las manda a la **lista activa** (donde el usuario está
  parado), ignorando el `listType` del archivo. El restore de "Todos los
  Datos" sí respeta el `listType` del backup (es un restore, no un import).
- Los imports guardan snapshot en el historial → **Ctrl+Z deshace un import**.
- Las fechas de las estadísticas usan **fecha local** (no UTC): después de las
  21:00 en Argentina `toISOString()` ya es "mañana" y etiquetaba mal el día.
- Fallida y completada son **estados excluyentes**: marcar fallida limpia
  `completed`/`completedAt`.
- El drag & drop se **bloquea con cualquier filtro/búsqueda activa** (los
  índices del drag son sobre la lista filtrada; reordenar movería la tarea
  equivocada).
- **Un evento de la agenda no cruza la medianoche.** Si algo dura hasta el día
  siguiente, se cargan dos eventos. Es deliberado: un bloque que se parte entre
  dos columnas complica el layout y el borrado sin aportar nada que dos
  eventos no resuelvan.
- **Un evento que se repite se guarda una sola vez.** Editarlo o eliminarlo
  afecta a TODAS las semanas — no hay "editar solo esta". Es la contracara
  buscada de no materializar copias; si alguna vez se necesita la excepción
  puntual, va como lista de fechas excluidas en el mismo documento, nunca
  partiendo la regla en copias.
- El backup de "Todos los Datos" incluye los eventos desde la **versión 1.1**.
  Los backups 1.0 (sin la clave `events`) se siguen restaurando igual.
