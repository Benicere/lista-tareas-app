/**
 * TaskContext: orquestador de los hooks de dominio.
 *
 * Antes: archivo monolitico de 1500+ lineas con CRUD de tareas, checklists,
 * subtareas, filtros, historial, persistencia, todo entremezclado.
 *
 * Ahora: solo cablea los hooks. La logica vive en:
 *   features/tasks/useTasksOps.ts        - CRUD de tareas y subtareas
 *   features/checklists/useChecklists.ts - CRUD de checklists
 *   features/tasks/utils/*               - logica pura (filtrar, sort, stats)
 *   shared/hooks/useTaskSync.ts          - persistencia cloud (sin localStorage, ver bug #4)
 *   shared/lib/dates.ts                  - fechas
 *   shared/lib/downloadJson.ts           - export
 *
 * La API publica del context se mantiene EXACTA para no romper componentes.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";

import { useHashSection } from "../../shared/hooks/useHashSection";
import { useEventKinds, EventKindsApi } from "../../features/events/useEventKinds";
import { migrateLegacyKind } from "../../features/events/utils/eventKinds";
import { DEFAULT_SECTION, isSectionId } from "../sections";

// Tipos canonicos: ahora viven en features/*/types.ts
import {
  Task,
  SubTask,
  Priority,
  TaskFilters,
  TaskStats,
  ListType,
  ActiveList,
  TimeMode,
} from "../../features/tasks/types";
import {
  Checklist,
  ChecklistItem,
  ChecklistSubtask,
} from "../../features/checklists/types";
import { AgendaEvent, NewEventInput } from "../../features/events/types";
import { toDateKey, coerceDateKey } from "../../features/events/utils/eventTime";
import { repeatEveryOf } from "../../features/events/utils/eventRecurrence";
import { remindBeforeOf } from "../../features/events/utils/eventReminders";

// Logica pura
import { applyTaskFilters } from "../../features/tasks/utils/taskFilters";
import { computeTaskStats } from "../../features/tasks/utils/taskStats";
import { isTaskOverdue } from "../../features/tasks/utils/taskOverdue";
import { timeModeOf } from "../../features/tasks/utils/taskTimeGoal";
import { generateTaskId } from "../../features/tasks/utils/taskId";

// Hooks de dominio
import { useTasksOps } from "../../features/tasks/useTasksOps";
import { useChecklists } from "../../features/checklists/useChecklists";
import { useEventsOps } from "../../features/events/useEventsOps";
import { useHistory } from "../../features/history/useHistory";

// Shared
import { useTaskSync, SyncError } from "../../shared/hooks/useTaskSync";
import { useUserSettings } from "../../shared/hooks/useUserSettings";
import { useCategories } from "../../shared/hooks/useCategories";
import { downloadJson } from "../../shared/lib/downloadJson";
import { useAuth } from "../../features/auth/useAuth";

// Re-exports para no romper imports existentes en componentes
export type {
  Task,
  SubTask,
  Priority,
  TaskFilters,
  TaskStats,
  Checklist,
  ChecklistItem,
  ChecklistSubtask,
  AgendaEvent,
};

interface TaskContextProps {
  // ---------- estado ----------
  tasks: Task[];
  categories: string[];
  checklists: Checklist[];
  events: AgendaEvent[];
  darkMode: boolean;
  /** "+ al Analizador" también descarga el JSON del día. */
  analyzerDownload: boolean;
  toggleAnalyzerDownload: () => void;
  focusMode: boolean;
  activeSection: string;
  activeList: ActiveList;
  setActiveList: (list: ActiveList) => void;
  filters: TaskFilters;
  newTask: string;
  setNewTask: React.Dispatch<React.SetStateAction<string>>;
  editingTask: Task | null;
  setEditingTask: React.Dispatch<React.SetStateAction<Task | null>>;

