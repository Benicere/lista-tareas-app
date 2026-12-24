// Quiet — modelo único, interactivo y tweakable.
// La barra de "lugares" arriba es el modelo correcto: Hoy / Mañana / Listas 1-7 / Fecha / Checklists.
// Cada botón filtra Y permite mover la tarea seleccionada a ese lugar.

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "titleFont": "serif",
  "accent": "#4F46E5",
  "density": "comoda",
  "showActionRow": true,
  "bucketStyle": "pills",
  "list1Name": "Proyectos",
  "list2Name": "Compras",
  "list3Name": "Lectura",
  "list4Name": "Ideas",
  "list5Name": "Llamadas",
  "list6Name": "Casa",
  "list7Name": "Algún día"
}/*EDITMODE-END*/;

const ACCENT_OPTIONS = ["#4F46E5", "#5C8B7B", "#B8763E", "#1A1A1A"];
const SERIF_STACK = '"Newsreader", Georgia, serif';
const SANS_STACK = '"Inter", system-ui, -apple-system, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

// ────────────────────────────────────────────────────────────────
// State model
// ────────────────────────────────────────────────────────────────
// Each task has a `bucket`: "hoy" | "manana" | "L1".."L7" | "fecha:YYYY-MM-DD" | "checklist:<id>"
const INITIAL_TASKS = TASKS.map((t, i) => ({
  ...t,
  bucket: i < 3 ? "hoy" : i < 5 ? "manana" : ["L1", "L3", "L2"][i - 5] || "L1",
}));

const CHECKLISTS = [
  { id: "cl-mudanza", name: "Mudanza", items: 12, done: 8 },
  { id: "cl-compras", name: "Compras semana", items: 9, done: 3 },
  { id: "cl-laptop", name: "Setup laptop nueva", items: 5, done: 5 },
];

