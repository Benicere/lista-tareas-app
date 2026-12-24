# Handoff: Lista — Rediseño "Quiet"

## Overview
Rediseño visual completo de una app de tareas personales. Reemplaza la versión genérica / plana actual por una identidad calma y editorial (estilo Things 3 / Linear), con jerarquía clara, tipografía con personalidad y una **barra de "lugares"** que reorganiza el modelo de navegación: Hoy, Mañana, 7 listas numeradas renombrables, fecha programada y Checklists.

## About the Design Files
Los archivos de este bundle son **referencias de diseño hechas en HTML+React (vía Babel standalone)** — prototipos que muestran el look-and-feel y comportamiento esperado, **no son código de producción para pegar directo**. La tarea es **recrear estos diseños en tu entorno real** (Next.js / React / lo que uses) respetando tus patrones, tu librería de componentes, tu state management y tu API. Si todavía no hay environment, elegir el framework más apropiado para el proyecto.

El state interno del prototipo (selección, mover entre lugares, toggle done, toast) es **mock** y vive solo en React local con datos hardcodeados en `mock-data.jsx`. No reemplaza la lógica real (backend, persistencia, analizador, time tracking, recurrencias, etc.).

## Fidelity
**Alta fidelidad (hifi)**: Colores, tipografía, spacing e interacciones están definidos al pixel. Recreá la UI lo más fiel posible usando los componentes / utilidades que ya tengas (Tailwind, CSS modules, shadcn, etc.).

---

## Principios de diseño

1. **Silencio visual** — fondo `#FAFAF6` (papel cálido), bordes sutiles `#ECE9DF`, sin gradientes agresivos, sin sombras pesadas.
2. **Personalidad por tipografía, no por color** — serif editorial (`Newsreader`) para títulos, sans neutra (`Inter`) para UI, mono (`JetBrains Mono`) para metadata.
3. **Jerarquía por peso y tamaño**, no por cajas anidadas — H1 38px serif, body 17px serif, metadata 12px mono uppercase.
4. **Color funcional, no decorativo** — los colores codifican estado (prioridad, atrasada, en progreso, hecho), nunca son "para que se vea lindo".
5. **Botones cómodos y legibles** — mínimo 30px de alto, contraste AA siempre, nunca se camuflan con el fondo. Activo = relleno sólido con el acento. Inactivo = blanco con borde `inset 0 0 0 1px #E5E2D8`.
6. **Una columna central de 920px** — sin sidebar permanente, foco en el contenido.

---

## Design Tokens

### Colores
```
/* Superficies */
--surface-page:        #FAFAF6   /* fondo general (papel cálido) */
--surface-card:        #FFFFFF   /* tarjetas, inputs */
--surface-muted:       #F0EFE8   /* chips inactivos, segmented bg */

/* Bordes / divisores */
--border-default:      #ECE9DF
--border-strong:       #E5E2D8
--border-dashed:       #C9C5B5

/* Texto */
--text-primary:        #1A1A1A
--text-secondary:      #3A3833
--text-tertiary:       #7A7768
--text-muted:          #9C9A8E

/* Acento (configurable vía tweaks) */
--accent-indigo:       #4F46E5  /* default */
--accent-sage:         #5C8B7B
--accent-amber:        #B8763E
--accent-ink:          #1A1A1A

/* Estado / prioridad */
--priority-alta:       #DC2626
--priority-media:      #D97706
--priority-baja:       #9CA3AF
--state-overdue:       #DC2626
--state-progress:      #5C8B7B   /* sage — en curso */
--state-done-bg:       #5C8B7B
```

### Tipografía
```
/* Familias */
--font-serif:  "Newsreader", Georgia, serif;
--font-sans:   "Inter", system-ui, -apple-system, sans-serif;
--font-mono:   "JetBrains Mono", ui-monospace, monospace;

/* Escala (uso) */
H1 página         → serif 38 / 400 / -0.8 letter-spacing
H1 detalle        → serif 28 / 400 / -0.5
Título tarea      → serif 17 / 400 / -0.2
Body / notas      → serif 14 / 400 / line-height 1.55
UI label          → sans 13 / 500 o 600
Botón primario    → sans 13 / 600
Metadata          → mono 12 / 400  (categoría, horas, contadores)
Eyebrow           → mono 11 / 600 uppercase letter-spacing 1
Numérico ("1–7")  → mono 13 / 600
```

### Spacing
Múltiplos de 4. Padding interno de cards: 16–20px. Gap entre filas de tareas: 16px (cómoda) o 10px (compacta). Maxwidth contenedor: 920px (chrome superior y barra) y 640–720px (contenido de lectura, dependiendo de vista).

