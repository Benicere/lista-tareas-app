"use client";
/**
 * Sincroniza tasks, checklists y eventos de agenda con el backend
 * (Appwrite vía /api/*).
 *
 * Sin sesión: devuelve listas vacías. La app es 100% cloud — no hay fallback
 * a localStorage porque ya nos costó pérdidas de datos (ver DEBUGGING_SYNC.md).
 *
 * Estrategia de sync:
 * - Al cargar: GET desde la API.
 * - Al mutar: estado local optimista + POST debounced (600ms).
 * - Cada POST/DELETE chequea r.ok; si falla se expone via `syncError`
 *   para que la UI lo muestre y el usuario no pierda cambios en silencio.
 * - Flush inmediato en visibilitychange y beforeunload (sendBeacon).
 *
 * CINCO guards protegen contra aplicar una respuesta de GET que no corresponde
 * (ver loadFromServer): generación de usuario, dirty local, contador de POSTs
 * arrancados, POSTs en vuelo, y `partial` del server. Los primeros cuatro
 * cubren "datos viejos"; el quinto cubre "datos a medias", que apareció al
 * migrar a Appwrite — sin transacciones, un POST deja la base inconsistente
 * durante segundos. Cada uno tapa una ventana REAL que ya causó pérdida de
 * datos. No aflojarlos (ver DEBUGGING_SYNC.md ep. 3 y lib/syncVersion.ts).
 *
 * Los tres dominios comparten la MISMA maquinaria (refs, guards, encadenado,
 * dirty, beacon) vía `DomainRefs` + syncDomain/flushDomain/scheduleDomain.
 * Está extraída a propósito: cuando se agregó el tercer dominio (agenda),
 * copiar los cinco guards a mano era la forma más segura de que a uno se le
 * escapara alguno. Un dato en un solo lugar, también cuando el "dato" es una
 * regla de concurrencia.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Task } from "../../features/tasks/types";
import { Checklist } from "../../features/checklists/types";
import { AgendaEvent } from "../../features/events/types";
import { generateTaskId } from "../../features/tasks/utils/taskId";
import { toIsoOrNow, toIsoOrNull } from "../lib/isoDate";
import { clampToDay, coerceDateKey, isValidDateKey } from "../../features/events/utils/eventTime";
import { coerceKindId } from "../../features/events/utils/eventKinds";
import { repeatEveryOf } from "../../features/events/utils/eventRecurrence";
import { remindBeforeOf } from "../../features/events/utils/eventReminders";

// UUID v4 — es el $id del documento en Appwrite; cualquier otro formato hace
// que el upsert falle con 500 y envenene el batch entero.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ensureUuid = (id: unknown): string =>
  typeof id === "string" && UUID_RE.test(id) ? id : generateTaskId();

export type SyncKind = "tasks" | "checklists" | "events";

export interface SyncError {
  kind: SyncKind;
  status: number;
  message: string;
}

// ─── Conversores Task ──────────────────────────────────────────────────────────

function rowToTask(row: any): Task {
  return {
    id: row.id,
    text: row.text,
    completed: row.completed,
    failed: row.failed,
    category: row.category ?? "",
    priority: row.priority ?? "media",
    dueDate: row.due_date ?? null,
    notes: row.notes ?? "",
    listType: row.list_type ?? "hoy",
    estimatedTime: row.estimated_time ?? 0,
    actualTime: row.actual_time ?? 0,
    timeMode: row.time_mode === "target" ? "target" : "limit",
    timeTracking: row.time_tracking ?? false,
    timeStart: row.time_start ?? null,
    subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
    order: row.task_order ?? 0,
    expanded: row.expanded ?? false,
    createdAt: row.created_at ?? new Date().toISOString(),
    completedAt: row.completed_at ?? null,
  };
}

function taskToPayload(t: Task, computedOrder: number) {
  // Saneamiento defensivo: cualquier campo de fecha mal formateado (ej. el
  // formato local "13/5/2026, 1:01:30" que producía toLocaleString) hace
  // que Postgres rechace el upsert entero con 500 y se pierda todo el batch.
  //
  // `computedOrder` viene calculado por el caller en base a la posición de
  // la tarea dentro de su listType, no se confía en t.order que puede
  // quedar desincronizado tras un reorder manual.
  return {
    id: ensureUuid(t.id),
    text: t.text,
    completed: t.completed,
    failed: t.failed,
    category: t.category ?? "",
    priority: t.priority ?? "media",
    dueDate: t.dueDate ?? null,
    notes: t.notes ?? "",
    listType: t.listType ?? "hoy",
    estimatedTime: t.estimatedTime ?? 0,
    actualTime: t.actualTime ?? 0,
    timeMode: t.timeMode === "target" ? "target" : "limit",
    timeTracking: t.timeTracking ?? false,
    timeStart: toIsoOrNull(t.timeStart),
    subtasks: t.subtasks ?? [],
    order: computedOrder,
    expanded: t.expanded ?? false,
    createdAt: toIsoOrNow(t.createdAt),
    completedAt: toIsoOrNull(t.completedAt),
  };
}

/**
 * Construye el array a enviar al server con `order` recalculado por
 * posición dentro de cada listType. Esto garantiza que el orden visual
 * actual del cliente (el que está en `tasksRef.current`) se persista
 * correctamente, independientemente del valor de `t.order` previo.
 */
