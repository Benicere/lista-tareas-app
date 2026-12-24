import { useEffect } from 'react';
import { useTaskContext } from '../context/TaskContext';

export const useKeyboardShortcuts = () => {
  const { undo, redo, canUndo, canRedo } = useTaskContext();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ctrl+Z para deshacer
      if (event.ctrlKey && event.key === 'z' && !event.shiftKey) {
        event.preventDefault();
        if (canUndo) {
          undo();
        }
      }
      
      // Ctrl+Y o Ctrl+Shift+Z para rehacer
      if ((event.ctrlKey && event.key === 'y') || 
          (event.ctrlKey && event.shiftKey && event.key === 'Z')) {
        event.preventDefault();
        if (canRedo) {
          redo();
        }
      }
    };

    // Agregar el event listener
    document.addEventListener('keydown', handleKeyDown);

    // Limpiar el event listener al desmontar
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [undo, redo, canUndo, canRedo]);
};
