import React, { useState, useRef } from "react";
import { useTaskContext } from "../context/TaskContext";
import { FaCheck, FaChevronDown, FaTrash, FaPlus } from "react-icons/fa";
import { Task as TaskType, SubTask } from "../context/TaskContext";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { formatDateVerbose, getDueDateStatus as getDueDateStatusUtil } from "../../features/tasks/utils/taskDisplay";
import { formatTaskDate } from "../../shared/lib/dates";
import { generateTaskId } from "../../features/tasks/utils/taskId";
import { es } from "date-fns/locale";
import { TaskTimePanel } from "../../features/tasks/components/TaskTimePanel";
import { InlineActualTime } from "../../features/tasks/components/InlineActualTime";
import { timeScoreOf, TIME_SCORE_COLOR, TIME_SCORE_LABEL } from "../../features/tasks/utils/taskTimeGoal";

interface TaskProps { task: TaskType; }

const PRIORITY_COLOR: Record<string, string> = {
  critica: "var(--priority-critica)",
  alta:    "var(--priority-alta)",
  media:   "var(--priority-media)",
  baja:    "var(--priority-baja)",
};

const PRIORITY_LABEL: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };

export const Task: React.FC<TaskProps> = ({ task }) => {
  const {
    toggleTask, removeTask, updateTask, focusMode,
    toggleTaskPriority, changeTaskListType, toggleTaskFailed,
    updateEstimatedTime, updateActualTime, toggleTimeMode, categories,
  } = useTaskContext();

  const [isExpanded, setIsExpanded]               = useState(task.expanded || false);
  const [newSubtask, setNewSubtask]               = useState("");
  const [isEditingTitle, setIsEditingTitle]       = useState(false);
  const [editedTitle, setEditedTitle]             = useState(task.text);
  const [editingSubtaskId, setEditingSubtaskId]   = useState<string | null>(null);
  const [editedSubtaskText, setEditedSubtaskText] = useState("");
  const [isEditingDueDate, setIsEditingDueDate]   = useState(false);
  const [selectedDate, setSelectedDate]           = useState<Date | null>(null);
  const [isEditingNotes, setIsEditingNotes]       = useState(false);
  const [editedNotes, setEditedNotes]             = useState(task.notes || "");

  const titleInputRef       = useRef<HTMLInputElement>(null);
  const subtaskInputRef     = useRef<HTMLInputElement>(null);
  const editSubtaskInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef       = useRef<HTMLTextAreaElement>(null);

  const completedSubtasks = task.subtasks.filter(st => st.completed).length;
  const subtasksProgress  = task.subtasks.length > 0
    ? Math.round((completedSubtasks / task.subtasks.length) * 100) : 0;

  const dueDateStatus = getDueDateStatusUtil(task.dueDate, false);
  const isOverdue     = !task.completed && dueDateStatus?.text === "Vencido";

  // ─── Handlers ──────────────────────────────────────────────────────────────
  const handleTitleSave = () => {
    if (editedTitle.trim()) updateTask({ ...task, text: editedTitle.trim() });
    setIsEditingTitle(false);
  };

  const handleSubtaskSave = (id: string) => {
    if (editedSubtaskText.trim())
      updateTask({ ...task, subtasks: task.subtasks.map((st: SubTask) =>
        st.id === id ? { ...st, text: editedSubtaskText.trim() } : st) });
    setEditingSubtaskId(null);
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    updateTask({ ...task, subtasks: [...(task.subtasks || []),
      { id: generateTaskId("subtask"), text: newSubtask, completed: false }] });
    setNewSubtask("");
    subtaskInputRef.current?.focus();
  };

  const handleDateChange = (date: Date | null) => {
    updateTask({ ...task, dueDate: date ? formatTaskDate(date) : null });
    setIsEditingDueDate(false);
  };

  const handleDueDateEdit = () => {
    if (task.dueDate) {
      const [d, m, y] = task.dueDate.split("/");
      setSelectedDate(new Date(+y, +m - 1, +d));
    } else setSelectedDate(null);
    setIsEditingDueDate(true);
  };

  // Cuanto del objetivo cumpliste. Solo existe en modo "target" y se pinta
  // recien al tildar: antes de eso el numero todavia esta subiendo y el rojo
  // estaria acusando de algo que no pasó.
  const score = task.completed && !task.failed ? timeScoreOf(task) : null;

  // ─── Container style via tokens ─────────────────────────────────────────────
  const containerStyle: React.CSSProperties = task.failed
    ? { background: "color-mix(in srgb, var(--priority-alta) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--priority-alta) 25%, transparent)" }
    : score
    ? {
        background: `color-mix(in srgb, ${TIME_SCORE_COLOR[score.level]} 8%, var(--surface-muted))`,
        border: `1px solid color-mix(in srgb, ${TIME_SCORE_COLOR[score.level]} 35%, transparent)`,
        opacity: 0.85,
      }
    : task.completed
    ? { background: "var(--surface-muted)", border: "1px solid var(--border-default)", opacity: 0.7 }
    : { background: "var(--surface-card)", border: "1px solid var(--border-default)" };

  return (
    <div className="flex flex-col p-4 rounded-xl mb-2 transition-all duration-150" style={containerStyle}>
      {/* ─── Fila principal ─────────────────────────────────────────────────── */}
      <div className="flex items-start gap-3">
        {/* Check */}
        <button
          onClick={() => toggleTask(task.id)}
          className={`q-check mt-0.5 flex-shrink-0 ${task.completed ? "q-check-done" : ""}`}
          aria-label={task.completed ? "Desmarcar" : "Completar"}
        >
          {task.completed && "✓"}
        </button>

        {/* Título + meta */}
        <div className="flex-1 min-w-0">
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={editedTitle}
              onChange={e => setEditedTitle(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={e => {
                if (e.key === "Enter") handleTitleSave();
                else if (e.key === "Escape") { setIsEditingTitle(false); setEditedTitle(task.text); }
              }}
              className="q-input"
              autoFocus
            />
          ) : (
            <span
              onDoubleClick={() => { setIsEditingTitle(true); setEditedTitle(task.text); setTimeout(() => titleInputRef.current?.focus(), 0); }}
              className="q-title block cursor-pointer break-words"
              style={{
                color: task.completed || task.failed ? "var(--text-muted)" : "var(--text-primary)",
                textDecoration: task.completed || task.failed ? "line-through" : "none",
              }}
            >
              {task.text}
            </span>
          )}

          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            {/* Prioridad */}
            <button onClick={() => toggleTaskPriority(task.id)}
              className="q-chip"
              style={{ color: PRIORITY_COLOR[task.priority] }}>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PRIORITY_COLOR[task.priority] }} />
              {PRIORITY_LABEL[task.priority]}
            </button>

            {/* Fecha */}
            {isEditingDueDate ? (
              <DatePicker
                selected={selectedDate}
                onChange={handleDateChange}
                onBlur={() => setIsEditingDueDate(false)}
                dateFormat="dd/MM/yyyy"
                placeholderText="Fecha"
                locale={es}
                isClearable
                todayButton="Hoy"
                autoFocus
                className="q-input w-32 text-xs py-0.5 px-2"
              />
            ) : (
              <button onClick={handleDueDateEdit}
                className="q-chip"
                style={{ color: isOverdue ? "var(--priority-alta)" : "var(--text-muted)", fontWeight: isOverdue ? 600 : 500 }}>
                {task.dueDate || "Sin fecha"}{isOverdue && " ⚠"}
              </button>
            )}

            {/* Categoría */}
            <select
              value={task.category || ""}
              onChange={e => updateTask({ ...task, category: e.target.value })}
              className="q-chip appearance-none cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <option value="">Sin categoría</option>
              {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>

            {/* Lista */}
            <button onClick={() => changeTaskListType(task.id, task.listType === "hoy" ? "mañana" : "hoy")}
              className="q-chip" title="Cambiar lista">
              {task.listType === "hoy" ? "Hoy" : task.listType === "mañana" ? "Mañana" : `Lista ${task.listType}`}
            </button>

            {/* Cuanto del objetivo cumpliste — el numero que va a las stats. */}
            {score && (
              <span
                className="q-chip"
                style={{
                  color: TIME_SCORE_COLOR[score.level],
                  background: `color-mix(in srgb, ${TIME_SCORE_COLOR[score.level]} 12%, transparent)`,
                  fontWeight: 600,
                }}
                title={`${task.actualTime || 0} de ${task.estimatedTime} min — cuenta ${score.quarters}`}
              >
                {TIME_SCORE_LABEL[score.level]} · {score.quarters}
              </span>
            )}
          </div>
        </div>

        {/* Acciones */}
        <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
          {/* Minutos hechos — inline, sin expandir (solo si hay tiempo estimado) */}
          {!focusMode && (
            <InlineActualTime task={task} updateActualTime={updateActualTime} />
          )}
          <button
            onClick={() => toggleTaskFailed(task.id)}
            className="q-chip"
            style={{ color: task.failed ? "var(--priority-alta)" : "var(--text-muted)", background: task.failed ? "color-mix(in srgb, var(--priority-alta) 12%, transparent)" : undefined }}
            title={task.failed ? "Desmarcar fallida" : "Marcar como fallida"}>
            {task.failed ? "Fallida" : "Fallar"}
          </button>
          <button onClick={() => setIsExpanded(!isExpanded)} className="q-icon-btn" aria-label="Expandir">
            <FaChevronDown size={11} className={`transition-transform ${isExpanded ? "rotate-180" : ""}`} />
          </button>
          <button onClick={() => removeTask(task.id)} className="q-icon-btn" aria-label="Eliminar"
            onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
            onMouseLeave={e => (e.currentTarget.style.color = "")}>
            <FaTrash size={11} />
          </button>
        </div>
      </div>

      {/* ─── Panel expandido ────────────────────────────────────────────────── */}
      {isExpanded && (
        <div className="q-panel ml-8 space-y-4">

          {/* Notas */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="q-eyebrow">Notas</p>
              {!isEditingNotes && (
                <button
                  onClick={() => { setIsEditingNotes(true); setEditedNotes(task.notes || ""); setTimeout(() => notesInputRef.current?.focus(), 0); }}
                  className="q-chip text-xs">
                  {task.notes ? "Editar" : "Agregar"}
                </button>
              )}
            </div>
            {isEditingNotes ? (
              <div className="space-y-2">
                <textarea
                  ref={notesInputRef}
                  value={editedNotes}
                  onChange={e => setEditedNotes(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && e.ctrlKey) { updateTask({ ...task, notes: editedNotes.trim() }); setIsEditingNotes(false); }
                    else if (e.key === "Escape") { setIsEditingNotes(false); setEditedNotes(task.notes || ""); }
                  }}
                  rows={3} placeholder="Agregar notas..."
                  className="q-input resize-none"
                />
                <div className="flex gap-2">
                  <button onClick={() => { updateTask({ ...task, notes: editedNotes.trim() }); setIsEditingNotes(false); }}
                    className="px-3 py-1 rounded-lg text-xs border-none cursor-pointer"
                    style={{ background: "var(--accent)", color: "#fff" }}>Guardar</button>
                  <button onClick={() => { setIsEditingNotes(false); setEditedNotes(task.notes || ""); }}
                    className="q-chip text-xs">Cancelar</button>
                </div>
                <p className="q-meta">Ctrl+Enter para guardar</p>
              </div>
            ) : task.notes ? (
              <p className="q-body p-3 rounded-xl" style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}>
                {task.notes}
              </p>
            ) : (
              <p className="q-meta italic">Sin notas</p>
            )}
          </div>

          {/* Fecha completa */}
          {task.dueDate && (
            <div>
              <p className="q-eyebrow mb-1">Fecha límite</p>
              <p className="q-label" style={{ color: isOverdue ? "var(--priority-alta)" : "var(--text-secondary)" }}>
                {formatDateVerbose(task.dueDate)}
              </p>
            </div>
          )}

          {/* Subtareas */}
          <div>
            <p className="q-eyebrow mb-2">Subtareas</p>
            {task.subtasks?.length > 0 && (
              <>
                <ul className="space-y-1.5 mb-3">
                  {task.subtasks.map((subtask: SubTask) => (
                    <li key={subtask.id} className="flex items-center gap-2 p-2 rounded-lg transition-colors"
                      style={{ borderRadius: 8 }}
                      onMouseEnter={e => (e.currentTarget.style.background = "var(--surface-muted)")}
                      onMouseLeave={e => (e.currentTarget.style.background = "")}>
                      <button
                        onClick={() => updateTask({ ...task, subtasks: task.subtasks.map((st: SubTask) =>
                          st.id === subtask.id ? { ...st, completed: !st.completed } : st) })}
                        className="w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors"
                        style={subtask.completed
                          ? { background: "var(--state-done)", borderColor: "var(--state-done)", color: "#fff" }
                          : { borderColor: "var(--border-dashed)" }}>
                        {subtask.completed && <FaCheck size={9} />}
                      </button>
                      {editingSubtaskId === subtask.id ? (
                        <input
                          ref={editSubtaskInputRef}
                          type="text"
                          value={editedSubtaskText}
                          onChange={e => setEditedSubtaskText(e.target.value)}
                          onBlur={() => handleSubtaskSave(subtask.id)}
                          onKeyDown={e => {
                            if (e.key === "Enter") handleSubtaskSave(subtask.id);
                            else if (e.key === "Escape") setEditingSubtaskId(null);
                          }}
                          className="q-input flex-1 text-sm py-0.5"
                          autoFocus
                        />
                      ) : (
                        <span
                          onDoubleClick={() => { setEditingSubtaskId(subtask.id); setEditedSubtaskText(subtask.text); }}
                          className="flex-1 text-sm cursor-pointer"
                          style={{ color: subtask.completed ? "var(--text-muted)" : "var(--text-secondary)",
                                   textDecoration: subtask.completed ? "line-through" : "none" }}>
                          {subtask.text}
                        </span>
                      )}
                      <button
                        onClick={() => updateTask({ ...task, subtasks: task.subtasks.filter((st: SubTask) => st.id !== subtask.id) })}
                        className="q-icon-btn w-6 h-6"
                        onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
                        onMouseLeave={e => (e.currentTarget.style.color = "")}>
                        <FaTrash size={10} />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="mb-3">
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: "var(--surface-muted)" }}>
                    <div className="h-full rounded-full" style={{ width: `${subtasksProgress}%`, background: "var(--state-done)" }} />
                  </div>
                  <p className="q-meta mt-1">{completedSubtasks} de {task.subtasks.length} · {subtasksProgress}%</p>
                </div>
              </>
            )}
            <form onSubmit={handleAddSubtask} className="flex gap-2">
              <input
                ref={subtaskInputRef}
                type="text"
                value={newSubtask}
                onChange={e => setNewSubtask(e.target.value)}
                placeholder="Nueva subtarea..."
                className="q-input flex-1 text-sm"
              />
              <button type="submit" className="px-3 py-1.5 rounded-xl border-none cursor-pointer"
                style={{ background: "var(--accent)", color: "#fff" }}>
                <FaPlus size={11} />
              </button>
            </form>
          </div>

          {/* Tiempo */}
          {!focusMode && (
            <TaskTimePanel
              task={task}
              darkMode={false}
              updateEstimatedTime={updateEstimatedTime}
              updateActualTime={updateActualTime}
              toggleTimeMode={toggleTimeMode}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default Task;
