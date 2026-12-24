import React from "react";
import { useTaskContext } from "../context/TaskContext";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import Navbar from "./Navbar";
import { sectionById } from "../sections";
import TaskList from "./TaskList";
import TaskForm from "./TaskForm";
import TaskFilters from "./TaskFilters";
import TaskStats from "./TaskStats";
import AdvancedPerformanceAnalyzer from "./AdvancedPerformanceAnalyzer";
import HerramientasSection from "./HerramientasSection";
import AgendaSection from "../../features/events/components/AgendaSection";
import SyncErrorBanner from "./SyncErrorBanner";
import { FaTimes } from "react-icons/fa";

const TaskApp: React.FC = () => {
  const { darkMode, focusMode, activeSection, toggleFocusMode } = useTaskContext();
  useKeyboardShortcuts();

  const bg = darkMode ? "bg-slate-900 text-white" : "bg-[var(--surface-page)] text-[var(--text-primary)]";

  // Un calendario quiere TODO el ancho de la pantalla, no la columna de
  // lectura de 1080px que le sirve al resto. Cuál sección lo pide se declara
  // junto a la sección (Navbar), no con un `=== "agenda"` acá: así sumar una
  // sección obliga a decidirlo en el lugar donde las secciones se declaran, en
  // vez de agregar un id a una lista de strings en este archivo.
  const fullWidth = sectionById(activeSection)?.layout === "full";

  return (
    <div className={`min-h-screen transition-colors duration-200 ${bg}`}>
      <Navbar />
      <SyncErrorBanner />

      {/* `q-app-pad` deriva el padding-top de la MISMA variable que le da
          altura a la nav (globals.css). Antes era un número suelto que no
          coincidía con la nav mobile real y tapaba el primer elemento. */}
      {/* `layout: "full"` es literalmente TODO el viewport: sin `max-w`, sin
          `mx-auto` y sin padding lateral. Un calendario con un tope de ancho
          centrado deja dos franjas muertas a los costados, que es justo el
          espacio que la grilla necesita. El padding que cada sección quiera
          se lo pone ella. */}
      <div
        className={`${focusMode ? "pt-8" : "q-app-pad"} ${
          fullWidth ? "w-full pb-0" : "mx-auto max-w-[1080px] px-5 sm:px-8 pb-20"
        }`}
      >
        {focusMode && (
          <button
            onClick={toggleFocusMode}
            className={`fixed top-5 right-5 z-50 p-2.5 rounded-full shadow-lg transition-colors ${
              darkMode
                ? "bg-slate-800 text-white hover:bg-slate-700"
                : "bg-white text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
            }`}
            aria-label="Salir del modo enfoque"
          >
            <FaTimes size={16} />
          </button>
        )}

        {activeSection === "tareas" && (
          <>
            <TaskFilters />
            <TaskList />
          </>
        )}

        {activeSection === "agenda" && <AgendaSection />}
        {activeSection === "nuevaTarea" && <TaskForm />}
        {activeSection === "estadisticas" && <TaskStats />}
        {activeSection === "analizador" && <AdvancedPerformanceAnalyzer />}
        {activeSection === "herramientas" && <HerramientasSection />}

        {/* En la agenda el footer sobra: la grilla ya está dimensionada para
            llenar la ventana, y un pie abajo le agregaría scroll de página
            encima del scroll propio del calendario. */}
        {!fullWidth && (
          <footer className="text-center pt-10 pb-4">
            <span className="q-meta">Lista v3.0</span>
          </footer>
        )}
      </div>
    </div>
  );
};

export default TaskApp;