  // ---------- API legacy de filtros (derivada de `filters`) ----------
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  sortBy: string | null;
  setSortBy: React.Dispatch<React.SetStateAction<string | null>>;
  sortDirection: "asc" | "desc";
  setSortDirection: (direction: "asc" | "desc") => void;
  filter: string;
  setFilter: React.Dispatch<React.SetStateAction<string>>;

  // ---------- tareas ----------
  addTask: (taskObj: {
    text: string;
    priority?: Priority;
    dueDate?: string | null;
    category?: string;
    notes?: string;
    estimatedTime?: number;
    timeMode?: TimeMode;
  }) => void;
  toggleTask: (id: string) => void;
  removeTask: (id: string) => void;
  clearCompletedTasks: () => void;
  markAllInList: () => void;
  unmarkAllInList: () => void;
  updateTask: (task: Task) => void;
  editTask: (
    id: string,
    field: keyof Task,
    value: string | boolean | Priority | SubTask[] | null
  ) => void;

  // tracking de tiempo
  startTimeTracking: (taskId: string) => void;
  stopTimeTracking: (taskId: string) => void;
  updateEstimatedTime: (taskId: string, time: number) => void;
  updateActualTime: (taskId: string, time: number) => void;
  toggleTimeMode: (taskId: string) => void;

  // filtros
  toggleFilter: (type: string, value: string) => void;
  toggleSortBy: (value: string) => void;
  clearFilters: () => void;
  getFilteredTasks: () => Task[];

  // categorias
  addCategory: (category: string) => void;
  removeCategory: (category: string) => void;
  renameCategory: (from: string, to: string) => void;

  // subtareas
  addSubTask: (taskId: string, text: string) => void;
  toggleSubTask: (taskId: string, subTaskId: string) => void;
  removeSubTask: (taskId: string, subTaskId: string) => void;
  updateSubTask: (taskId: string, subTaskId: string, text: string) => void;

  // UI
  toggleDarkMode: () => void;
  toggleFocusMode: () => void;
  setFocusMode: (value: boolean) => void;
  setActiveSection: (section: string) => void;
  toggleExpanded: (id: string) => void;
  toggleTaskPriority: (id: string) => void;

  // import/export
  importTasks: (tasks: Task[]) => void;
  exportTasks: () => void;
  importChecklists: (checklists: Checklist[]) => void;
  exportChecklists: () => void;
  importAllData: (data: { tasks: Task[]; checklists: Checklist[]; categories: string[]; events?: AgendaEvent[] }) => void;
  exportAllData: () => void;

  // stats
  getStats: () => TaskStats;
  isTaskOverdue: (task: Task) => boolean;

  // list management
  changeTaskListType: (taskId: string, newListType: ListType) => void;
  swapAllTasks: () => void;
  reorderTasks: (startIndex: number, endIndex: number) => void;
  toggleTaskFailed: (taskId: string) => void;

  // copy/paste
  copyTasks: (listType: ListType) => void;
  pasteTasks: (listType: ListType) => void;

  // checklists
  addChecklist: (checklist: Omit<Checklist, "id" | "createdAt" | "updatedAt">) => void;
  updateChecklist: (id: string, checklist: Partial<Checklist>) => void;
  removeChecklist: (id: string) => void;
  addChecklistItem: (checklistId: string, text: string) => void;
  updateChecklistItem: (checklistId: string, itemId: string, text: string) => void;
  toggleChecklistItem: (checklistId: string, itemId: string) => void;
  removeChecklistItem: (checklistId: string, itemId: string) => void;
  reorderChecklists: (startIndex: number, endIndex: number) => void;
  reorderChecklistItems: (checklistId: string, startIndex: number, endIndex: number) => void;
  addChecklistSubtask: (checklistId: string, itemId: string, text: string) => void;
  updateChecklistSubtask: (checklistId: string, itemId: string, subtaskId: string, text: string) => void;
  toggleChecklistSubtask: (checklistId: string, itemId: string, subtaskId: string) => void;
  removeChecklistSubtask: (checklistId: string, itemId: string, subtaskId: string) => void;
  toggleChecklistItemExpanded: (checklistId: string, itemId: string) => void;
  reorderChecklistSubtasks: (checklistId: string, itemId: string, startIndex: number, endIndex: number) => void;

