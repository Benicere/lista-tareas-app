import React, { useState, useEffect, useRef } from "react";
import { useTaskContext } from "../context/TaskContext";
import Task from "./Task";
import ChecklistList from "./ChecklistList";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { format } from "date-fns";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { Task as TaskType } from "../context/TaskContext";
import { FaExchangeAlt, FaCopy, FaPaste, FaCheckDouble, FaRegCircle } from "react-icons/fa";
import { useListNames, ListIndex } from "../../shared/hooks/useListNames";
import { useAuth } from "../../features/auth/useAuth";

const TaskList: React.FC = () => {
  const {
    searchTerm, filters,
    activeList, setActiveList,
    getFilteredTasks, swapAllTasks,
    reorderTasks, copyTasks, pasteTasks, updateTask,
    markAllInList, unmarkAllInList,
  } = useTaskContext();

  const { user } = useAuth();
  const { listNames, updateListName } = useListNames(user?.id ?? null);

  const [selectedGlobalDate, setSelectedGlobalDate] = useState<Date | null>(null);
  const [isEditingGlobalDate, setIsEditingGlobalDate] = useState(false);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => { setIsClient(true); }, []);

  const filteredTasks = getFilteredTasks();
  const activeIsNumeric = /^[1-7]$/.test(activeList);
  const activeLabel = activeIsNumeric
    ? (listNames[activeList as ListIndex] ?? activeList)
    : activeList === "hoy" ? "Hoy" : activeList === "mañana" ? "Mañana" : "Checklists";

  // Con cualquier filtro activo, los índices del drag son sobre la lista
  // FILTRADA pero reorderTasks opera sobre la lista completa del bucket:
  // moverías la tarea equivocada. Solo se permite reordenar viendo todo.
  const hasActiveFilters =
    !!filters.sortBy ||
    filters.status !== "todas" ||
    !!filters.category ||
    !!filters.priority ||
    !!searchTerm.trim();

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination || hasActiveFilters) return;
    reorderTasks(result.source.index, result.destination.index);
  };

  const handleGlobalDate = (date: Date | null) => {
    setSelectedGlobalDate(date);
    const formatted = date ? format(date, "dd/MM/yyyy") : null;
    getFilteredTasks().forEach(task => updateTask({ ...task, dueDate: formatted }));
    setIsEditingGlobalDate(false);
  };

  if (!isClient) return (
    <div className="animate-pulse space-y-3">
      {[1,2,3].map(i => (
        <div key={i} className="h-12 rounded-xl" style={{ background: "var(--surface-muted)" }} />
      ))}
    </div>
  );

  return (
    <div className="mb-6">
      {/* ─── Bucket Bar ─────────────────────────────────────────────────────── */}
      <div className="mb-6">
        <div className="q-card-float flex items-center gap-2 flex-wrap p-3.5">
          <BucketPill id="hoy" label="Hoy" activeList={activeList} setActiveList={setActiveList} />
          <button onClick={swapAllTasks} title="Intercambiar Hoy ↔ Mañana" className="q-icon-btn w-7 h-7">
            <FaExchangeAlt size={11} />
          </button>
          <BucketPill id="mañana" label="Mañana" activeList={activeList} setActiveList={setActiveList} />

          <div className="w-px h-5" style={{ background: "var(--border-default)" }} />

          {(["1","2","3","4","5","6","7"] as const).map(n => (
            <SlotBtn
              key={n}
              id={n}
              label={listNames[n] ?? n}
              activeList={activeList}
              setActiveList={setActiveList}
              onRename={(name) => updateListName(n, name)}
            />
          ))}

          <div className="w-px h-5" style={{ background: "var(--border-default)" }} />

          {/* Date picker global */}
          {isEditingGlobalDate ? (
            <DatePicker
              selected={selectedGlobalDate}
              onChange={handleGlobalDate}
              onBlur={() => setIsEditingGlobalDate(false)}
              dateFormat="dd/MM/yyyy"
              isClearable
              placeholderText="dd/mm/aaaa"
              autoFocus
              className="q-input w-32 text-xs py-1.5 px-2.5 font-mono"
            />
          ) : (
            <button onClick={() => setIsEditingGlobalDate(true)}
              title="Fecha para todas las tareas visibles"
              className="q-slot q-slot-inactive text-[11px]"
              style={{ fontFamily: "var(--font-mono)", minWidth: 96 }}>
              {selectedGlobalDate ? format(selectedGlobalDate, "dd/MM/yy") : "dd/mm/aaaa ▾"}
            </button>
          )}

          {activeList !== "checklists" && (
            <>
              <button onClick={markAllInList}
                title={`Marcar todas como completadas en ${activeLabel}`}
                className="q-icon-btn w-7 h-7">
                <FaCheckDouble size={11} />
              </button>
              <button onClick={unmarkAllInList}
                title={`Desmarcar todas en ${activeLabel}`}
                className="q-icon-btn w-7 h-7">
                <FaRegCircle size={11} />
              </button>
            </>
          )}

          <div className="flex-1" />
          <BucketPill id="checklists" label="Checklists" activeList={activeList} setActiveList={setActiveList} />
        </div>

        <div className="flex items-center justify-between mt-2 px-1">
          <span className="q-eyebrow">
            {activeList === "checklists" ? "Listas con progreso" : "Tocá un lugar para filtrar"}
          </span>
          {activeList !== "checklists" && (
            <div className="flex items-center gap-1">
              <button onClick={() => copyTasks(activeList as "hoy"|"mañana"|"1"|"2"|"3"|"4"|"5"|"6"|"7")}
                className="q-icon-btn gap-1.5 px-3 text-xs !rounded-sm !w-auto" title={`Copiar tareas de ${activeLabel}`}>
                <FaCopy size={10} /> Copiar
              </button>
              <button onClick={() => pasteTasks(activeList as "hoy"|"mañana"|"1"|"2"|"3"|"4"|"5"|"6"|"7")}
                className="q-icon-btn gap-1.5 px-3 text-xs !rounded-sm !w-auto" title={`Pegar tareas en ${activeLabel}`}>
                <FaPaste size={10} /> Pegar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ─── Section Header ──────────────────────────────────────────────────── */}
      <div className="mb-6">
        <h1 className="q-h1" style={{ color: "var(--text-primary)" }}>{activeLabel}</h1>
        <p className="q-meta mt-1">
          {activeList === "hoy" && new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
          {activeList === "mañana" && new Date(Date.now() + 86400000).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
          {activeList === "checklists" && "Listas con progreso"}
          {activeIsNumeric && (listNames[activeList as ListIndex] !== activeList ? listNames[activeList as ListIndex] : `Lista ${activeList}`)}
          {filteredTasks.length > 0 && activeList !== "checklists" && (
            <> · <span style={{ color: "var(--text-primary)" }}>
              {filteredTasks.length} tarea{filteredTasks.length !== 1 ? "s" : ""}
            </span></>
          )}
        </p>
        {searchTerm && (
          <p className="q-meta mt-1">
            Buscando: <span style={{ color: "var(--text-primary)" }}>&#34;{searchTerm}&#34;</span>
          </p>
        )}
      </div>

      {/* ─── Contenido ───────────────────────────────────────────────────────── */}
      {activeList === "checklists" ? (
        <ChecklistList />
      ) : filteredTasks.length === 0 ? (
        <EmptyState searchTerm={searchTerm} status={filters.status} />
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="taskList">
            {(provided) => (
              <div {...provided.droppableProps} ref={provided.innerRef}>
                {filteredTasks.map((task: TaskType, index: number) => (
                  <Draggable key={task.id} draggableId={task.id} index={index}>
                    {(provided) => (
                      <div ref={provided.innerRef} {...provided.draggableProps} {...provided.dragHandleProps}>
                        <Task task={task} />
                      </div>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      )}
    </div>
  );
};

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function BucketPill({ id, label, activeList, setActiveList }: {
  id: string; label: string;
  activeList: string;
  setActiveList: (id: string) => void;
}) {
  return (
    <button onClick={() => setActiveList(id)}
      className={`q-pill ${activeList === id ? "q-pill-active" : "q-pill-inactive"}`}>
      {label}
    </button>
  );
}

function SlotBtn({ id, label, activeList, setActiveList, onRename }: {
  id: "1"|"2"|"3"|"4"|"5"|"6"|"7";
  label: string;
  activeList: string;
  setActiveList: (id: string) => void;
  onRename: (name: string) => void;
}) {
  const isActive = activeList === id;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(label);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sincronizar draft si el nombre remoto cambia (ej: primera carga)
  useEffect(() => { if (!editing) setDraft(label); }, [label, editing]);

  const startEdit = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setDraft(label);
    setEditing(true);
    setTimeout(() => { inputRef.current?.select(); }, 0);
  };

  const commit = () => {
    setEditing(false);
    onRename(draft);
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { setDraft(label); setEditing(false); }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={handleKey}
        maxLength={20}
        className="q-slot q-slot-active text-center outline-none"
        style={{ minWidth: 36, width: Math.max(36, draft.length * 8 + 16) }}
      />
    );
  }

  return (
    <button
      onClick={(e) => isActive ? startEdit(e) : setActiveList(id)}
      onDoubleClick={startEdit}
      title={isActive ? `Tocá de nuevo para renombrar "Lista ${id}"` : `Lista ${id}${label !== id ? ` (${label})` : ""}`}
      className={`q-slot ${isActive ? "q-slot-active" : "q-slot-inactive"}`}
      style={{ maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
    >
      {label}
    </button>
  );
}

const EmptyState: React.FC<{ searchTerm: string; status: string }> = ({ searchTerm, status }) => {
  const msg = searchTerm
    ? `Sin resultados para "${searchTerm}"`
    : status === "completadas" ? "No hay tareas completadas"
    : status === "pendientes"  ? "No hay tareas pendientes"
    : "Todo hecho.";
  const sub = searchTerm ? "Probá con otro término" : status === "todas" ? "Agregá una nueva tarea para empezar" : "";

  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-14 h-14 rounded-full flex items-center justify-center mb-5"
        style={{ background: "var(--surface-muted)" }}>
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"
          style={{ color: "var(--border-dashed)" }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
      </div>
      <h2 className="q-h2 mb-2" style={{ color: "var(--text-primary)" }}>{msg}</h2>
      {sub && <p className="q-body" style={{ color: "var(--text-muted)" }}>{sub}</p>}
    </div>
  );
};

export default TaskList;