### Radii
- Botones pequeños / pills: `8px`
- Cards / inputs: `10–12px`
- Contenedor de barra: `14px`
- Avatares / círculos check: `50%`

### Shadows
Casi sin sombras. Solo:
- Card flotante: `0 1px 0 #ECE9DF, inset 0 0 0 1px #ECE9DF`
- Toast: `0 8px 24px rgba(0,0,0,.18)`
- Pill activo: ninguna (se diferencia con relleno sólido)

---

## El modelo clave: la "Bucket Bar"

**Esto es lo más importante del rediseño.** Reemplaza el patrón anterior de filtros sueltos por una barra unificada donde cada botón es **un "lugar" donde viven las tareas**.

```
┌──────────────────────────────────────────────────────────────────────┐
│  [Hoy]  [Mañana]  │  [1][2][3][4][5][6][7]  │  [dd/mm/aaaa ▾]  ...   │
│                                                                      │
│                                                          [Checklists]│
└──────────────────────────────────────────────────────────────────────┘
```

**Comportamiento dual**:
- Sin tareas seleccionadas → tocar un lugar = **filtrar** la lista por ese lugar.
- Con tareas seleccionadas → tocar un lugar = **mover** esas tareas ahí (con toast de confirmación).

**Lugares disponibles**:
| ID         | Label             | Tipo                                                        |
|------------|-------------------|-------------------------------------------------------------|
| `hoy`      | Hoy               | Bucket fecha = hoy                                          |
| `manana`   | Mañana            | Bucket fecha = hoy+1                                        |
| `L1`..`L7` | 1..7              | 7 slots numerados, **renombrables** por el usuario          |
| `fecha`    | dd/mm/aaaa        | Abre date picker para programar fecha custom               |
| `checklists` | Checklists      | Vista propia (no es bucket de tareas — entidad aparte)      |

**Estilo visual**:
- Pills primarias (Hoy, Mañana, Checklists): altura 34px, padding 0 14–16px, radio 8px. Activo = fondo `--accent`, texto blanco. Inactivo = fondo blanco con borde inset.
- Slots numéricos 1–7: altura 34px, min-width 34px, radio 8px, **tipografía mono** para el número. Activo = fondo `#1A1A1A`, texto `#FAFAF6`. Inactivo = fondo `#F0EFE8`.
- Separadores verticales `1×22px #ECE9DF` agrupan los 3 bloques (fecha primaria | slots numéricos | fecha custom).
- Contenedor: fondo blanco, radio 14px, padding 14×16, shadow sutil.
- Debajo: leyenda mono 11px que explica el modo actual ("Tocá un lugar para filtrar" vs "1 tarea seleccionada · tocá un lugar para moverla").

---

## Screens / Views

### 1. Vista de lista (default — bucket "Hoy")
**Layout**: columna central max-w 920px. De arriba a abajo:
1. **Top chrome** (padding 20 40): logo "Lista" + botones derecha (búsqueda, vista, "+ Nueva tarea" como CTA primario negro).
2. **Bucket bar** (descripta arriba).
3. **Action row** (toggleable): aparece debajo. Cuando hay selección se vuelve fondo negro `#1A1A1A` con copy blanco. Sin selección: fondo `#F0EFE8` con texto secundario. Botones: Copiar / Duplicar / Mover (el Mover se vuelve primario `--accent` cuando hay selección).
4. **Header de sección**: H1 serif 38 con nombre del lugar + subtítulo mono 14 (fecha o slot info + contador "N tareas").
5. **Lista de tareas**: filas separadas por `border-bottom 1px #ECE9DF`. Cada fila tiene check circular (22×22, sage cuando done), título serif 17, dot de prioridad 6×6, y metadata mono 12 (categoría · subtareas X/Y · estimado · estado).
6. **Fila seleccionada**: fondo `${accent}0D` (8% opacity del acento), borde `inset 0 0 0 1px ${accent}33`, radio 8, borde inferior transparente, padding extendido a los lados.

### 2. Vista Checklists
Misma estructura, pero el cuerpo son tarjetas blancas con:
- Avatar cuadrado 44×44 con porcentaje (mono) o ✓ si está completa, fondo `${accent}1A` o sage si done.
- Título serif 17.
- Barra de progreso 4px alta, fondo `#F0EFE8`, llena con acento o sage.
- Contador mono "X/Y" a la derecha.
- Botón "+ Nueva checklist" como tarjeta dashed al final.