  // agenda (eventos)
  /** Fecha enfocada de la agenda (yyyy-MM-dd). Define la semana visible. */
  agendaDate: string;
  setAgendaDate: (date: string) => void;
  /**
   * Los tipos de evento del usuario y su CRUD. Van entero y no desarmado en
   * diez entradas: la agenda se los pasa tal cual al editor de la leyenda, y
   * enumerarlos acá sería la misma lista escrita en tres lugares.
   */
  eventKinds: EventKindsApi;
  addEvent: (input: NewEventInput) => void;
  updateEvent: (id: string, updates: Partial<AgendaEvent>) => void;
  /** Prende/apaga la repetición sin borrar el evento. */
  toggleEventActive: (id: string) => void;
  removeEvent: (id: string) => void;

  // historial
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;

  // sync (errores visibles para que la UI los muestre)
  syncError: SyncError | null;
  retrySync: () => void;
}

const TaskContext = createContext<TaskContextProps | undefined>(undefined);

export const useTaskContext = (): TaskContextProps => {
  const ctx = useContext(TaskContext);
  if (!ctx) {
    throw new Error("useTaskContext debe ser utilizado dentro de un TaskProvider");
  }
  return ctx;
};

// Mapeo de claves de ordenamiento legacy -> claves canonicas
const SORT_ALIASES: Record<string, TaskFilters["sortBy"]> = {
  date: "fecha",
  priority: "prioridad",
  alphabetical: "alfabético",
  fecha: "fecha",
  prioridad: "prioridad",
  "alfabético": "alfabético",
  dueDate: "dueDate",
};

// ============================================================================
// PROVIDER
// ============================================================================

