import React, { useState, useEffect } from "react";
import { useTaskContext } from "../context/TaskContext";
import { FaSearch } from "react-icons/fa";

const TaskFilters: React.FC = () => {
  const { filters, toggleFilter, searchTerm, setSearchTerm, categories, focusMode, toggleSortBy } = useTaskContext();

  const [isClient, setIsClient] = useState(false);
  useEffect(() => { setIsClient(true); }, []);

  const statusFilters = [
    { value: "todas",       label: "Todas" },
    { value: "pendientes",  label: "Pendientes" },
    { value: "completadas", label: "Complet." },
    { value: "fallidas",    label: "Fallidas" },
  ];

  const priorityFilters = [
    { value: "todas",   label: "Todas",    dot: "var(--border-dashed)" },
    { value: "critica", label: "Crítica",  dot: "var(--priority-critica)" },
    { value: "alta",    label: "Alta",     dot: "var(--priority-alta)" },
    { value: "media",   label: "Media",    dot: "var(--priority-media)" },
    { value: "baja",    label: "Baja",     dot: "var(--priority-baja)" },
  ];

  const sortOptions = [
    { value: "sin-ordenar", label: "Sin ordenar" },
    { value: "alfabético",  label: "Alfabético" },
    { value: "prioridad",   label: "Prioridad" },
    { value: "fecha",       label: "Fecha límite" },
  ];

  const pill = (active: boolean) => `q-pill ${active ? "q-pill-active" : "q-pill-inactive"}`;

  if (!isClient) return (
    <div className="q-card mb-6 p-4">
      <div className="relative">
        <FaSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
        <input type="text" placeholder="Buscar tareas..." readOnly className="q-input pl-9" />
      </div>
    </div>
  );

  return (
    <div className="q-card mb-6 p-4">
      {/* Búsqueda */}
      <div className="relative mb-4">
        <FaSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
        <input
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder="Buscar tareas..."
          className="q-input pl-9"
        />
      </div>

      {!focusMode && (
        <div className="space-y-4">
          <div>
            <p className="q-eyebrow mb-2">Estado</p>
            <div className="flex flex-wrap gap-2">
              {statusFilters.map(s => (
                <button key={s.value} onClick={() => toggleFilter("status", s.value)} className={pill(filters.status === s.value)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="q-eyebrow mb-2">Categoría</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => toggleFilter("category", "todas")} className={pill(!filters.category)}>Todas</button>
              <button onClick={() => toggleFilter("category", "sin-categoria")} className={pill(filters.category === "sin-categoria")}>Sin categoría</button>
              {categories.map(cat => (
                <button key={cat} onClick={() => toggleFilter("category", cat)} className={pill(filters.category === cat)}>{cat}</button>
              ))}
            </div>
          </div>

          <div>
            <p className="q-eyebrow mb-2">Prioridad</p>
            <div className="flex flex-wrap gap-2">
              {priorityFilters.map(p => (
                <button key={p.value} onClick={() => toggleFilter("priority", p.value)}
                  className={`${pill(p.value === "todas" ? !filters.priority : filters.priority === p.value)} gap-2`}>
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.dot }} />
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="q-eyebrow mb-2">Ordenar por</p>
            <div className="flex flex-wrap gap-2">
              {sortOptions.map(o => (
                <button key={o.value}
                  onClick={() => toggleSortBy(o.value)}
                  className={pill(o.value === "sin-ordenar" ? !filters.sortBy : filters.sortBy === o.value)}>
                  {o.label}
                  {o.value !== "sin-ordenar" && filters.sortBy === (o.value as typeof filters.sortBy) && (
                    <span className="ml-1">{filters.sortDirection === "asc" ? "↑" : "↓"}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskFilters;