function buildTasksPayload(tasks: Task[]) {
  const counters: Record<string, number> = {};
  return tasks.map((t) => {
    const k = t.listType ?? "hoy";
    const idx = counters[k] ?? 0;
    counters[k] = idx + 1;
    return taskToPayload(t, idx);
  });
}

// ─── Conversores Checklist ─────────────────────────────────────────────────────

function rowToChecklist(row: any): Checklist {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    color: row.color ?? "",
    items: Array.isArray(row.items) ? row.items : [],
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

function checklistToPayload(c: Checklist) {
  return {
    id: ensureUuid(c.id),
    title: c.title,
    description: c.description ?? "",
    color: c.color ?? "",
    items: c.items ?? [],
    createdAt: toIsoOrNow(c.createdAt),
    updatedAt: toIsoOrNow(c.updatedAt),
  };
}

// ─── Conversores AgendaEvent ───────────────────────────────────────────────────

function rowToEvent(row: any): AgendaEvent {
  // clampToDay garantiza que el bloque sea dibujable aunque el dato venga raro
  // (start fuera de rango, duración que cruzaría medianoche).
  const { startMinutes, duration } = clampToDay(
    Number(row.start_minutes ?? 0),
    Number(row.duration ?? 60)
  );
  return {
    id: row.id,
    title: row.title ?? "",
    date: coerceDateKey(row.date),
    startMinutes,
    duration,
    // El tipo es el ID de un documento de `event_kinds`, que el usuario edita:
    // no hay lista de valores válidos contra la que chequear acá. Un tipo que
    // ya no existe NO se corrige — se dibuja con el primer tipo del usuario
    // (utils/eventKinds.ts), y pisarlo con un default perdería la intención
    // original si el tipo vuelve a crearse.
    kind: coerceKindId(row.kind),
    notes: row.notes ?? "",
    repeat: row.repeat === "weekly" ? "weekly" : "none",
    repeatEvery: repeatEveryOf({ repeatEvery: row.repeat_every }),
    repeatUntil: typeof row.repeat_until === "string" ? row.repeat_until : "",
    // Los eventos anteriores a la repetición no traen el campo: `active` es
    // true salvo que venga explícitamente apagado. Al revés (default false)
    // haría desaparecer de la agenda todo lo ya cargado.
    active: row.active !== false,
    remindBefore: remindBeforeOf({ remindBefore: row.remind_before }),
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

function eventToPayload(e: AgendaEvent) {
  const { startMinutes, duration } = clampToDay(e.startMinutes, e.duration);
  const repeat = e.repeat === "weekly" ? "weekly" : "none";
  return {
    id: ensureUuid(e.id),
    title: e.title ?? "",
    // El server rechaza el POST ENTERO con 400 si la fecha no es yyyy-MM-dd
    // (es la clave de la columna en la agenda, no puede quedar basura). Un solo
    // evento importado con otro formato dejaba la agenda sin sincronizar para
    // siempre. Saneamos acá, en el borde, como taskToPayload con los timestamps.
    date: coerceDateKey(e.date),
    startMinutes,
    duration,
    kind: coerceKindId(e.kind),
    notes: e.notes ?? "",
    repeat,
    repeatEvery: repeat === "weekly" ? repeatEveryOf(e) : 1,
    // Mismo criterio que `date`: el corte se sanea en el borde. Una fecha
    // inválida acá dejaría el evento repitiéndose para siempre sin que se vea
    // por qué, así que ante la duda va sin corte.
    repeatUntil: repeat === "weekly" && isValidDateKey(e.repeatUntil ?? "") ? e.repeatUntil : "",
    active: e.active !== false,
    remindBefore: remindBeforeOf(e),
    createdAt: toIsoOrNow(e.createdAt),
    updatedAt: toIsoOrNow(e.updatedAt),
  };
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

// ─── Maquinaria compartida por dominio ─────────────────────────────────────────

/**
 * Todo el estado mutable de un dominio sincronizado. Vive en refs (no en
 * estado de React) porque los guards se consultan dentro de promesas en vuelo,
 * donde una captura de render sería vieja.
 */
interface DomainRefs<T> {
  /** Último estado conocido del cliente. Es lo que se manda en el POST. */
  current: T[];
  /** IDs que el server tiene confirmados; la diferencia son los DELETE. */
  lastSyncedIds: Set<string>;
  debounce: ReturnType<typeof setTimeout> | null;
  /** Hay cambios sin confirmar (guard #2 del GET). */
  dirty: boolean;
  /** POSTs arrancados; invalida GETs emitidos antes (guard #3). */
  postCounter: number;
  /** POSTs en vuelo ahora mismo; ningún GET aplica mientras haya uno (guard #4). */
  postsInFlight: number;
  /** Serializa los POST: el snapshot viejo nunca llega último al server. */
  chain: Promise<void>;
}

const emptyDomain = <T,>(): DomainRefs<T> => ({
  current: [],
  lastSyncedIds: new Set(),
  debounce: null,
  dirty: false,
  postCounter: 0,
  postsInFlight: 0,
  chain: Promise.resolve(),
});

interface DomainConfig<T extends { id: string }, R> {
  kind: SyncKind;
  /** Endpoint REST del dominio, ej. "/api/tasks". */
  endpoint: string;
  /** Clave del array dentro del JSON de request y response. */
  field: string;
  rowToItem: (row: R) => T;
  /** El payload completo a enviar. Recibe el array para poder recalcular orden. */
  buildPayload: (items: T[]) => unknown[];
}

const DEBOUNCE_MS = 600;

/**
 * Los tres dominios sincronizados. Son constantes: no dependen de nada del
 * componente, así que viven en el módulo y no en un useMemo — así ninguna lista
 * de dependencias tiene que arrastrarlas.
 */
const CONFIGS = {
  tasks: {
    kind: "tasks",
    endpoint: "/api/tasks",
    field: "tasks",
    rowToItem: rowToTask,
    buildPayload: buildTasksPayload,
  } satisfies DomainConfig<Task, any>,
  checklists: {
    kind: "checklists",
    endpoint: "/api/checklists",
    field: "checklists",
    rowToItem: rowToChecklist,
    buildPayload: (items: Checklist[]) => items.map(checklistToPayload),
  } satisfies DomainConfig<Checklist, any>,
  events: {
    kind: "events",
    endpoint: "/api/events",
    field: "events",
    rowToItem: rowToEvent,
    buildPayload: (items: AgendaEvent[]) => items.map(eventToPayload),
  } satisfies DomainConfig<AgendaEvent, any>,
};

export function useTaskSync(userId: string | null) {
  const [remoteTasks, setRemoteTasks] = useState<Task[]>([]);
  const [remoteChecklists, setRemoteChecklists] = useState<Checklist[]>([]);
  const [remoteEvents, setRemoteEvents] = useState<AgendaEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<SyncError | null>(null);
  // Bloquea sync mientras la carga inicial no terminó
  const loadedRef = useRef(false);

  const tasksDomain = useRef<DomainRefs<Task>>(emptyDomain<Task>());
  const checklistsDomain = useRef<DomainRefs<Checklist>>(emptyDomain<Checklist>());
  const eventsDomain = useRef<DomainRefs<AgendaEvent>>(emptyDomain<AgendaEvent>());

  // Generación de carga: si el usuario cambia (logout/login) mientras un GET
  // está en vuelo, la respuesta vieja no debe aplicarse sobre el estado nuevo.
  const loadGenRef = useRef(0);

  // Self-ref para que loadFromServer pueda reintentar tras una lectura parcial
  // sin depender de sí misma en el useCallback.
  const loadFromServerRef = useRef<((isInitial: boolean) => Promise<boolean>) | null>(null);

  // ─── Sync de un dominio ───────────────────────────────────────────────────
  /**
   * POST del set completo + DELETE de lo que desapareció. Encadenado sobre el
   * sync anterior del MISMO dominio: dos POSTs simultáneos podrían llegar al
   * server en orden invertido y el snapshot viejo pisaría al nuevo.
   */
  const syncDomain = useCallback(
    <T extends { id: string }>(ref: React.RefObject<DomainRefs<T>>, cfg: DomainConfig<T, any>) => {
      const runSync = async () => {
        const d = ref.current;
        const next = d.current;
        const prevIds = d.lastSyncedIds;
        const nextIds = new Set(next.map((x) => x.id));
        // Capturamos el snapshot que vamos a sincronizar. Si llegan mutaciones
        // nuevas mientras el POST está en vuelo, el dirty quedará en true al
        // final y un próximo flush las recogerá.
        d.dirty = false;
        try {
          const res = await fetch(cfg.endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [cfg.field]: cfg.buildPayload(next) }),
          });
          if (!res.ok) {
            const message = await readErrorMessage(res);
            setSyncError({ kind: cfg.kind, status: res.status, message });
            d.dirty = true; // revertir: no se persistió
            return;
          }
          // Borrar IDs eliminados localmente. Los DELETE que fallan se conservan
          // en lastSynced para que el próximo sync los reintente (sin esto, una
          // fila quedaba zombie en el server y reaparecía en el siguiente GET).
          const failedDeletes: string[] = [];
          await Promise.all(
            Array.from(prevIds)
              .filter((id) => !nextIds.has(id))
              .map(async (id) => {
                try {
                  const r = await fetch(`${cfg.endpoint}?id=${id}`, { method: "DELETE" });
                  if (!r.ok) {
                    failedDeletes.push(id);
                    const message = await readErrorMessage(r);
                    setSyncError({ kind: cfg.kind, status: r.status, message });
                  }
                } catch {
                  failedDeletes.push(id);
                }
              })
          );
          d.lastSyncedIds = new Set([...nextIds, ...failedDeletes]);
          if (failedDeletes.length === 0) {
            setSyncError((prev) => (prev?.kind === cfg.kind ? null : prev));
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : "Error de red";
          setSyncError({ kind: cfg.kind, status: 0, message });
          d.dirty = true;
        }
      };

      const run = async () => {
        const d = ref.current;
        d.postCounter += 1; // invalida GETs en vuelo (ver loadFromServer)
        d.postsInFlight += 1;
        try {
          await runSync();
        } finally {
          ref.current.postsInFlight -= 1;
        }
      };

      const p = ref.current.chain.then(run);
      ref.current.chain = p.catch(() => {});
      return p;
    },
    []
  );

  /**
   * Flush inmediato: cancela el debounce y envía ahora. Retorna la promise
   * para que callers (ej. onFocus antes de loadFromServer) puedan esperar
   * a que termine y evitar el race "GET trae estado viejo y pisa cambios
   * locales no sincronizados".
   */
  const flushDomain = useCallback(
    async <T extends { id: string }>(ref: React.RefObject<DomainRefs<T>>, cfg: DomainConfig<T, any>) => {
      const d = ref.current;
      if (d.debounce) {
        clearTimeout(d.debounce);
        d.debounce = null;
      }
      if (!loadedRef.current) return;
      await syncDomain(ref, cfg);
    },
    [syncDomain]
  );

  const scheduleDomain = useCallback(
    <T extends { id: string }>(ref: React.RefObject<DomainRefs<T>>, cfg: DomainConfig<T, any>) => {
      if (!loadedRef.current) return;
      const d = ref.current;
      if (d.debounce) clearTimeout(d.debounce);
      d.debounce = setTimeout(() => {
        ref.current.debounce = null;
        syncDomain(ref, cfg);
      }, DEBOUNCE_MS);
    },
    [syncDomain]
  );

  // Carga inicial / refresh desde el server. La API identifica al usuario por cookie.
  const loadFromServer = useCallback(async (isInitial: boolean): Promise<boolean> => {
    const gen = loadGenRef.current;
    // Snapshot de los contadores ANTES de salir: si suben mientras el GET
    // vuela, es que arrancó un POST más nuevo y esta respuesta ya es vieja.
    const postsAtStart = {
      tasks: tasksDomain.current.postCounter,
      checklists: checklistsDomain.current.postCounter,
      events: eventsDomain.current.postCounter,
    };

    const fetchDomain = (endpoint: string) =>
      // `cache: "no-store"` NO es decorativo: sin esto el navegador puede
      // servir una respuesta cacheada sin preguntarle al server, y la app
      // muestra estado viejo PARA SIEMPRE — ni siquiera un F5 lo arregla.
      // Pasó de verdad: se editó un evento en el celu, llegó al server, y la
      // PC siguió mostrando la hora anterior recarga tras recarga.
      // El server además manda `Cache-Control: no-store` (ver api/_helpers).
      fetch(endpoint, { cache: "no-store" }).then((r) => {
        if (!r.ok) {
          const err = new Error(`${r.status}`);
          (err as Error & { status: number }).status = r.status;
          throw err;
        }
        return r.json();
      });

    try {
      const [tasksRes, checklistsRes, eventsRes] = await Promise.all([
        fetchDomain("/api/tasks"),
        fetchDomain("/api/checklists"),
        fetchDomain("/api/events"),
      ]);

      // El usuario cambió mientras el GET estaba en vuelo: descartar respuesta.
      if (gen !== loadGenRef.current) return false;

      // LECTURA SUCIA (guard #5, agregado en la migración a Appwrite).
      // El backend ya no es transaccional: un POST escribe N documentos sueltos
      // y la base queda a medias durante segundos. El server nos avisa con
      // `partial: true` cuando este GET se leyó dentro de esa ventana.
      //
      // Los otros cuatro guards no cubren este caso porque viven en ESTA
      // pestaña: si quien escribe es otra pestaña, acá los contadores están en
      // cero y aplicaríamos una lista incompleta como si fuera la verdad — y
      // el próximo flush borraría del server lo que "falta". Es el episodio 3
      // otra vez (ver syncVersion.ts).
      //
      // Se descarta el GET ENTERO si cualquiera de los tres vino sucio, aunque
      // los otros dos estuvieran limpios: el marcador es por usuario, no por
      // colección, así que "sucio" significa que había una escritura en curso y
      // no sabemos cuál de los tres tocaba. Descartar de más cuesta un refresh;
      // aplicar de menos cuesta datos.
      if (tasksRes.partial === true || checklistsRes.partial === true || eventsRes.partial === true) {
        console.warn("[useTaskSync] lectura parcial (escritura en curso) — descartada");
        if (isInitial) {
          // En la carga inicial no podemos quedarnos sin datos: reintentamos
          // una vez tras un respiro. Si vuelve a salir sucia, el usuario ve la
          // app vacía pero sus datos siguen intactos en el server.
          await new Promise((r) => setTimeout(r, 800));
          if (gen !== loadGenRef.current) return false;
          return loadFromServerRef.current?.(true) ?? false;
        }
        return false;
      }

      /**
       * No aplicar el estado del server sobre un dominio si:
       * (a) hay cambios locales sin confirmar (ej. el flush previo falló) — el
       *     próximo flush exitoso los va a persistir;
       * (b) un POST arrancó después de que este GET saliera; o
       * (c) hay un POST EN VUELO ahora mismo — en ambos casos la respuesta del
       *     GET es anterior a lo que el server ya tiene (o va a tener) y lo
       *     pisaría.
       * El chequeo es POR DOMINIO: que las tareas estén sucias no es razón
       * para descartar los eventos que el mismo GET trajo limpios.
       */
      const applyDomain = <T extends { id: string }, R>(
        ref: React.RefObject<DomainRefs<T>>,
        cfg: DomainConfig<T, R>,
        rows: R[],
        counterAtStart: number,
        setState: (items: T[]) => void
      ) => {
        const d = ref.current;
        if (d.dirty || d.postCounter !== counterAtStart || d.postsInFlight !== 0) return;
        const items = (rows ?? []).map(cfg.rowToItem);
        setState(items);
        d.current = items;
        d.lastSyncedIds = new Set(items.map((x) => x.id));
      };

      applyDomain(tasksDomain, CONFIGS.tasks, tasksRes.tasks, postsAtStart.tasks, setRemoteTasks);
      applyDomain(checklistsDomain, CONFIGS.checklists, checklistsRes.checklists, postsAtStart.checklists, setRemoteChecklists);
      applyDomain(eventsDomain, CONFIGS.events, eventsRes.events, postsAtStart.events, setRemoteEvents);

      if (isInitial) {
        loadedRef.current = true;
        setLoaded(true);
      }
      return true;
    } catch (err) {
      const e = err as Error & { status?: number };
      console.error("[useTaskSync] Error cargando datos:", e.message);
      if (isInitial && gen === loadGenRef.current) {
        setLoadError(e.status ?? 0);
        loadedRef.current = true;
        setLoaded(true);
      }
      return false;
    }
  }, []);

  loadFromServerRef.current = loadFromServer;

  const flushTasksNow = useCallback(() => flushDomain(tasksDomain, CONFIGS.tasks), [flushDomain]);
  const flushChecklistsNow = useCallback(() => flushDomain(checklistsDomain, CONFIGS.checklists), [flushDomain]);
  const flushEventsNow = useCallback(() => flushDomain(eventsDomain, CONFIGS.events), [flushDomain]);

  useEffect(() => {
    // Invalida cualquier GET en vuelo del usuario anterior.
    loadGenRef.current += 1;
    if (!userId) {
      loadedRef.current = true;
      setLoaded(true);
      setRemoteTasks([]);
      setRemoteChecklists([]);
      setRemoteEvents([]);
      tasksDomain.current = emptyDomain<Task>();
      checklistsDomain.current = emptyDomain<Checklist>();
      eventsDomain.current = emptyDomain<AgendaEvent>();
      return;
    }
    loadedRef.current = false;
    setLoaded(false);
    setLoadError(null);
    setSyncError(null);
    loadFromServer(true);
  }, [userId, loadFromServer]);

  // Refresh al volver el foco a la pestaña.
  // Critico: el flush debe terminar ANTES del loadFromServer, sino el GET
  // puede traer el estado viejo del server y pisar cambios locales que
  // todavía no habían llegado.
  useEffect(() => {
    if (!userId) return;
    // Throttle + candado: visibilitychange y focus disparan juntos (y alt-tab
    // frecuente multiplica), generando ráfagas de flush+GET concurrentes que
    // abren ventanas de carrera. Un refresh cada 2s alcanza de sobra — los
    // cambios locales igual se persisten solos por el debounce de 600ms.
    let busy = false;
    let lastRun = 0;
    const onFocus = async () => {
      if (document.visibilityState !== "visible" || !loadedRef.current) return;
      if (busy || Date.now() - lastRun < 2000) return;
      busy = true;
      lastRun = Date.now();
      try {
        await Promise.all([flushTasksNow(), flushChecklistsNow(), flushEventsNow()]);
        await loadFromServer(false);
      } finally {
        busy = false;
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, loadFromServer, flushTasksNow, flushChecklistsNow, flushEventsNow]);

  // Flush al cerrar/recargar la pestaña — beacon no bloquea el unload.
  // Disparamos sendBeacon siempre que haya cambios sin confirmar (dirty),
  // no solo si hay un debounce pendiente: un POST en vuelo no garantiza
  // que el server lo procese si la pestaña se cierra en medio.
  useEffect(() => {
    if (!userId) return;
    const beacon = <T extends { id: string }>(ref: React.RefObject<DomainRefs<T>>, cfg: DomainConfig<T, any>) => {
      const d = ref.current;
      if (!d.dirty) return;
      if (d.debounce) {
        clearTimeout(d.debounce);
        d.debounce = null;
      }
      const body = JSON.stringify({ [cfg.field]: cfg.buildPayload(d.current) });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(cfg.endpoint, new Blob([body], { type: "application/json" }));
      }
    };
    const onBeforeUnload = () => {
      beacon(tasksDomain, CONFIGS.tasks);
      beacon(checklistsDomain, CONFIGS.checklists);
      beacon(eventsDomain, CONFIGS.events);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onBeforeUnload);
    };
  }, [userId]);

  // ─── Setters ──────────────────────────────────────────────────────────────
  // El callback de setState es PURO. El POST se agenda DESPUÉS para no
  // duplicarse en React strict mode.
  const makeSetter = useCallback(
    <T extends { id: string }>(
      ref: React.RefObject<DomainRefs<T>>,
      cfg: DomainConfig<T, any>,
      setState: React.Dispatch<React.SetStateAction<T[]>>
    ) =>
      (action: React.SetStateAction<T[]>) => {
        if (!userId) return;
        setState((prev) => {
          const next = typeof action === "function" ? (action as (p: T[]) => T[])(prev) : action;
          ref.current.current = next;
          return next;
        });
        ref.current.dirty = true;
        scheduleDomain(ref, cfg);
      },
    [userId, scheduleDomain]
  );

  const setTasks = useMemo(
    () => makeSetter(tasksDomain, CONFIGS.tasks, setRemoteTasks),
    [makeSetter]
  );
  const setChecklists = useMemo(
    () => makeSetter(checklistsDomain, CONFIGS.checklists, setRemoteChecklists),
    [makeSetter]
  );
  const setEvents = useMemo(
    () => makeSetter(eventsDomain, CONFIGS.events, setRemoteEvents),
    [makeSetter]
  );

  // Permite que la UI fuerce un reintento cuando syncError está visible.
  const retrySync = useCallback(() => {
    setSyncError(null);
    flushTasksNow();
    flushChecklistsNow();
    flushEventsNow();
  }, [flushTasksNow, flushChecklistsNow, flushEventsNow]);

  return {
    tasks: remoteTasks,
    setTasks,
    checklists: remoteChecklists,
    setChecklists,
    events: remoteEvents,
    setEvents,
    syncing: userId !== null && !loaded,
    loadError,
    syncError,
    retrySync,
  };
}
