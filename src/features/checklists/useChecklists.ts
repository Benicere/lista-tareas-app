import { Dispatch, SetStateAction } from "react";
import { Checklist, ChecklistItem, ChecklistSubtask } from "./types";
import { generateTaskId } from "../tasks/utils/taskId";

const now = (): string => new Date().toISOString();

const reorderArr = <T,>(arr: T[], from: number, to: number): T[] => {
  const result = Array.from(arr);
  const [removed] = result.splice(from, 1);
  result.splice(to, 0, removed);
  return result;
};

/**
 * Encapsula todas las operaciones de checklists.
 * Solo depende de [checklists, setChecklists]; no toca tareas ni UI.
 *
 * Antes: ~250 lineas dispersas en TaskContext.
 * Ahora: una sola unidad coherente que un humano abre y entiende.
 */
export const useChecklists = (
  checklists: Checklist[],
  setChecklists: Dispatch<SetStateAction<Checklist[]>>
) => {
  // ---------- Checklists (top level) ----------

  const addChecklist = (
    checklist: Omit<Checklist, "id" | "createdAt" | "updatedAt">
  ): void => {
    const stamp = now();
    setChecklists((prev) => [
      ...prev,
      { ...checklist, id: generateTaskId("checklist"), createdAt: stamp, updatedAt: stamp },
    ]);
  };

  const updateChecklist = (id: string, updates: Partial<Checklist>): void => {
    setChecklists((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updates, updatedAt: now() } : c))
    );
  };

  const removeChecklist = (id: string): void => {
    setChecklists((prev) => prev.filter((c) => c.id !== id));
  };

  const reorderChecklists = (startIndex: number, endIndex: number): void => {
    setChecklists((prev) => reorderArr(prev, startIndex, endIndex));
  };

  // ---------- Items ----------

  const updateItems = (
    checklistId: string,
    fn: (items: ChecklistItem[]) => ChecklistItem[]
  ): void => {
    setChecklists((prev) =>
      prev.map((c) =>
        c.id === checklistId ? { ...c, items: fn(c.items), updatedAt: now() } : c
      )
    );
  };

  const addChecklistItem = (checklistId: string, text: string): void => {
    if (!text.trim()) return;
    const newItem: ChecklistItem = {
      id: generateTaskId("item"),
      text: text.trim(),
      completed: false,
      createdAt: now(),
      subtasks: [],
      expanded: false,
    };
    updateItems(checklistId, (items) => [...items, newItem]);
  };

  const updateChecklistItem = (
    checklistId: string,
    itemId: string,
    text: string
  ): void => {
    updateItems(checklistId, (items) =>
      items.map((i) => (i.id === itemId ? { ...i, text: text.trim() } : i))
    );
  };

  const toggleChecklistItem = (checklistId: string, itemId: string): void => {
    updateItems(checklistId, (items) =>
      items.map((i) => (i.id === itemId ? { ...i, completed: !i.completed } : i))
    );
  };

  const removeChecklistItem = (checklistId: string, itemId: string): void => {
    updateItems(checklistId, (items) => items.filter((i) => i.id !== itemId));
  };

  const reorderChecklistItems = (
    checklistId: string,
    startIndex: number,
    endIndex: number
  ): void => {
    updateItems(checklistId, (items) => reorderArr(items, startIndex, endIndex));
  };

  const toggleChecklistItemExpanded = (
    checklistId: string,
    itemId: string
  ): void => {
    updateItems(checklistId, (items) =>
      items.map((i) => (i.id === itemId ? { ...i, expanded: !i.expanded } : i))
    );
  };

  // ---------- Subtasks dentro de items ----------

  const updateItemSubtasks = (
    checklistId: string,
    itemId: string,
    fn: (subs: ChecklistSubtask[]) => ChecklistSubtask[]
  ): void => {
    updateItems(checklistId, (items) =>
      items.map((i) => (i.id === itemId ? { ...i, subtasks: fn(i.subtasks || []) } : i))
    );
  };

  const addChecklistSubtask = (
    checklistId: string,
    itemId: string,
    text: string
  ): void => {
    if (!text.trim()) return;
    const newSubtask: ChecklistSubtask = {
      id: generateTaskId("subtask"),
      text: text.trim(),
      completed: false,
      createdAt: now(),
    };
    // Auto-expandir el item al agregar subtarea
    updateItems(checklistId, (items) =>
      items.map((i) =>
        i.id === itemId
          ? { ...i, subtasks: [...(i.subtasks || []), newSubtask], expanded: true }
          : i
      )
    );
  };

  const updateChecklistSubtask = (
    checklistId: string,
    itemId: string,
    subtaskId: string,
    text: string
  ): void => {
    updateItemSubtasks(checklistId, itemId, (subs) =>
      subs.map((s) => (s.id === subtaskId ? { ...s, text: text.trim() } : s))
    );
  };

  const toggleChecklistSubtask = (
    checklistId: string,
    itemId: string,
    subtaskId: string
  ): void => {
    updateItemSubtasks(checklistId, itemId, (subs) =>
      subs.map((s) =>
        s.id === subtaskId ? { ...s, completed: !s.completed } : s
      )
    );
  };

  const removeChecklistSubtask = (
    checklistId: string,
    itemId: string,
    subtaskId: string
  ): void => {
    updateItemSubtasks(checklistId, itemId, (subs) =>
      subs.filter((s) => s.id !== subtaskId)
    );
  };

  const reorderChecklistSubtasks = (
    checklistId: string,
    itemId: string,
    startIndex: number,
    endIndex: number
  ): void => {
    updateItemSubtasks(checklistId, itemId, (subs) =>
      reorderArr(subs, startIndex, endIndex)
    );
  };

  return {
    addChecklist,
    updateChecklist,
    removeChecklist,
    reorderChecklists,
    addChecklistItem,
    updateChecklistItem,
    toggleChecklistItem,
    removeChecklistItem,
    reorderChecklistItems,
    toggleChecklistItemExpanded,
    addChecklistSubtask,
    updateChecklistSubtask,
    toggleChecklistSubtask,
    removeChecklistSubtask,
    reorderChecklistSubtasks,
  };
};
