import React, { useState } from "react";
import { useTaskContext } from "../context/TaskContext";
import { Checklist as ChecklistType } from "../context/TaskContext";
import { FaPlus, FaTrash, FaEdit, FaChevronDown, FaChevronRight, FaCheck, FaGripVertical } from "react-icons/fa";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import ImportExportButtons from "./ImportExportButtons";

const ChecklistList: React.FC = () => {
  const { checklists, addChecklist, removeChecklist, updateChecklist, reorderChecklists } = useTaskContext();

  const [isCreating, setIsCreating]                     = useState(false);
  const [newTitle, setNewTitle]                         = useState("");
  const [newDescription, setNewDescription]             = useState("");
  const [expandedChecklist, setExpandedChecklist]       = useState<string | null>(null);
  const [editingChecklist, setEditingChecklist]         = useState<string | null>(null);
  const [editingTitle, setEditingTitle]                 = useState("");
  const [editingDescription, setEditingDescription]     = useState("");

  const handleCreate = () => {
    if (!newTitle.trim()) return;
    addChecklist({
      title: newTitle.trim(),
      description: newDescription.trim() || undefined,
      items: [],
      color: "var(--accent)",
    });
    setNewTitle(""); setNewDescription(""); setIsCreating(false);
  };

  const handleCreateKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleCreate();
    else if (e.key === "Escape") { setIsCreating(false); setNewTitle(""); setNewDescription(""); }
  };

  const toggleExpanded = (id: string) => setExpandedChecklist(expandedChecklist === id ? null : id);

  const getCompletion = (cl: ChecklistType) =>
    cl.items.length === 0 ? 0 : Math.round((cl.items.filter(i => i.completed).length / cl.items.length) * 100);

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    if (result.source.droppableId === "checklists" && result.destination.droppableId === "checklists") {
      reorderChecklists(result.source.index, result.destination.index);
    }
  };

  const startEdit = (cl: ChecklistType) => {
    setEditingChecklist(cl.id);
    setEditingTitle(cl.title);
    setEditingDescription(cl.description || "");
  };

  const saveEdit = () => {
    if (editingChecklist && editingTitle.trim()) {
      updateChecklist(editingChecklist, {
        title: editingTitle.trim(),
        description: editingDescription.trim() || undefined,
      });
    }
    setEditingChecklist(null); setEditingTitle(""); setEditingDescription("");
  };

  const cancelEdit = () => { setEditingChecklist(null); setEditingTitle(""); setEditingDescription(""); };

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") saveEdit();
    else if (e.key === "Escape") cancelEdit();
  };

  return (
    <div className="space-y-4">
      {/* Crear nueva checklist */}
      <div className="mb-6">
        {!isCreating ? (
          <button onClick={() => setIsCreating(true)} className="q-pill q-pill-inactive gap-2">
            <FaPlus size={11} /> Nueva Checklist
          </button>
        ) : (
          <div className="q-card p-4 space-y-3" style={{ borderStyle: "dashed", borderColor: "var(--accent)" }}>
            <input
              type="text"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              onKeyDown={handleCreateKeyDown}
              placeholder="Título de la checklist..."
              className="q-input"
              autoFocus
            />
            <input
              type="text"
              value={newDescription}
              onChange={e => setNewDescription(e.target.value)}
              onKeyDown={handleCreateKeyDown}
              placeholder="Descripción (opcional)..."
              className="q-input"
            />
            <div className="flex gap-2">
              <button onClick={handleCreate}
                className="px-4 py-1.5 rounded-lg text-sm border-none cursor-pointer"
                style={{ background: "var(--accent)", color: "#fff" }}>
                Crear
              </button>
              <button onClick={() => { setIsCreating(false); setNewTitle(""); setNewDescription(""); }}
                className="q-chip">
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Import/Export */}
      <div className="mb-6">
        <ImportExportButtons type="checklists" />
      </div>

      {/* Lista de checklists */}
      {checklists.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4"
            style={{ background: "var(--surface-muted)" }}>
            <FaPlus style={{ color: "var(--border-dashed)" }} />
          </div>
          <h2 className="q-h2 mb-1">{isCreating ? "Completá el formulario" : "Sin checklists"}</h2>
          <p className="q-body" style={{ color: "var(--text-muted)" }}>Creá una checklist para empezar</p>
        </div>
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="checklists">
            {(provided) => (
              <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-3">
                {checklists.map((checklist, index) => (
                  <Draggable key={checklist.id} draggableId={checklist.id} index={index}>
                    {(provided) => (
                      <div ref={provided.innerRef} {...provided.draggableProps} className="q-card">
                        {/* Header */}
                        <div className="p-4 cursor-pointer" onClick={() => toggleExpanded(checklist.id)}>
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 flex-grow min-w-0">
                              {/* Drag handle */}
                              <div {...provided.dragHandleProps} title="Arrastrar para reordenar"
                                className="q-icon-btn cursor-grab flex-shrink-0">
                                <FaGripVertical size={12} />
                              </div>

                              {/* Expand button */}
                              <button
                                onClick={(e) => { e.stopPropagation(); toggleExpanded(checklist.id); }}
                                className="q-icon-btn flex-shrink-0">
                                {expandedChecklist === checklist.id
                                  ? <FaChevronDown size={11} />
                                  : <FaChevronRight size={11} />}
                              </button>

                              {/* Title + description */}
                              <div className="flex-grow min-w-0">
                                {editingChecklist === checklist.id ? (
                                  <div className="space-y-2" onClick={e => e.stopPropagation()}>
                                    <input
                                      type="text"
                                      value={editingTitle}
                                      onChange={e => setEditingTitle(e.target.value)}
                                      onKeyDown={handleEditKeyDown}
                                      className="q-input"
                                      placeholder="Título..."
                                      autoFocus
                                    />
                                    <input
                                      type="text"
                                      value={editingDescription}
                                      onChange={e => setEditingDescription(e.target.value)}
                                      onKeyDown={handleEditKeyDown}
                                      className="q-input text-sm"
                                      placeholder="Descripción..."
                                    />
                                    <div className="flex gap-2">
                                      <button onClick={saveEdit}
                                        className="px-3 py-1 rounded-lg text-xs border-none cursor-pointer"
                                        style={{ background: "var(--accent)", color: "#fff" }}>
                                        Guardar
                                      </button>
                                      <button onClick={cancelEdit} className="q-chip text-xs">Cancelar</button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <h3 className="q-title">{checklist.title}</h3>
                                    {checklist.description && (
                                      <p className="q-meta mt-0.5">{checklist.description}</p>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Acciones */}
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="q-meta">
                                {checklist.items.length > 0
                                  ? `${checklist.items.filter(i => i.completed).length}/${checklist.items.length} · ${getCompletion(checklist)}%`
                                  : "0 items"}
                              </span>
                              <button
                                onClick={(e) => { e.stopPropagation(); startEdit(checklist); }}
                                className="q-icon-btn" title="Editar">
                                <FaEdit size={11} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (confirm("¿Eliminar esta checklist?")) removeChecklist(checklist.id);
                                }}
                                className="q-icon-btn" title="Eliminar"
                                onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
                                onMouseLeave={e => (e.currentTarget.style.color = "")}>
                                <FaTrash size={11} />
                              </button>
                            </div>
                          </div>

                          {/* Progress bar */}
                          {checklist.items.length > 0 && (
                            <div className="h-1 rounded-full overflow-hidden mt-3"
                              style={{ background: "var(--surface-muted)" }}>
                              <div className="h-full rounded-full transition-all"
                                style={{ width: `${getCompletion(checklist)}%`, background: "var(--accent)" }} />
                            </div>
                          )}
                        </div>

                        {/* Contenido expandido */}
                        {expandedChecklist === checklist.id && (
                          <div className="p-4" style={{ borderTop: "1px solid var(--border-default)" }}>
                            <ChecklistDetail checklist={checklist} />
                          </div>
                        )}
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

// ─── Detalle de una checklist (items + subtasks) ──────────────────────────────
const ChecklistDetail: React.FC<{ checklist: ChecklistType }> = ({ checklist }) => {
  const {
    addChecklistItem, updateChecklistItem, toggleChecklistItem, removeChecklistItem,
    reorderChecklistItems, addChecklistSubtask, updateChecklistSubtask,
    toggleChecklistSubtask, removeChecklistSubtask, toggleChecklistItemExpanded,
    reorderChecklistSubtasks,
  } = useTaskContext();

  const [newItemText, setNewItemText]                 = useState("");
  const [editingItemId, setEditingItemId]             = useState<string | null>(null);
  const [editingText, setEditingText]                 = useState("");
  const [newSubtaskText, setNewSubtaskText]           = useState<Record<string, string>>({});
  const [editingSubtaskId, setEditingSubtaskId]       = useState<string | null>(null);
  const [editingSubtaskText, setEditingSubtaskText]   = useState("");

  const handleAddItem = () => {
    if (!newItemText.trim()) return;
    addChecklistItem(checklist.id, newItemText.trim());
    setNewItemText("");
  };

  const saveEdit = () => {
    if (editingItemId && editingText.trim()) {
      updateChecklistItem(checklist.id, editingItemId, editingText.trim());
    }
    setEditingItemId(null); setEditingText("");
  };

  const handleItemDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    if (result.source.droppableId === `checklist-${checklist.id}` &&
        result.destination.droppableId === `checklist-${checklist.id}`) {
      reorderChecklistItems(checklist.id, result.source.index, result.destination.index);
    }
  };

  const handleAddSubtask = (itemId: string) => {
    const text = newSubtaskText[itemId];
    if (!text?.trim()) return;
    addChecklistSubtask(checklist.id, itemId, text.trim());
    setNewSubtaskText(prev => ({ ...prev, [itemId]: "" }));
  };

  const saveSubtaskEdit = (itemId: string) => {
    if (editingSubtaskId && editingSubtaskText.trim()) {
      updateChecklistSubtask(checklist.id, itemId, editingSubtaskId, editingSubtaskText.trim());
    }
    setEditingSubtaskId(null); setEditingSubtaskText("");
  };

  const handleSubtaskDragEnd = (result: DropResult, itemId: string) => {
    if (!result.destination) return;
    if (result.source.droppableId === `subtasks-${itemId}` &&
        result.destination.droppableId === `subtasks-${itemId}`) {
      reorderChecklistSubtasks(checklist.id, itemId, result.source.index, result.destination.index);
    }
  };

  return (
    <div className="space-y-3">
      {/* Agregar item */}
      <div className="flex gap-2">
        <input
          type="text"
          value={newItemText}
          onChange={e => setNewItemText(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") handleAddItem(); }}
          placeholder="Agregar nuevo item..."
          className="q-input flex-grow"
        />
        <button onClick={handleAddItem}
          className="px-4 rounded-xl border-none cursor-pointer flex items-center"
          style={{ background: "var(--accent)", color: "#fff" }}>
          <FaPlus size={11} />
        </button>
      </div>

      {/* Items */}
      <DragDropContext onDragEnd={handleItemDragEnd}>
        <Droppable droppableId={`checklist-${checklist.id}`}>
          {(provided) => (
            <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2">
              {checklist.items.map((item, index) => (
                <div key={item.id} className="space-y-2">
                  <Draggable key={item.id} draggableId={item.id} index={index}>
                    {(provided) => (
                      <div ref={provided.innerRef} {...provided.draggableProps}
                        className="flex items-center gap-2 p-2 rounded-lg"
                        style={{ background: "var(--surface-muted)" }}>
                        {/* Drag handle */}
                        <div {...provided.dragHandleProps} title="Arrastrar" className="q-icon-btn cursor-grab w-6 h-6 flex-shrink-0">
                          <FaGripVertical size={10} />
                        </div>

                        {/* Check */}
                        <button
                          onClick={() => toggleChecklistItem(checklist.id, item.id)}
                          className={`q-check flex-shrink-0 ${item.completed ? "q-check-done" : ""}`}
                          style={{ width: 18, height: 18 }}>
                          {item.completed && <FaCheck size={9} />}
                        </button>

                        {editingItemId === item.id ? (
                          <div className="flex-grow flex gap-1">
                            <input
                              type="text"
                              value={editingText}
                              onChange={e => setEditingText(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === "Enter") saveEdit();
                                if (e.key === "Escape") { setEditingItemId(null); setEditingText(""); }
                              }}
                              className="q-input text-sm py-1"
                              autoFocus
                            />
                            <button onClick={saveEdit}
                              className="px-2 rounded-lg text-xs border-none cursor-pointer"
                              style={{ background: "var(--accent)", color: "#fff" }}>✓</button>
                            <button onClick={() => { setEditingItemId(null); setEditingText(""); }}
                              className="q-chip text-xs">✕</button>
                          </div>
                        ) : (
                          <>
                            <span className="flex-grow text-sm"
                              style={{
                                color: item.completed ? "var(--text-muted)" : "var(--text-primary)",
                                textDecoration: item.completed ? "line-through" : "none",
                              }}>
                              {item.text}
                            </span>
                            <div className="flex gap-0.5 flex-shrink-0">
                              <button onClick={() => toggleChecklistItemExpanded(checklist.id, item.id)}
                                className="q-icon-btn w-6 h-6"
                                title={item.expanded ? "Contraer" : "Expandir"}>
                                {item.expanded ? <FaChevronDown size={9} /> : <FaChevronRight size={9} />}
                              </button>
                              <button onClick={() => { setEditingItemId(item.id); setEditingText(item.text); }}
                                className="q-icon-btn w-6 h-6" title="Editar">
                                <FaEdit size={9} />
                              </button>
                              <button onClick={() => removeChecklistItem(checklist.id, item.id)}
                                className="q-icon-btn w-6 h-6" title="Eliminar"
                                onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
                                onMouseLeave={e => (e.currentTarget.style.color = "")}>
                                <FaTrash size={9} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </Draggable>

                  {/* Subtareas del item */}
                  {item.expanded && (
                    <div className="ml-8 space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newSubtaskText[item.id] || ""}
                          onChange={e => setNewSubtaskText(prev => ({ ...prev, [item.id]: e.target.value }))}
                          onKeyDown={e => { if (e.key === "Enter") handleAddSubtask(item.id); }}
                          placeholder="Agregar subtarea..."
                          className="q-input flex-grow text-sm"
                        />
                        <button onClick={() => handleAddSubtask(item.id)}
                          className="px-3 rounded-xl border-none cursor-pointer text-xs"
                          style={{ background: "var(--accent)", color: "#fff" }}>
                          <FaPlus size={10} />
                        </button>
                      </div>

                      {item.subtasks && item.subtasks.length > 0 && (
                        <DragDropContext onDragEnd={(result) => handleSubtaskDragEnd(result, item.id)}>
                          <Droppable droppableId={`subtasks-${item.id}`}>
                            {(provided) => (
                              <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-1">
                                {(item.subtasks || []).map((subtask, subIdx) => (
                                  <Draggable key={subtask.id} draggableId={subtask.id} index={subIdx}>
                                    {(provided) => (
                                      <div ref={provided.innerRef} {...provided.draggableProps}
                                        className="flex items-center gap-2 p-1.5 rounded-lg text-sm"
                                        style={{ background: "var(--surface-card)", border: "1px solid var(--border-default)" }}>
                                        <div {...provided.dragHandleProps} className="q-icon-btn cursor-grab w-5 h-5 flex-shrink-0">
                                          <FaGripVertical size={8} />
                                        </div>
                                        <button
                                          onClick={() => toggleChecklistSubtask(checklist.id, item.id, subtask.id)}
                                          className={`q-check flex-shrink-0 ${subtask.completed ? "q-check-done" : ""}`}
                                          style={{ width: 14, height: 14 }}>
                                          {subtask.completed && <FaCheck size={7} />}
                                        </button>

                                        {editingSubtaskId === subtask.id ? (
                                          <div className="flex-grow flex gap-1">
                                            <input
                                              type="text"
                                              value={editingSubtaskText}
                                              onChange={e => setEditingSubtaskText(e.target.value)}
                                              onKeyDown={e => {
                                                if (e.key === "Enter") saveSubtaskEdit(item.id);
                                                if (e.key === "Escape") { setEditingSubtaskId(null); setEditingSubtaskText(""); }
                                              }}
                                              className="q-input text-xs py-1"
                                              autoFocus
                                            />
                                            <button onClick={() => saveSubtaskEdit(item.id)}
                                              className="px-1.5 rounded text-xs border-none cursor-pointer"
                                              style={{ background: "var(--accent)", color: "#fff" }}>✓</button>
                                            <button onClick={() => { setEditingSubtaskId(null); setEditingSubtaskText(""); }}
                                              className="q-chip text-xs">✕</button>
                                          </div>
                                        ) : (
                                          <>
                                            <span className="flex-grow"
                                              style={{
                                                color: subtask.completed ? "var(--text-muted)" : "var(--text-primary)",
                                                textDecoration: subtask.completed ? "line-through" : "none",
                                              }}>
                                              {subtask.text}
                                            </span>
                                            <div className="flex gap-0.5 flex-shrink-0">
                                              <button onClick={() => { setEditingSubtaskId(subtask.id); setEditingSubtaskText(subtask.text); }}
                                                className="q-icon-btn w-5 h-5" title="Editar">
                                                <FaEdit size={8} />
                                              </button>
                                              <button onClick={() => removeChecklistSubtask(checklist.id, item.id, subtask.id)}
                                                className="q-icon-btn w-5 h-5" title="Eliminar"
                                                onMouseEnter={e => (e.currentTarget.style.color = "var(--priority-alta)")}
                                                onMouseLeave={e => (e.currentTarget.style.color = "")}>
                                                <FaTrash size={8} />
                                              </button>
                                            </div>
                                          </>
                                        )}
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
                  )}
                </div>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {checklist.items.length === 0 && (
        <p className="q-meta text-center">No hay items en esta checklist</p>
      )}
    </div>
  );
};

export default ChecklistList;