// ────────────────────────────────────────────────────────────────
// Bucket bar — el componente que faltaba
// ────────────────────────────────────────────────────────────────
const BucketBar = ({ active, onSelect, onMove, hasSelection, t, accent }) => {
  const lists = [
    { id: "L1", n: 1, name: t.list1Name },
    { id: "L2", n: 2, name: t.list2Name },
    { id: "L3", n: 3, name: t.list3Name },
    { id: "L4", n: 4, name: t.list4Name },
    { id: "L5", n: 5, name: t.list5Name },
    { id: "L6", n: 6, name: t.list6Name },
    { id: "L7", n: 7, name: t.list7Name },
  ];

  const PrimaryPill = ({ id, label }) => {
    const isActive = active === id;
    return (
      <button
        onClick={() => onSelect(id)}
        title={hasSelection ? `Mover acá: ${label}` : `Filtrar: ${label}`}
        style={{
          height: 34, padding: "0 16px", borderRadius: 8, border: "none", cursor: "pointer",
          fontFamily: "inherit", fontSize: 13, fontWeight: 600,
          background: isActive ? accent : "#FFFFFF",
          color: isActive ? "#FFFFFF" : "#3A3833",
          boxShadow: isActive ? "none" : "inset 0 0 0 1px #E5E2D8",
          transition: "background .15s",
        }}
      >{label}</button>
    );
  };

  const NumBtn = ({ list }) => {
    const isActive = active === list.id;
    return (
      <button
        onClick={() => onSelect(list.id)}
        title={list.name}
        style={{
          height: 34, minWidth: 34, padding: "0 6px", borderRadius: 8,
          border: "none", cursor: "pointer", fontFamily: MONO,
          fontSize: 13, fontWeight: 600,
          background: isActive ? "#1A1A1A" : "#F0EFE8",
          color: isActive ? "#FAFAF6" : "#3A3833",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}
      >{list.n}</button>
    );
  };

  return (
    <div>
      <div style={{
        display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
        padding: "14px 16px", borderRadius: 14,
        background: "#FFFFFF",
        boxShadow: "0 1px 0 #ECE9DF, inset 0 0 0 1px #ECE9DF",
      }}>
        <PrimaryPill id="hoy" label="Hoy" />
        <PrimaryPill id="manana" label="Mañana" />

        <div style={{ width: 1, height: 22, background: "#ECE9DF", margin: "0 4px" }} />

        <div style={{ display: "flex", gap: 4 }}>
          {lists.map((l) => <NumBtn key={l.id} list={l} />)}
        </div>

        <div style={{ width: 1, height: 22, background: "#ECE9DF", margin: "0 4px" }} />

        <button
          onClick={() => onSelect("fecha")}
          style={{
            height: 34, padding: "0 12px", borderRadius: 8,
            border: "none", cursor: "pointer", fontFamily: MONO, fontSize: 12,
            background: active === "fecha" ? "#1A1A1A" : "#F0EFE8",
            color: active === "fecha" ? "#FAFAF6" : "#7A7768",
            display: "inline-flex", alignItems: "center", gap: 8,
          }}
        >
          <span>dd/mm/aaaa</span>
          <span style={{ opacity: 0.6 }}>▾</span>
        </button>

        <div style={{ flex: 1 }} />

        <button
          onClick={() => onSelect("checklists")}
          style={{
            height: 34, padding: "0 14px", borderRadius: 8, border: "none", cursor: "pointer",
            fontFamily: "inherit", fontSize: 13, fontWeight: 600,
            background: active === "checklists" ? accent : "transparent",
            color: active === "checklists" ? "#FFFFFF" : "#3A3833",
            boxShadow: active === "checklists" ? "none" : "inset 0 0 0 1px #E5E2D8",
            display: "inline-flex", alignItems: "center", gap: 8,
          }}
        >
          <span style={{
            display: "inline-block", width: 14, height: 14, borderRadius: 3,
            border: `1.5px solid ${active === "checklists" ? "#FFF" : accent}`,
            position: "relative",
          }}>
            <span style={{
              position: "absolute", inset: 2, background: active === "checklists" ? "#FFF" : accent,
              borderRadius: 1,
            }} />
          </span>
          Checklists
        </button>
      </div>

      {/* Leyenda + recordatorio del modelo */}
      <div style={{
        marginTop: 8, padding: "0 6px", fontSize: 11, color: "#9C9A8E",
        fontFamily: MONO, display: "flex", justifyContent: "space-between",
      }}>
        <span>
          {hasSelection
            ? <>Hay 1 tarea seleccionada · <strong style={{ color: accent }}>tocá un lugar para moverla</strong></>
            : <>Tocá un lugar para filtrar · Listas 1–7 son slots renombrables (Tweaks)</>}
        </span>
        <span style={{ opacity: 0.6 }}>⌘1–⌘7 para saltar</span>
      </div>
    </div>
  );
};

// ────────────────────────────────────────────────────────────────
// Action row — los iconos pequeños del screenshot
// ────────────────────────────────────────────────────────────────
const ActionRow = ({ visible, selectedCount, onCopy, onDup, onMove, accent }) => {
  if (!visible) return null;
  const Btn = ({ children, label, onClick, primary }) => (
    <button
      onClick={onClick}
      title={label}
      style={{
        height: 30, padding: "0 10px", borderRadius: 7, cursor: "pointer",
        border: "none", fontFamily: "inherit", fontSize: 12, fontWeight: 500,
        background: primary ? accent : "#FFFFFF",
        color: primary ? "#FFF" : "#3A3833",
        boxShadow: primary ? "none" : "inset 0 0 0 1px #E5E2D8",
        display: "inline-flex", alignItems: "center", gap: 6,
      }}
    >{children}</button>
  );
  return (
    <div style={{
      marginTop: 10, padding: "8px 12px", borderRadius: 10,
      background: selectedCount > 0 ? "#1A1A1A" : "#F0EFE8",
      color: selectedCount > 0 ? "#FAFAF6" : "#7A7768",
      display: "flex", alignItems: "center", gap: 10, fontSize: 12,
      fontFamily: MONO, transition: "background .15s",
    }}>
      <span>
        {selectedCount > 0
          ? <><strong>{selectedCount}</strong> seleccionada{selectedCount > 1 ? "s" : ""}</>
          : "Sin selección"}
      </span>
      <div style={{ flex: 1 }} />
      <Btn label="Copiar" onClick={onCopy}>⎘ Copiar</Btn>
      <Btn label="Duplicar" onClick={onDup}>⎌ Duplicar</Btn>
      <Btn label="Mover" onClick={onMove} primary={selectedCount > 0}>↗ Mover…</Btn>
    </div>
  );
};

// ────────────────────────────────────────────────────────────────
// Task row
// ────────────────────────────────────────────────────────────────
const PRIORITY_DOT = { alta: "#DC2626", media: "#D97706", baja: "#9CA3AF" };

const TaskRow = ({ task, selected, onToggleSelect, onToggleDone, density, titleFont, accent }) => {
  const overdue = !task.done && task.dueDate < "2026-05-10";
  const pad = density === "compacta" ? "10px 0" : "16px 0";
  const titleSize = density === "compacta" ? 15 : 17;
  return (
    <div
      onClick={() => onToggleSelect(task.id)}
      style={{
        display: "flex", gap: 14, padding: pad,
        borderBottom: "1px solid #ECE9DF",
        alignItems: "flex-start", cursor: "pointer",
        background: selected ? `${accent}0D` : "transparent",
        marginLeft: selected ? -8 : 0, marginRight: selected ? -8 : 0,
        paddingLeft: selected ? 8 : 0, paddingRight: selected ? 8 : 0,
        borderRadius: selected ? 8 : 0,
        borderBottom: selected ? "1px solid transparent" : "1px solid #ECE9DF",
        boxShadow: selected ? `inset 0 0 0 1px ${accent}33` : "none",
        transition: "background .12s, box-shadow .12s",
      }}
    >
      <button
        onClick={(e) => { e.stopPropagation(); onToggleDone(task.id); }}
        style={{
          flex: "0 0 auto", width: 22, height: 22, borderRadius: 11,
          border: task.done ? "none" : "1.5px solid #C9C5B5",
          background: task.done ? "#5C8B7B" : "transparent",
          cursor: "pointer", marginTop: 1,
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#FFF", fontSize: 12,
        }}
      >{task.done ? "✓" : ""}</button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{
            fontFamily: titleFont === "serif" ? SERIF_STACK : SANS_STACK,
            fontSize: titleSize, fontWeight: titleFont === "serif" ? 400 : 500,
            letterSpacing: titleFont === "serif" ? -0.2 : -0.1,
            color: task.done ? "#9C9A8E" : "#1A1A1A",
            textDecoration: task.done ? "line-through" : "none",
          }}>{task.text}</span>
          <span style={{
            width: 6, height: 6, borderRadius: 3,
            background: PRIORITY_DOT[task.priority], flex: "0 0 auto",
          }} />
        </div>
        <div style={{
          marginTop: 4, display: "flex", flexWrap: "wrap", gap: 12,
          fontSize: 12, color: "#7A7768", fontFamily: MONO,
        }}>
          <span>{task.category}</span>
          {task.subtasks.length > 0 && (
            <span>· {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}</span>
          )}
          {task.estimatedTime > 0 && (
            <span>· {Math.round(task.estimatedTime/60*10)/10}h</span>
          )}
          {overdue && <span style={{ color: "#DC2626" }}>· atrasada</span>}
          {task.timeTracking && <span style={{ color: "#5C8B7B" }}>· ● en curso</span>}
        </div>
      </div>
    </div>
  );
};

