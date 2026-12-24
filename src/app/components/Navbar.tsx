import React, { useEffect, useState } from "react";
import { useTaskContext } from "../context/TaskContext";
import {
  FaMoon, FaSun, FaKeyboard, FaUndo, FaRedo, FaSignOutAlt,
  FaBars, FaTimes, FaFileImport, FaFileExport,
} from "react-icons/fa";
import ImportExportButtons from "./ImportExportButtons";
import { useAuth } from "../../features/auth/useAuth";
import { parseTasksFile } from "../../features/tasks/utils/importValidation";
import { NAV_AGENDA, NAV_TAREAS, sectionById } from "../sections";

/**
 * Item del drawer. El alto de 48px es el mínimo cómodo para el dedo y va acá
 * dentro: repetido en cada call site, cambiarlo eran ocho ediciones.
 */
const DRAWER_ITEM =
  "w-full flex items-center gap-3 px-3 h-12 rounded-xl text-[15px] transition-colors font-[family-name:var(--font-sans)]";

/** El logo, una sola vez: estaba pegado igual en la barra y en el drawer. */
const Logo: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" fill="none">
    <circle cx="11" cy="11" r="10.25" stroke="var(--accent)" strokeWidth="1.5" />
    <path d="M6.5 11.5L9.5 14.5L15.5 8" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Navbar: React.FC = () => {
  const {
    darkMode, toggleDarkMode,
    activeSection, setActiveSection,
    exportTasks, importTasks,
    focusMode,
    undo, redo, canUndo, canRedo,
  } = useTaskContext();

  const { user, logout } = useAuth();

  // El drawer mobile. Vive acá y no en el context: nadie más lo necesita.
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "D") { e.preventDefault(); toggleDarkMode(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "E") { e.preventDefault(); exportTasks(); }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [toggleDarkMode, exportTasks]);

  // Escape cierra el drawer, y mientras está abierto el fondo no scrollea: es
  // un panel a casi pantalla completa, scrollear lo de atrás desorienta.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  // Misma validación que el import de escritorio (importValidation.ts): antes
  // este camino hacía JSON.parse a secas y un archivo con otro formato no
  // agregaba nada sin decir por qué — justo en el camino del celular.
  const handleImportTasks = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const res = parseTasksFile(ev.target?.result as string);
      if (!res.ok) { alert(`❌ ${res.error}`); return; }
      importTasks(res.tasks as never);
      alert(`✅ ${res.tasks!.length} tareas agregadas a la lista activa`);
    };
    reader.readAsText(file);
    // Permite volver a elegir el mismo archivo.
    e.target.value = "";
    setMenuOpen(false);
  };

  const openShortcuts  = () => (document.getElementById("keyboardShortcutsDialog") as HTMLDialogElement)?.showModal();
  const closeShortcuts = () => (document.getElementById("keyboardShortcutsDialog") as HTMLDialogElement)?.close();

  const navBtn = (active: boolean) => active
    ? "bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[var(--accent)] font-semibold"
    : "text-[var(--text-tertiary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]";

  const goTo = (id: string) => { setActiveSection(id); setMenuOpen(false); };

  const currentLabel = sectionById(activeSection)?.label ?? "Lista";

  if (focusMode) return null;

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 border-b"
        style={{ background: "var(--surface-card)", borderColor: "var(--border-default)" }}>
        <div className="max-w-[1280px] mx-auto px-6 sm:px-10">

          {/* Desktop */}
          <div className="hidden md:flex items-center justify-between" style={{ height: "var(--nav-h)" }}>
            {/* Logo */}
            <div className="flex items-center gap-2.5 cursor-default select-none">
              <Logo size={22} />
              <span className="text-[20px] font-semibold tracking-tight"
                style={{ fontFamily: "var(--font-sans)", color: "var(--text-primary)" }}>
                Lista
              </span>
            </div>

            {/* Nav — agenda separada de tareas por un divider: son dominios distintos */}
            <nav className="flex items-center gap-1">
              {NAV_AGENDA.map(({ id, label, short }) => (
                <button key={id} onClick={() => setActiveSection(id)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${navBtn(activeSection === id)}`}
                  style={{ fontFamily: "var(--font-sans)" }}>
                  {short ?? label}
                </button>
              ))}
              <div className="q-divider mx-1.5" />
              {NAV_TAREAS.map(({ id, label, short }) => (
                <button key={id} onClick={() => setActiveSection(id)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${navBtn(activeSection === id)}`}
                  style={{ fontFamily: "var(--font-sans)" }}>
                  {short ?? label}
                </button>
              ))}
            </nav>

            {/* Controles */}
            <div className="flex items-center gap-0.5">
              <button onClick={openShortcuts} title="Atajos (Ctrl+Shift+D)" className="q-icon-btn"><FaKeyboard size={14} /></button>
              <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)" className="q-icon-btn"><FaUndo size={13} /></button>
              <button onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)" className="q-icon-btn"><FaRedo size={13} /></button>
              <div className="q-divider mx-1" />
              <ImportExportButtons type="tasks" className="hidden md:flex" />
              <ImportExportButtons type="checklists" className="hidden md:flex" />
              <ImportExportButtons type="all" className="hidden md:flex" />
              <div className="q-divider mx-1" />
              <button onClick={toggleDarkMode} title={darkMode ? "Modo claro" : "Modo oscuro"} className="q-icon-btn">
                {darkMode ? <FaSun size={14} /> : <FaMoon size={14} />}
              </button>
              {user && (
                <button onClick={logout} title={`Cerrar sesión (${user.email})`} className="q-icon-btn">
                  <FaSignOutAlt size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Mobile — UNA sola fila de alto fijo.
              Antes eran tres filas (barra de iconos + dos grillas de botones):
              la nav medía ~110px mientras el contenido arrancaba en 80px, y el
              buscador de Tareas quedaba tapado. Con una altura fija y declarada
              en un token (--nav-h) el padding del contenido puede
              coincidir de verdad, en vez de ser un número adivinado. */}
          <div className="md:hidden flex items-center justify-between gap-2"
            style={{ height: "var(--nav-h)" }}>
            <button
              onClick={() => setMenuOpen(true)}
              className="flex items-center gap-2 bg-transparent border-none cursor-pointer p-0 min-w-0"
              aria-label="Abrir menú"
              aria-expanded={menuOpen}
            >
              <span className="q-icon-btn" style={{ pointerEvents: "none" }}><FaBars size={16} /></span>
              {/* La barra dice DÓNDE estás. Antes había que deducirlo de cuál de
                  los siete botones estaba resaltado. */}
              <span className="text-[15px] font-semibold truncate"
                style={{ fontFamily: "var(--font-sans)", color: "var(--text-primary)" }}>
                {currentLabel}
              </span>
            </button>

            {/* Sólo lo que se usa en marcha. El resto vive en el drawer. */}
            <div className="flex items-center gap-0.5 flex-none">
              <button onClick={undo} disabled={!canUndo} className="q-icon-btn" aria-label="Deshacer"><FaUndo size={14} /></button>
              <button onClick={redo} disabled={!canRedo} className="q-icon-btn" aria-label="Rehacer"><FaRedo size={14} /></button>
              <button onClick={toggleDarkMode} className="q-icon-btn" aria-label={darkMode ? "Modo claro" : "Modo oscuro"}>
                {darkMode ? <FaSun size={14} /> : <FaMoon size={14} />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ── Drawer mobile ──────────────────────────────────────────────────
          Destinos con icono + etiqueta completa a 48px de alto, que es el
          mínimo cómodo para el dedo. Antes eran botones de texto de 12px en
          una grilla de cinco columnas. */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-[60]" role="presentation">
          <div
            className="absolute inset-0"
            style={{ background: "rgba(0,0,0,0.45)" }}
            onClick={() => setMenuOpen(false)}
          />
          <div
            className="absolute inset-y-0 left-0 w-[86%] max-w-[360px] flex flex-col"
            style={{ background: "var(--surface-card)", borderRight: "1px solid var(--border-default)" }}
            role="dialog"
            aria-modal="true"
            aria-label="Menú de navegación"
          >
            {/* Encabezado del panel */}
            <div className="flex items-center justify-between px-5 border-b flex-none"
              style={{ height: "var(--nav-h)", borderColor: "var(--border-default)" }}>
              <div className="flex items-center gap-2.5">
                <Logo size={20} />
                <span className="text-[17px] font-semibold tracking-tight"
                  style={{ fontFamily: "var(--font-sans)", color: "var(--text-primary)" }}>Lista</span>
              </div>
              <button onClick={() => setMenuOpen(false)} className="q-icon-btn" aria-label="Cerrar menú">
                <FaTimes size={16} />
              </button>
            </div>

            <nav className="px-3 py-4 space-y-5 flex-1 overflow-y-auto">
              <div>
                <p className="q-eyebrow px-2 mb-2">Agenda</p>
                <div className="space-y-1">
                  {NAV_AGENDA.map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => goTo(id)}
                      className={`${DRAWER_ITEM} ${navBtn(activeSection === id)}`}>
                      <Icon size={15} style={{ flex: "none" }} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="q-eyebrow px-2 mb-2">Tareas</p>
                <div className="space-y-1">
                  {NAV_TAREAS.map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => goTo(id)}
                      className={`${DRAWER_ITEM} ${navBtn(activeSection === id)}`}>
                      <Icon size={15} style={{ flex: "none" }} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="q-eyebrow px-2 mb-2">Datos</p>
                <div className="space-y-1">
                  <label className={`${DRAWER_ITEM} ${navBtn(false)} cursor-pointer`}>
                    <FaFileImport size={15} style={{ flex: "none" }} />
                    Importar tareas
                    <input type="file" accept=".json" onChange={handleImportTasks} className="hidden" />
                  </label>
                  <button onClick={() => { exportTasks(); setMenuOpen(false); }}
                    className={`${DRAWER_ITEM} ${navBtn(false)}`}>
                    <FaFileExport size={15} style={{ flex: "none" }} />
                    Exportar tareas
                  </button>
                  <button onClick={() => { setMenuOpen(false); openShortcuts(); }}
                    className={`${DRAWER_ITEM} ${navBtn(false)}`}>
                    <FaKeyboard size={15} style={{ flex: "none" }} />
                    Atajos de teclado
                  </button>
                </div>
              </div>
            </nav>

            {user && (
              <div className="px-3 pb-5 pt-2 border-t flex-none" style={{ borderColor: "var(--border-default)" }}>
                <p className="q-meta px-3 mb-2 truncate">{user.email}</p>
                <button onClick={logout}
                  className={`${DRAWER_ITEM} ${navBtn(false)}`}>
                  <FaSignOutAlt size={15} style={{ flex: "none" }} />
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialog atajos */}
      <dialog id="keyboardShortcutsDialog"
        className="p-8 rounded-2xl shadow-xl max-w-sm w-full backdrop:bg-black/40"
        style={{ background: "var(--surface-card)", color: "var(--text-primary)", border: "1px solid var(--border-default)" }}>
        <h3 className="text-lg font-bold mb-5 flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
          <FaKeyboard style={{ color: "var(--accent)" }} /> Atajos de teclado
        </h3>
        <div className="space-y-3 mb-6">
          {[
            { label: "Modo oscuro/claro", kbd: "Ctrl+Shift+D" },
            { label: "Exportar tareas",   kbd: "Ctrl+Shift+E" },
            { label: "Deshacer",          kbd: "Ctrl+Z" },
            { label: "Rehacer",           kbd: "Ctrl+Y" },
          ].map(({ label, kbd }) => (
            <div key={kbd} className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid var(--border-default)" }}>
              <span className="text-sm" style={{ color: "var(--text-secondary)" }}>{label}</span>
              <kbd className="px-3 py-1 rounded-lg font-mono text-xs"
                style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}>{kbd}</kbd>
            </div>
          ))}
        </div>
        <button onClick={closeShortcuts}
          className="w-full py-2.5 rounded-xl text-sm font-semibold"
          style={{ background: "var(--accent)", color: "#fff" }}>
          Cerrar
        </button>
      </dialog>
    </>
  );
};

export default Navbar;