### 3. Vista Detalle de tarea
- Botón "← Volver" mono 13 secundario.
- Check 26px + título serif 28 editable contenteditable.
- Chips de metadata: prioridad (fondo `#FEE2E2`/`#991B1B` para alta), categoría, fecha (mono).
- Card "Tiempo": label sans 13 + estado mono sage con dot animado, barra de progreso 6px alta con marker negro al 50% (split estimado/actual), pie mono.
- Card "Subtareas": eyebrow + filas con check 18px y texto serif 15, dashed button "+ Agregar subtarea".
- Card "Notas": serif 14, line-height 1.6, fondo blanco con borde.

### 4. Vista Estadísticas / Analizador
- H1 "Estadísticas" + subtítulo "Últimos 14 días".
- Grid 4×1 de stat cards: eyebrow mono + número serif 32 con color funcional (sage/ink/indigo/red).
- Card "Productividad por hora": gráfico de barras 100px alto, 24 barras (`hourly` del mock), coloreadas por threshold (indigo intenso ≥5, medio 3–4, claro 0–2).
- Grid 2×1: "Por categoría" (barras horizontales) + **"Insight del analizador"** (párrafo serif con la recomendación accionable destacada en negrita).

### 5. Empty state
- Centrado vertical, círculo 56×56 con check sutil.
- Título serif 28 "Todo hecho.".
- Body sans 15 + CTA negro "+ Nueva tarea".

### 6. Vista "Fecha"
- Card placeholder centrada que indica que se abre date picker (en producción: integrá tu component de calendario).

---

## Interactions & Behavior

- **Click en tarea** → toggle de selección (no abre detalle; el detalle se abre con click en el título o botón secundario — definir según UX).
- **Click en check** → `stopPropagation()` + toggle done.
- **Click en lugar de la bucket bar**:
  - Si `selected.size === 0` → `setActive(bucketId)`.
  - Si `selected.size > 0` y bucket es movible (no `checklists`/`fecha`) → mover tareas seleccionadas a ese bucket, mostrar toast "N tareas → <destino>" 1.8s, limpiar selección.
- **Toast** (`flash`): posición fixed bottom 28 center, fondo `#1A1A1A`, texto blanco mono 13, padding 10×18, radio 10.
- **Atajos teclado** (placeholder en leyenda, implementar): `⌘1`–`⌘7` para saltar entre slots.
- **Hover**: pills primarios suben ligeramente el contraste del borde; filas de tarea aclaran fondo a `#FAFAF0`.

---

## State Management

Mínimo necesario para replicar el prototipo (mapear a tu store real — Zustand / Redux / lo que uses):

```ts
type Bucket = 'hoy' | 'manana' | `L${1|2|3|4|5|6|7}` | 'fecha' | 'checklists';

interface Task {
  id: string;
  text: string;
  done: boolean;
  category: string;
  priority: 'alta' | 'media' | 'baja';
  dueDate: string;            // ISO yyyy-mm-dd
  bucket: Bucket;             // ← campo nuevo introducido por este diseño
  notes: string;
  estimatedTime: number;      // minutos
  actualTime: number;
  timeTracking?: boolean;
  subtasks: { id: string; text: string; done: boolean }[];
  completedAt?: string;
}

interface UIState {
  activeBucket: Bucket;
  selectedIds: Set<string>;
  flashMessage: string | null;
  listNames: Record<'list1Name'|...|'list7Name', string>;  // renombre de slots 1–7
}
```

**Acciones**:
- `selectBucket(id)` — comportamiento dual descripto arriba.
- `toggleSelect(taskId)`.
- `moveSelectedTo(bucketId)`.
- `toggleDone(taskId)`.
- `renameList(slotIndex, name)`.

---

## Tweaks expuestos (configuración del usuario)

En el prototipo viven en `TweaksPanel`, pero en producción es **configuración real del usuario** (guardar en settings):

- `titleFont`: `'serif' | 'sans'` — fuente de los títulos
- `accent`: hex — 4 opciones curadas (`#4F46E5`, `#5C8B7B`, `#B8763E`, `#1A1A1A`)
- `density`: `'comoda' | 'compacta'` — padding de filas
- `showActionRow`: bool — mostrar/ocultar la fila copiar/duplicar/mover
- `list1Name`...`list7Name`: string — nombres custom de los slots 1–7

---

## Assets
Ningún asset binario. Tipografías por Google Fonts (Inter, Newsreader, JetBrains Mono).

---

## Files
- `Lista — Quiet.html` — entry point, carga todo
- `quiet-app.jsx` — la app entera (BucketBar, ActionRow, TaskRow, QuietApp, Checklists view, etc.)
- `mock-data.jsx` — TASKS, STATS, CATEGORIES mock
- `tweaks-panel.jsx` — panel de configuración (en producción es settings real del usuario)

Para correrlo localmente: abrir `Lista — Quiet.html` con un static server (no `file://` por CORS de los `<script src="*.jsx">`). E.g. `npx serve .`.
