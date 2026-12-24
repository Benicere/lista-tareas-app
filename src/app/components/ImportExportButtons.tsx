import React, { useRef } from 'react';
import { FaDownload, FaUpload } from 'react-icons/fa';
import { useTaskContext } from '../context/TaskContext';
import { isValidTaskArray } from '../../features/tasks/utils/importValidation';

interface ChecklistItemData {
  id: string;
  text: string;
  completed: boolean;
  subtasks: Array<{
    id: string;
    text: string;
    completed: boolean;
  }>;
}

interface ChecklistData {
  id: string;
  title: string;
  items: ChecklistItemData[];
  createdAt: string;
  updatedAt: string;
}

interface AllData {
  tasks: any[];
  checklists: ChecklistData[];
  categories: string[];
  // Opcional: los backups anteriores a la agenda (version 1.0) no lo traen.
  events?: any[];
}

interface ImportExportButtonsProps {
  type: 'tasks' | 'checklists' | 'all';
  className?: string;
}

const ImportExportButtons: React.FC<ImportExportButtonsProps> = ({ type, className = '' }) => {
  const {
    importTasks,
    exportTasks,
    importChecklists,
    exportChecklists,
    importAllData,
    exportAllData,
    activeList,
  } = useTaskContext();

  // Etiqueta de la lista donde van a caer las tareas importadas (la activa).
  const targetListLabel =
    activeList === "checklists" || activeList === "hoy" ? "Hoy"
    : activeList === "mañana" ? "Mañana"
    : `Lista ${activeList}`;
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateChecklistData = (data: unknown): data is ChecklistData[] => {
    if (!Array.isArray(data)) return false;
    
    return data.every(item => 
      item && 
      typeof item === 'object' &&
      typeof (item as ChecklistData).id === 'string' &&
      typeof (item as ChecklistData).title === 'string' &&
      Array.isArray((item as ChecklistData).items) &&
      typeof (item as ChecklistData).createdAt === 'string' &&
      typeof (item as ChecklistData).updatedAt === 'string' &&
      // Validar que cada item tenga subtasks
      (item as ChecklistData).items.every((checklistItem: unknown) => 
        checklistItem && 
        typeof checklistItem === 'object' &&
        typeof (checklistItem as ChecklistItemData).id === 'string' &&
        typeof (checklistItem as ChecklistItemData).text === 'string' &&
        typeof (checklistItem as ChecklistItemData).completed === 'boolean' &&
        Array.isArray((checklistItem as ChecklistItemData).subtasks) &&
        // Validar que cada subtarea tenga la estructura correcta
        (checklistItem as ChecklistItemData).subtasks.every((subtask: unknown) =>
          subtask &&
          typeof subtask === 'object' &&
          typeof (subtask as any).id === 'string' &&
          typeof (subtask as any).text === 'string' &&
          typeof (subtask as any).completed === 'boolean'
        )
      )
    );
  };

  const validateAllData = (data: unknown): data is AllData => {
    if (!data || typeof data !== 'object') return false;
    const d = data as AllData;
    // `events` solo se valida si viene: un backup 1.0 es legítimo sin él.
    if (d.events !== undefined && !Array.isArray(d.events)) return false;
    return Array.isArray(d.tasks) &&
           Array.isArray(d.checklists) &&
           Array.isArray(d.categories);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validar extensión del archivo
    if (!file.name.toLowerCase().endsWith('.json')) {
      alert('Por favor selecciona un archivo JSON válido.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const data = JSON.parse(content) as unknown;

        if (type === 'tasks') {
          if (isValidTaskArray(data)) {
            importTasks(data as any);
            alert(`✅ ${(data as any).length} tareas agregadas a "${targetListLabel}" (se mantuvieron las existentes)`);
          } else {
            alert('❌ Formato de archivo inválido. Debe ser un array de tareas con la estructura correcta.');
          }
        } else if (type === 'checklists') {
          if (validateChecklistData(data)) {
            importChecklists(data);
            alert(`✅ ${data.length} checklists agregadas correctamente (se mantuvieron las existentes)`);
          } else {
            alert('❌ Formato de archivo inválido. Debe ser un array de checklists con la estructura correcta.');
          }
        } else if (type === 'all') {
          if (validateAllData(data)) {
            importAllData(data);
            const eventosMsg = data.events?.length ? `\n- ${data.events.length} eventos de agenda` : '';
            alert(`✅ Datos agregados correctamente (se mantuvieron los existentes):\n- ${data.tasks.length} tareas\n- ${data.checklists.length} checklists\n- ${data.categories.length} categorías${eventosMsg}`);
          } else {
            alert('❌ Formato de archivo inválido. Debe contener tasks, checklists y categories con la estructura correcta.');
          }
        }
      } catch (error) {
        console.error('Error al procesar archivo:', error);
        alert('❌ Error al procesar el archivo. Asegúrate de que sea un JSON válido y esté bien formateado.');
      }
    };
    reader.readAsText(file);
    
    // Limpiar el input para permitir cargar el mismo archivo nuevamente
    event.target.value = '';
  };

  const handleExport = () => {
    if (type === 'tasks') {
      exportTasks();
    } else if (type === 'checklists') {
      exportChecklists();
    } else if (type === 'all') {
      exportAllData();
    }
  };

  const getButtonText = () => {
    switch (type) {
      case 'tasks':
        return 'Tareas';
      case 'checklists':
        return 'Checklists';
      case 'all':
        return 'Todos los Datos';
      default:
        return 'Datos';
    }
  };


  const iconBtnClass = "flex items-center justify-center w-8 h-8 rounded-lg border-none cursor-pointer transition-colors text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]";

  return (
    <div className={`flex gap-0.5 ${className}`}>
      <button
        onClick={() => fileInputRef.current?.click()}
        className={iconBtnClass}
        title={`Importar ${getButtonText()}`}
      >
        <FaUpload size={13} />
      </button>

      <button
        onClick={handleExport}
        className={iconBtnClass}
        title={`Exportar ${getButtonText()}`}
      >
        <FaDownload size={13} />
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileUpload}
        className="hidden"
      />
    </div>
  );
};

export default ImportExportButtons;