// ────────────────────────────────────────────────────────────────
// Bucket title helper
// ────────────────────────────────────────────────────────────────
const bucketTitle = (id, t) => {
  if (id === "hoy") return { title: "Hoy", sub: "Domingo 10 de mayo" };
  if (id === "manana") return { title: "Mañana", sub: "Lunes 11 de mayo" };
  if (id === "fecha") return { title: "Programar", sub: "Elegí una fecha" };
  if (id === "checklists") return { title: "Checklists", sub: "Listas con progreso" };
  if (id.startsWith("L")) {
    const n = id.slice(1);
    return { title: t[`list${n}Name`] || `Lista ${n}`, sub: `Slot ${n} · renombrable` };
  }
  return { title: id, sub: "" };
};

// ────────────────────────────────────────────────────────────────
// App
// ────────────────────────────────────────────────────────────────
function QuietApp() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const [tasks, setTasks] = React.useState(INITIAL_TASKS);
  const [active, setActive] = React.useState("hoy");
  const [selected, setSelected] = React.useState(new Set());
  const [flash, setFlash] = React.useState(null);

  const hasSelection = selected.size > 0;

  const handleSelect = (bucketId) => {
    // If there's a selection, move them. Otherwise just filter.
    if (hasSelection && bucketId !== "checklists" && bucketId !== "fecha") {
      setTasks((prev) => prev.map((task) =>
        selected.has(task.id) ? { ...task, bucket: bucketId } : task
      ));
      const dest = bucketTitle(bucketId, t).title;
      setFlash(`${selected.size} tarea${selected.size > 1 ? "s" : ""} → ${dest}`);
      setSelected(new Set());
      setTimeout(() => setFlash(null), 1800);
    }
    setActive(bucketId);
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleDone = (id) => {
    setTasks((prev) => prev.map((task) =>
      task.id === id ? { ...task, done: !task.done } : task
    ));
  };

  const filtered = active === "checklists"
    ? []
    : tasks.filter((task) => task.bucket === active);

  const { title, sub } = bucketTitle(active, t);
  const counts = {
    hoy: tasks.filter((x) => x.bucket === "hoy").length,
    manana: tasks.filter((x) => x.bucket === "manana").length,
  };

  return (
    <div style={{
      background: "#FAFAF6", color: "#1A1A1A", minHeight: "100vh",
      fontFamily: SANS_STACK,
    }}>
      {/* Top chrome */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "20px 40px", maxWidth: 920, margin: "0 auto",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 24, height: 24, borderRadius: 6,
            background: `linear-gradient(135deg, ${t.accent}, ${t.accent}AA)`,
            boxShadow: "inset 0 -1px 0 rgba(0,0,0,.12)",
          }} />
          <span style={{
            fontFamily: t.titleFont === "serif" ? SERIF_STACK : SANS_STACK,
            fontSize: 19, fontWeight: t.titleFont === "serif" ? 500 : 600, letterSpacing: -0.3,
          }}>Lista</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={{
            width: 36, height: 36, borderRadius: 10, border: "1px solid #E5E2D8",
            background: "#FFFFFF", color: "#3A3833", cursor: "pointer", fontSize: 15,
          }}>⌕</button>
          <button style={{
            width: 36, height: 36, borderRadius: 10, border: "1px solid #E5E2D8",
            background: "#FFFFFF", color: "#3A3833", cursor: "pointer", fontSize: 16,
          }}>◧</button>
          <button style={{
            height: 36, padding: "0 16px", borderRadius: 10, border: "none",
            background: "#1A1A1A", color: "#FAFAF6", cursor: "pointer",
            fontSize: 13, fontWeight: 600, fontFamily: "inherit",
            display: "inline-flex", alignItems: "center", gap: 6,
          }}>+ Nueva tarea</button>
        </div>
      </div>

      {/* Main column */}
      <div style={{ maxWidth: 920, margin: "0 auto", padding: "0 40px 80px" }}>
        <BucketBar
          active={active}
          onSelect={handleSelect}
          hasSelection={hasSelection}
          t={t}
          accent={t.accent}
        />
        <ActionRow
          visible={t.showActionRow}
          selectedCount={selected.size}
          accent={t.accent}
          onCopy={() => setFlash("Copiado")}
          onDup={() => setFlash("Duplicado")}
          onMove={() => setFlash("Elegí un lugar arriba")}
        />

        {/* Content */}
        <div style={{ marginTop: 36 }}>
          <div style={{ marginBottom: 24 }}>
            <h1 style={{
              fontFamily: t.titleFont === "serif" ? SERIF_STACK : SANS_STACK,
              fontSize: 38, fontWeight: t.titleFont === "serif" ? 400 : 600,
              letterSpacing: t.titleFont === "serif" ? -0.8 : -1.2,
              margin: 0,
            }}>{title}</h1>
            <p style={{ marginTop: 6, color: "#7A7768", fontSize: 14, fontFamily: MONO }}>
              {sub}
              {filtered.length > 0 && <> · <span style={{ color: "#1A1A1A" }}>{filtered.length} tarea{filtered.length !== 1 ? "s" : ""}</span></>}
            </p>
          </div>

          {/* Checklists view */}
          {active === "checklists" && (
            <div style={{ display: "grid", gap: 10 }}>
              {CHECKLISTS.map((c) => {
                const pct = Math.round((c.done / c.items) * 100);
                const done = c.done === c.items;
                return (
                  <div key={c.id} style={{
                    background: "#FFFFFF", border: "1px solid #ECE9DF", borderRadius: 12,
                    padding: 18, display: "flex", alignItems: "center", gap: 16,
                  }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 10,
                      background: done ? "#5C8B7B" : `${t.accent}1A`,
                      color: done ? "#FFF" : t.accent,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontFamily: MONO, fontSize: 12, fontWeight: 700,
                    }}>{done ? "✓" : `${pct}%`}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{
                        fontFamily: t.titleFont === "serif" ? SERIF_STACK : SANS_STACK,
                        fontSize: 17, fontWeight: t.titleFont === "serif" ? 500 : 600,
                        color: done ? "#9C9A8E" : "#1A1A1A",
                        textDecoration: done ? "line-through" : "none",
                      }}>{c.name}</div>
                      <div style={{
                        marginTop: 6, height: 4, background: "#F0EFE8", borderRadius: 2,
                        overflow: "hidden",
                      }}>
                        <div style={{
                          width: `${pct}%`, height: "100%",
                          background: done ? "#5C8B7B" : t.accent,
                        }} />
                      </div>
                    </div>
                    <div style={{ fontFamily: MONO, fontSize: 13, color: "#7A7768" }}>
                      {c.done}/{c.items}
                    </div>
                  </div>
                );
              })}
              <button style={{
                marginTop: 6, background: "transparent", border: "1.5px dashed #C9C5B5",
                borderRadius: 12, padding: "14px", color: "#7A7768", fontSize: 13,
                cursor: "pointer", fontFamily: "inherit",
              }}>+ Nueva checklist</button>
            </div>
          )}

          {/* Tasks view */}
          {active !== "checklists" && active !== "fecha" && (
            <>
              {filtered.length === 0 ? (
                <EmptyBucket active={active} t={t} />
              ) : filtered.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  selected={selected.has(task.id)}
                  onToggleSelect={toggleSelect}
                  onToggleDone={toggleDone}
                  density={t.density}
                  titleFont={t.titleFont}
                  accent={t.accent}
                />
              ))}
            </>
          )}

          {active === "fecha" && (
            <div style={{
              background: "#FFFFFF", border: "1px solid #ECE9DF", borderRadius: 12,
              padding: "60px 40px", textAlign: "center",
            }}>
              <div style={{ fontSize: 13, fontFamily: MONO, color: "#7A7768", marginBottom: 12 }}>
                Calendario rápido
              </div>
              <p style={{
                fontFamily: SERIF_STACK, fontSize: 18, color: "#3A3833",
                margin: 0, lineHeight: 1.5,
              }}>
                Elegí una fecha específica para programar tareas
                <br />o moverlas desde otro lugar.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      {flash && (
        <div style={{
          position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)",
          background: "#1A1A1A", color: "#FAFAF6", padding: "10px 18px",
          borderRadius: 10, fontSize: 13, fontFamily: MONO,
          boxShadow: "0 8px 24px rgba(0,0,0,.18)",
          zIndex: 50,
        }}>{flash}</div>
      )}

      {/* Tweaks panel */}
      <TweaksPanel title="Tweaks">
        <TweakSection title="Tipografía">
          <TweakRadio
            label="Títulos"
            value={t.titleFont}
            onChange={(v) => setTweak("titleFont", v)}
            options={[
              { value: "serif", label: "Serif" },
              { value: "sans", label: "Sans" },
            ]}
          />
        </TweakSection>

        <TweakSection title="Color">
          <TweakColor
            label="Acento"
            value={t.accent}
            onChange={(v) => setTweak("accent", v)}
            options={ACCENT_OPTIONS}
          />
        </TweakSection>

        <TweakSection title="Densidad">
          <TweakRadio
            label="Filas"
            value={t.density}
            onChange={(v) => setTweak("density", v)}
            options={[
              { value: "comoda", label: "Cómoda" },
              { value: "compacta", label: "Compacta" },
            ]}
          />
        </TweakSection>

        <TweakSection title="Barras">
          <TweakToggle
            label="Mostrar barra de acciones (copiar/duplicar/mover)"
            value={t.showActionRow}
            onChange={(v) => setTweak("showActionRow", v)}
          />
        </TweakSection>

        <TweakSection title="Nombres de las listas 1–7">
          <TweakText label="Lista 1" value={t.list1Name} onChange={(v) => setTweak("list1Name", v)} />
          <TweakText label="Lista 2" value={t.list2Name} onChange={(v) => setTweak("list2Name", v)} />
          <TweakText label="Lista 3" value={t.list3Name} onChange={(v) => setTweak("list3Name", v)} />
          <TweakText label="Lista 4" value={t.list4Name} onChange={(v) => setTweak("list4Name", v)} />
          <TweakText label="Lista 5" value={t.list5Name} onChange={(v) => setTweak("list5Name", v)} />
          <TweakText label="Lista 6" value={t.list6Name} onChange={(v) => setTweak("list6Name", v)} />
          <TweakText label="Lista 7" value={t.list7Name} onChange={(v) => setTweak("list7Name", v)} />
        </TweakSection>
      </TweaksPanel>
    </div>
  );
}

function EmptyBucket({ active, t }) {
  const { title } = bucketTitle(active, t);
  return (
    <div style={{
      padding: "60px 20px", textAlign: "center",
      background: "#FFFFFF", border: "1px dashed #E5E2D8", borderRadius: 12,
    }}>
      <p style={{
        fontFamily: SERIF_STACK, fontSize: 18, color: "#7A7768",
        margin: 0, lineHeight: 1.5,
      }}>
        Nada en <strong style={{ color: "#1A1A1A" }}>{title}</strong> todavía.
        <br />Seleccioná una tarea desde otro lugar y movela acá.
      </p>
    </div>
  );
}

window.QuietApp = QuietApp;