export const TaskProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();

  // ---------- estado persistido (cloud-only) ----------
  const userId = user?.id ?? null;
  const { tasks, setTasks, checklists, setChecklists, events, setEvents, syncing, loadError, syncError, retrySync } = useTaskSync(userId);
  const { settings, update: updateSettings } = useUserSettings(userId);
  const { categories, addCategory: addCategoryRemote, removeCategory: removeCategoryRemote, renameCategory: renameCategoryRemote } = useCategories(userId);
  // Los tipos de evento NO pasan por useTaskSync: son pocas filas, se tocan de
  // a una y no hay un array entero que mandar. El diff sync existe para el caso
  // contrario (ver features/events/useEventKinds.ts).
  const eventKinds = useEventKinds(userId);

  const darkMode = settings.darkMode;
  const analyzerDownload = settings.analyzerDownload;

  // Si el servidor devuelve 401 la sesión expiró — forzar logout
  useEffect(() => {
    if (loadError === 401) logout();
  }, [loadError, logout]);

  // Sincronizar clase 'dark' en <html> para que los tokens CSS respondan
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  // ---------- estado en memoria ----------
  const [newTask, setNewTask] = useState<string>("");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskClipboard, setTaskClipboard] = useState<Task[]>([]);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  // La seccion abierta vive en el hash de la URL (#agenda), no en memoria: un
  // F5 estando en la Agenda devolvia a Tareas. De paso anda Atras/Adelante del
  // navegador y se puede marcar un link directo a una seccion.
  const [activeSection, setActiveSection] = useHashSection(DEFAULT_SECTION, isSectionId);
  const [activeList, setActiveList] = useState<ActiveList>("hoy");
  // Fecha enfocada de la agenda. Vive acá (y no en AgendaSection) para que
  // "ver en la agenda" desde Sumar Evento pueda saltar a la semana del evento.
  const [agendaDate, setAgendaDate] = useState<string>(() => toDateKey(new Date()));


  const [filters, setFilters] = useState<TaskFilters>({
    status: "todas",
    category: null,
    priority: null,
    searchTerm: "",
    sortBy: null,
    sortDirection: "desc",
  });

  // ---------- HISTORIAL (undo/redo) ----------
  // Solo guardamos tasks y checklists. Las categorías viven en el server y
  // su CRUD es directo — no tiene sentido "deshacer" el alta de una categoría
  // desde acá (rompería la consistencia con el backend).
  //
  // Los snapshots son POST-mutación (ver useHistory): saveToHistory solo marca
  // un push pendiente, y el effect de abajo lo concreta cuando el nuevo estado
  // ya está renderizado. Así history[index] siempre es el estado actual y
  // undo/redo no saltan estados.
  const historyApi = useHistory<{ tasks: Task[]; checklists: Checklist[] }>();
  const pendingHistoryPushRef = useRef(false);

  const saveToHistory = useCallback(() => {
    if (!historyApi.isRestoring.current) pendingHistoryPushRef.current = true;
    // historyApi.isRestoring es un ref (identidad estable): saveToHistory no
    // cambia nunca, lo que mantiene estable a tasksOps y al value del Provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset al cambiar de usuario (no heredar historial de otra sesión).
  useEffect(() => {
    historyApi.reset();
    pendingHistoryPushRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Snapshot base al terminar la carga + push tras cada mutación.
  useEffect(() => {
    if (syncing) return;
    if (historyApi.isEmpty()) {
      pendingHistoryPushRef.current = false;
      historyApi.push({ tasks: [...tasks], checklists: [...checklists] });
      return;
    }
    if (!pendingHistoryPushRef.current) return;
    pendingHistoryPushRef.current = false;
    historyApi.push({ tasks: [...tasks], checklists: [...checklists] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, checklists, syncing]);

  const undo = useCallback((): void => {
    const snapshot = historyApi.undo();
    if (!snapshot) return;
    setTasks([...snapshot.tasks]);
    setChecklists([...snapshot.checklists]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setTasks, setChecklists]);

  const redo = useCallback((): void => {
    const snapshot = historyApi.redo();
    if (!snapshot) return;
    setTasks([...snapshot.tasks]);
    setChecklists([...snapshot.checklists]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setTasks, setChecklists]);

  // ---------- HOOKS DE DOMINIO ----------
  const tasksOpsRaw = useTasksOps(setTasks, saveToHistory);
  // Igual que checklistOps: useTasksOps retorna un objeto nuevo cada render,
  // pero sus únicas dependencias reales son [setTasks, saveToHistory] (ambas
  // estables). Sin esto, el useMemo del value se invalidaba en CADA render y
  // la memoización del Provider era puramente decorativa.
  const tasksOps = useMemo(
    () => tasksOpsRaw,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setTasks, saveToHistory]
  );
  // useEventsOps ya devuelve un objeto memoizado sobre [setEvents] (estable),
  // asi que no hace falta re-estabilizarlo como checklistOps.
  const eventsOps = useEventsOps(setEvents);

  const checklistOpsRaw = useChecklists(checklists, setChecklists);
  // useChecklists retorna un objeto nuevo cada render (sus métodos son inline).
  // Lo estabilizamos acá: sus únicas dependencias reales son [checklists,
  // setChecklists] (ver su doc), así que el objeto solo cambia cuando cambian.
  // Sin esto, el useMemo del `value` del Provider se invalidaría siempre.
  const checklistOps = useMemo(
    () => checklistOpsRaw,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checklists, setChecklists]
  );

  // Nota de memoización (C3): los handlers inline van envueltos en useCallback
  // para que el objeto `value` del Provider (memoizado más abajo) mantenga
  // identidad estable entre renders y no re-renderice a todos los consumidores
  // por cambios que no les afectan. Los handlers que vienen de los hooks
  // (tasksOps.*, checklistOps.*, setTasks/setChecklists) ya son estables.

  // addTask necesita acceso al fallbackList (la lista activa de UI)
  const addTask = useCallback((input: Parameters<TaskContextProps["addTask"]>[0]) => {
    const fallback: ListType = activeList === "checklists" ? "hoy" : (activeList as ListType);
    tasksOps.addTask(input, fallback);
    setNewTask("");
  }, [activeList, tasksOps]);

  const reorderTasks = useCallback((startIndex: number, endIndex: number) =>
    tasksOps.reorderTasks(activeList === "checklists" ? "hoy" : (activeList as ListType), startIndex, endIndex),
    [activeList, tasksOps]);

  const markAllInList = useCallback(() =>
    tasksOps.markAllInList(activeList === "checklists" ? "hoy" : (activeList as ListType)),
    [activeList, tasksOps]);

  const unmarkAllInList = useCallback(() =>
    tasksOps.unmarkAllInList(activeList === "checklists" ? "hoy" : (activeList as ListType)),
    [activeList, tasksOps]);

  // ---------- CATEGORIAS ----------
  const addCategory = useCallback((category: string): void => {
    addCategoryRemote(category);
  }, [addCategoryRemote]);

  const removeCategory = useCallback((category: string): void => {
    removeCategoryRemote(category);
    setTasks((prev) =>
      prev.map((t) => (t.category === category ? { ...t, category: "" } : t))
    );
  }, [removeCategoryRemote, setTasks]);

  // Renombrar propaga el nuevo nombre a las tasks en memoria (optimista); el
  // server hace lo mismo en la DB. Resuelve el problema de category-como-TEXT
  // sin migrar el schema (ver AUDITORIA.md / ARQUITECTURA.md).
  const renameCategory = useCallback((from: string, to: string): void => {
    const t = to.trim();
    if (!from || !t || from === t) return;
    renameCategoryRemote(from, t);
    setTasks((prev) =>
      prev.map((task) => (task.category === from ? { ...task, category: t } : task))
    );
  }, [renameCategoryRemote, setTasks]);

  // ---------- COPY/PASTE ----------
  const copyTasks = useCallback((listType: ListType): void => {
    setTaskClipboard(tasks.filter((t) => t.listType === listType));
  }, [tasks]);

  const pasteTasks = useCallback((listType: ListType): void => {
    if (taskClipboard.length === 0) return;
    const pasted = taskClipboard.map((t) => ({
      ...t,
      id: generateTaskId(),
      listType,
      completed: false,
      failed: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
    }));
    setTasks((prev) => [...prev, ...pasted]);
  }, [taskClipboard, setTasks]);

  // ---------- IMPORT / EXPORT ----------
  // Regeneramos IDs al importar: si el usuario importa un backup propio, los
  // IDs colisionarían con los que ya tiene y el upsert (onConflict:id) pisaría
  // las tareas existentes en vez de agregar copias. IDs nuevos = import seguro.
  //
  // Las tareas importadas caen en la LISTA ACTIVA (donde estás parado), no en
  // la que diga el archivo: el import de tareas es "traer esto a esta lista".
  // El restore completo (importAllData) sí respeta el listType del backup.
  const importTasks = useCallback((imported: Task[]): void => {
    const target: ListType = activeList === "checklists" ? "hoy" : (activeList as ListType);
    setTasks((prev) => [
      ...prev,
      // `timeMode` se normaliza por el mismo motivo que `repeat`/`active` en los
      // eventos: un backup anterior al switch no lo trae, y degradar a "limit"
      // deja la tarea con el significado que tenía cuando se exportó.
      ...imported.map((t) => ({ ...t, id: generateTaskId(), listType: target, timeMode: timeModeOf(t) })),
    ]);
    saveToHistory();
  }, [setTasks, activeList, saveToHistory]);

  const exportTasks = useCallback((): void => downloadJson(tasks, "tasks.json"), [tasks]);

  const importChecklists = useCallback((imported: Checklist[]): void => {
    setChecklists((prev) => [...prev, ...imported.map((c) => ({ ...c, id: generateTaskId() }))]);
    saveToHistory();
  }, [setChecklists, saveToHistory]);

  const exportChecklists = useCallback((): void => downloadJson(checklists, "checklists.json"), [checklists]);

  // `events` es opcional: los backups anteriores a la agenda no lo traen y
  // tienen que seguir restaurando igual.
  const importAllData = useCallback((data: {
    tasks: Task[];
    checklists: Checklist[];
    categories: string[];
    events?: AgendaEvent[];
  }): void => {
    setTasks((prev) => [...prev, ...(data.tasks || []).map((t) => ({ ...t, id: generateTaskId(), timeMode: timeModeOf(t) }))]);
    setChecklists((prev) => [...prev, ...(data.checklists || []).map((c) => ({ ...c, id: generateTaskId() }))]);
    // La fecha se sanea acá además de en eventToPayload: si entrara mal, el
    // evento quedaría invisible en la agenda (una fecha mal formada no matchea
    // ninguna columna) y el usuario no tendría forma de corregirlo desde la UI.
    setEvents((prev) => [
      ...prev,
      // `repeat`/`active` se normalizan por el mismo motivo que la fecha: un
      // backup anterior a la repetición no los trae, y un `active: undefined`
      // dejaría el evento fuera de la agenda sin forma de prenderlo.
      ...(data.events || []).map((e) => ({
        ...e,
        id: generateTaskId(),
        date: coerceDateKey(e.date),
        repeat: e.repeat === "weekly" ? ("weekly" as const) : ("none" as const),
        repeatEvery: repeatEveryOf(e),
        repeatUntil: typeof e.repeatUntil === "string" ? e.repeatUntil : "",
        active: e.active !== false,
        remindBefore: remindBeforeOf(e),
        // Un backup anterior al 2026-09-21 trae el `kind` del enum viejo
        // ("fijo", "puntual"). Restaurarlo crudo no rompe el sync, pero el
        // evento pierde su tipo: se dibuja con el primero del usuario y queda
        // indistinguible del resto. Se traduce por NOMBRE al tipo equivalente.
        kind: migrateLegacyKind(e.kind, eventKinds.kinds),
      })),
    ]);
    (data.categories || []).forEach((c) => addCategoryRemote(c));
    saveToHistory();
  }, [setTasks, setChecklists, setEvents, addCategoryRemote, saveToHistory, eventKinds.kinds]);

  const exportAllData = useCallback((): void => {
    const filename = `lista-tareas-backup-${new Date().toISOString().split("T")[0]}.json`;
    downloadJson(
      { tasks, checklists, categories, events, exportDate: new Date().toISOString(), version: "1.1" },
      filename
    );
  }, [tasks, checklists, categories, events]);

  // ---------- FILTROS ----------
  const getFilteredTasks = useCallback((): Task[] => applyTaskFilters(tasks, filters, activeList), [tasks, filters, activeList]);

  const toggleFilter = useCallback((type: string, value: string): void => {
    setFilters((prev) => {
      // "todas" es la etiqueta de UI para "sin filtro": mapea a null en
      // category/priority. Antes se guardaba el literal "todas" y el filtro
      // buscaba tareas con categoría/prioridad === "todas" → lista vacía.
      if (value === "todas") {
        if (type === "status") return { ...prev, status: "todas" };
        if (type === "category") return { ...prev, category: null };
        if (type === "priority") return { ...prev, priority: null };
      }
      // Toggle: si ya esta seleccionado, deseleccionar
      if (prev[type as keyof TaskFilters] === value) {
        if (type === "status") return { ...prev, status: "todas" };
        if (type === "category") return { ...prev, category: null };
        if (type === "priority") return { ...prev, priority: null };
      }
      if (type === "status") return { ...prev, status: value as TaskFilters["status"] };
      if (type === "category") return { ...prev, category: value };
      if (type === "priority") return { ...prev, priority: value as Priority };
      return prev;
    });
  }, []);

  const toggleSortBy = useCallback((value: string): void => {
    if (value === "sin-ordenar") {
      setFilters((prev) => ({ ...prev, sortBy: null, sortDirection: "desc" }));
      return;
    }
    const canonical = SORT_ALIASES[value] ?? null;
    setFilters((prev) => {
      const sameKey = prev.sortBy === canonical;
      const nextDir: "asc" | "desc" = sameKey
        ? prev.sortDirection === "asc"
          ? "desc"
          : "asc"
        : prev.sortDirection;
      return { ...prev, sortBy: canonical, sortDirection: nextDir };
    });
  }, []);

  const clearFilters = useCallback((): void => {
    setFilters({
      status: "todas",
      category: null,
      priority: null,
      searchTerm: "",
      sortBy: null,
      sortDirection: "desc",
    });
  }, []);

  // ---------- API LEGACY (derivada de `filters`) ----------
  const searchTerm = filters.searchTerm;
  const setSearchTerm = useCallback((term: string): void =>
    setFilters((prev) => ({ ...prev, searchTerm: term })), []);

  const sortBy = filters.sortBy;
  const setSortBy = useCallback<React.Dispatch<React.SetStateAction<string | null>>>((value) =>
    setFilters((prev) => ({
      ...prev,
      sortBy: (typeof value === "function"
        ? (value as (prev: string | null) => string | null)(prev.sortBy)
        : value) as TaskFilters["sortBy"],
    })), []);

  const sortDirection = filters.sortDirection;
  const setSortDirection = useCallback((dir: "asc" | "desc"): void =>
    setFilters((prev) => ({ ...prev, sortDirection: dir })), []);

  const filter: string = (() => {
    if (filters.status !== "todas") return filters.status;
    if (filters.category) return `category:${filters.category}`;
    if (filters.priority) return `priority:${filters.priority}`;
    return "todas";
  })();

  const setFilter = useCallback<React.Dispatch<React.SetStateAction<string>>>((value) => {
    // Resolvemos value contra el estado actual de filters (no contra `filter`
    // derivado, para no capturarlo como dependencia y reconstruir el callback).
    setFilters((prev) => {
      const prevFilter =
        prev.status !== "todas" ? prev.status
        : prev.category ? `category:${prev.category}`
        : prev.priority ? `priority:${prev.priority}`
        : "todas";
      const next = typeof value === "function" ? (value as (p: string) => string)(prevFilter) : value;
      if (next === "all" || next === "todas") return { ...prev, status: "todas", category: null, priority: null };
      if (next === "completed" || next === "completadas") return { ...prev, status: "completadas" };
      if (next === "pending" || next === "pendientes") return { ...prev, status: "pendientes" };
      if (next.startsWith("category:")) return { ...prev, category: next.replace("category:", "") };
      if (next.startsWith("priority:")) return { ...prev, priority: next.replace("priority:", "") as Priority };
      return prev;
    });
  }, []);

  // ---------- UI TOGGLES ----------
  const toggleDarkMode = useCallback((): void => updateSettings({ darkMode: !darkMode }), [updateSettings, darkMode]);
  const toggleFocusMode = useCallback((): void => setFocusMode((v) => !v), []);
  const toggleAnalyzerDownload = useCallback(
    (): void => updateSettings({ analyzerDownload: !analyzerDownload }),
    [updateSettings, analyzerDownload]
  );

  // ---------- STATS ----------
  const getStats = useCallback((): TaskStats => computeTaskStats(tasks), [tasks]);

  // ============================================================================
  // VALOR DEL CONTEXT
  // ============================================================================

  // Memoizamos el value (C3): solo cambia de identidad cuando cambia alguna de
  // sus dependencias reales, evitando re-render de TODOS los consumidores cuando
  // el Provider re-renderiza por algo que no afecta lo que consumen. Los métodos
  // de tasksOps son estables (vienen del hook); los handlers locales se
  // estabilizaron con useCallback arriba.
  const value = useMemo<TaskContextProps>(() => ({
    // estado
    tasks,
    categories,
    checklists,
    events,
    darkMode,
    analyzerDownload,
    toggleAnalyzerDownload,
    focusMode,
    activeSection,
    activeList,
    setActiveList,
    filters,
    newTask,
    setNewTask,
    editingTask,
    setEditingTask,

    // filtros legacy
    searchTerm,
    setSearchTerm,
    sortBy,
    setSortBy,
    sortDirection,
    setSortDirection,
    filter,
    setFilter,

    // tareas
    addTask,
    toggleTask: tasksOps.toggleTask,
    removeTask: tasksOps.removeTask,
    clearCompletedTasks: tasksOps.clearCompletedTasks,
    markAllInList,
    unmarkAllInList,
    updateTask: tasksOps.updateTask,
    editTask: tasksOps.editTask,
    toggleExpanded: tasksOps.toggleExpanded,
    toggleTaskPriority: tasksOps.toggleTaskPriority,
    toggleTaskFailed: tasksOps.toggleTaskFailed,
    changeTaskListType: tasksOps.changeTaskListType,
    swapAllTasks: tasksOps.swapAllTasks,
    reorderTasks,

    // tracking de tiempo
    startTimeTracking: tasksOps.startTimeTracking,
    stopTimeTracking: tasksOps.stopTimeTracking,
    updateEstimatedTime: tasksOps.updateEstimatedTime,
    updateActualTime: tasksOps.updateActualTime,
    toggleTimeMode: tasksOps.toggleTimeMode,

    // filtros
    toggleFilter,
    toggleSortBy,
    clearFilters,
    getFilteredTasks,

    // categorias
    addCategory,
    removeCategory,
    renameCategory,

    // subtareas
    addSubTask: tasksOps.addSubTask,
    toggleSubTask: tasksOps.toggleSubTask,
    removeSubTask: tasksOps.removeSubTask,
    updateSubTask: tasksOps.updateSubTask,

    // UI
    toggleDarkMode,
    toggleFocusMode,
    setFocusMode,
    setActiveSection,

    // import/export
    importTasks,
    exportTasks,
    importChecklists,
    exportChecklists,
    importAllData,
    exportAllData,

    // stats
    getStats,
    isTaskOverdue,

    // copy/paste
    copyTasks,
    pasteTasks,

    // checklists (delegado por completo a useChecklists)
    ...checklistOps,

    // agenda (eventos)
    agendaDate,
    setAgendaDate,
    eventKinds,
    addEvent: eventsOps.addEvent,
    updateEvent: eventsOps.updateEvent,
    toggleEventActive: eventsOps.toggleEventActive,
    removeEvent: eventsOps.removeEvent,

    // historial
    undo,
    redo,
    canUndo: historyApi.canUndo,
    canRedo: historyApi.canRedo,

    // sync
    syncError,
    retrySync,
  }), [
    tasks, categories, checklists, events, eventsOps, agendaDate, eventKinds, darkMode, analyzerDownload, toggleAnalyzerDownload, focusMode, activeSection, activeList,
    filters, newTask, editingTask, searchTerm, sortBy, sortDirection, filter,
    addTask, markAllInList, unmarkAllInList, reorderTasks, tasksOps,
    toggleFilter, toggleSortBy, clearFilters, getFilteredTasks,
    addCategory, removeCategory, renameCategory, toggleDarkMode, toggleFocusMode,
    importTasks, exportTasks, importChecklists, exportChecklists, importAllData, exportAllData,
    getStats, copyTasks, pasteTasks, checklistOps, undo, redo,
    historyApi.canUndo, historyApi.canRedo,
    syncError, retrySync,
    setActiveList, setSearchTerm, setSortBy, setSortDirection, setFilter, setFocusMode, setActiveSection,
  ]);

  return (
    <TaskContext.Provider value={value}>
      {children}
    </TaskContext.Provider>
  );
};
