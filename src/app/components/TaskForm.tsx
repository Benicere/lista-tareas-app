import React, { useState, useEffect, useRef } from "react";
import { useTaskContext } from "../context/TaskContext";
import { TIME_UNIT_MINUTES } from "../../features/tasks/utils/taskTimeGoal";
import { FaTrash, FaPlus, FaSave } from "react-icons/fa";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { es } from "date-fns/locale";

const TaskForm: React.FC = () => {
  const {
    addTask, editingTask, setEditingTask, updateTask,
    categories, addCategory, removeCategory, renameCategory, activeList,
  } = useTaskContext();

  // Edición inline de categorías (doble-click para renombrar)
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editedCatName, setEditedCatName] = useState("");

  const saveCatRename = () => {
    if (editingCat && editedCatName.trim()) renameCategory(editingCat, editedCatName);
    setEditingCat(null);
  };

  const [task, setTask]           = useState("");
  const [priority, setPriority]   = useState<"baja" | "media" | "alta" | "critica">("media");
  const [dueDate, setDueDate]     = useState("");
  const [category, setCategory]   = useState("");
  const [notes, setNotes]         = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [listType, setListType]   = useState<"hoy"|"mañana"|"1"|"2"|"3"|"4"|"5"|"6"|"7">(
    activeList === "checklists" ? "hoy" : activeList
  );
  const [estimatedTime, setEstimatedTime]   = useState(0);
  const [noTimeTracking, setNoTimeTracking] = useState(true);

  const inputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setTask(""); setPriority("media"); setDueDate(""); setCategory(""); setNotes("");
    setListType(activeList === "checklists" ? "hoy" : activeList);
    setEstimatedTime(0); setNoTimeTracking(true);
  };

  useEffect(() => {
    if (editingTask) {
      setTask(editingTask.text);
      setPriority(editingTask.priority || "media");
      setDueDate(editingTask.dueDate || "");
      setCategory(editingTask.category || "");
      setNotes(editingTask.notes || "");
      setListType(editingTask.listType || "hoy");
      setEstimatedTime(editingTask.estimatedTime || 0);
      setNoTimeTracking((editingTask.estimatedTime || 0) === 0);
      setIsEditing(true);
    } else {
      setTask(""); setPriority("media"); setDueDate(""); setCategory(""); setNotes("");
      setListType(activeList === "checklists" ? "hoy" : activeList);
      setIsEditing(false);
    }
  }, [editingTask, activeList]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!task.trim()) return;
    const obj = {
      text: task, priority,
      dueDate: dueDate || null,
      // Categoría vacía se guarda como "" (no el literal "Sin categoría"):
      // esa es la representación interna en toda la app; "Sin categoría" es solo
      // la etiqueta de UI del <option value="">. Ver AUDITORIA.md §U2.
      category: category || "",
      notes: notes || "",
      listType,
      estimatedTime: noTimeTracking ? 0 : estimatedTime,
    };
    if (isEditing && editingTask) { updateTask({ ...editingTask, ...obj }); setEditingTask(null); }
    else addTask(obj);
    resetForm();
    inputRef.current?.focus();
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    addCategory(newCategory); setNewCategory("");
  };

  const selectedDateObj = dueDate ? (() => {
    const [d, m, y] = dueDate.split("/");
    return new Date(+y, +m - 1, +d);
  })() : null;

  return (
    <div className="q-card p-6">
      <h2 className="q-h2 mb-6" style={{ color: "var(--text-primary)" }}>
        {isEditing ? "Editar tarea" : "Nueva tarea"}
      </h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Tarea */}
        <div>
          <label htmlFor="task" className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Tarea *</label>
          <input id="task" type="text" ref={inputRef} required
            value={task} onChange={e => setTask(e.target.value)}
            placeholder="¿Qué necesitás hacer?"
            className="q-input"
            style={{ fontFamily: "var(--font-serif)", fontSize: 17 }}
          />
        </div>

        {/* Lista */}
        <div>
          <label htmlFor="listType" className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Lista</label>
          <select id="listType" value={listType}
            onChange={e => setListType(e.target.value as typeof listType)}
            className="q-input">
            <option value="hoy">Hoy</option>
            <option value="mañana">Mañana</option>
            {(["1","2","3","4","5","6","7"] as const).map(n => (
              <option key={n} value={n}>Lista {n}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Prioridad */}
          <div>
            <label htmlFor="priority" className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Prioridad</label>
            <select id="priority" value={priority}
              onChange={e => setPriority(e.target.value as typeof priority)}
              className="q-input">
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica</option>
            </select>
          </div>

          {/* Tiempo */}
          <div>
            <label className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Tiempo</label>
            <label className="flex items-center gap-2 mb-2 cursor-pointer">
              <input type="checkbox" checked={noTimeTracking}
                onChange={e => { setNoTimeTracking(e.target.checked); if (e.target.checked) setEstimatedTime(0); }}
              />
              <span className="q-label" style={{ color: "var(--text-secondary)" }}>Sin control de tiempo</span>
            </label>
            {!noTimeTracking && (
              <input type="number" value={estimatedTime} min={TIME_UNIT_MINUTES} max="480" step={TIME_UNIT_MINUTES}
                onChange={e => setEstimatedTime(parseInt(e.target.value) || 0)}
                placeholder="Minutos (ej: 30)"
                className="q-input"
              />
            )}
          </div>

          {/* Fecha límite */}
          <div>
            <label className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Fecha límite</label>
            <DatePicker
              selected={selectedDateObj}
              onChange={(date: Date | null) => setDueDate(date
                ? `${String(date.getDate()).padStart(2,"0")}/${String(date.getMonth()+1).padStart(2,"0")}/${date.getFullYear()}`
                : "")}
              dateFormat="dd/MM/yyyy"
              placeholderText="Seleccionar fecha"
              locale={es}
              isClearable
              todayButton="Hoy"
              className="q-input"
              wrapperClassName="w-full"
            />
          </div>

          {/* Categoría */}
          <div>
            <label htmlFor="category" className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Categoría</label>
            <select id="category" value={category} onChange={e => setCategory(e.target.value)} className="q-input appearance-none">
              <option value="">Sin categoría</option>
              {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </div>
        </div>

        {/* Notas */}
        <div>
          <label htmlFor="notes" className="q-label block mb-1.5" style={{ color: "var(--text-secondary)" }}>Notas</label>
          <textarea id="notes" value={notes} onChange={e => setNotes(e.target.value)}
            rows={3} placeholder="Detalles adicionales..."
            className="q-input resize-none"
          />
        </div>

        {/* Botones */}
        <div className="flex flex-col sm:flex-row gap-3 sm:justify-end pt-2">
          {isEditing && (
            <button type="button"
              onClick={() => { setEditingTask(null); resetForm(); }}
              className="px-5 py-2.5 rounded-xl text-sm font-medium transition-colors border-none cursor-pointer"
              style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}>
              Cancelar
            </button>
          )}
          <button type="submit"
            className="px-5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 border-none cursor-pointer"
            style={{ background: "var(--accent)", color: "#fff" }}>
            {isEditing ? <><FaSave size={13} /> Guardar cambios</> : <><FaPlus size={13} /> Añadir tarea</>}
          </button>
        </div>
      </form>

      {/* Gestionar categorías */}
      <div className="mt-8 pt-6" style={{ borderTop: "1px solid var(--border-default)" }}>
        <h3 className="q-label-bold mb-4" style={{ color: "var(--text-primary)" }}>Gestionar categorías</h3>
        <form onSubmit={handleAddCategory} className="flex gap-2 mb-4">
          <input type="text" value={newCategory} onChange={e => setNewCategory(e.target.value)}
            placeholder="Nueva categoría..." className="q-input flex-1" />
          <button type="submit"
            className="px-4 py-2 rounded-xl flex items-center gap-1.5 text-sm border-none cursor-pointer"
            style={{ background: "var(--accent)", color: "#fff" }}>
            <FaPlus size={11} /> Añadir
          </button>
        </form>
        <p className="q-meta mb-2">Doble click en una categoría para renombrarla.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {categories.map(cat => (
            <div key={cat} className="q-item">
              {editingCat === cat ? (
                <input
                  type="text"
                  value={editedCatName}
                  autoFocus
                  onChange={e => setEditedCatName(e.target.value)}
                  onBlur={saveCatRename}
                  onKeyDown={e => {
                    if (e.key === "Enter") saveCatRename();
                    else if (e.key === "Escape") setEditingCat(null);
                  }}
                  className="q-input flex-1 text-sm py-0.5"
                />
              ) : (
                <span
                  className="q-label cursor-pointer"
                  style={{ color: "var(--text-primary)" }}
                  onDoubleClick={() => { setEditingCat(cat); setEditedCatName(cat); }}
                  title="Doble click para renombrar"
                >
                  {cat}
                </span>
              )}
              <button type="button" onClick={() => removeCategory(cat)}
                className="border-none cursor-pointer bg-transparent p-1 transition-colors"
                style={{ color: "var(--text-muted)" }}
                onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
                onMouseLeave={e => (e.currentTarget.style.color = "var(--text-muted)")}>
                <FaTrash size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default TaskForm;
