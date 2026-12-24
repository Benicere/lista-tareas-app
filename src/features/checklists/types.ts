/** Tipos del dominio "checklists". */

export interface ChecklistSubtask {
  id: string;
  text: string;
  completed: boolean;
  createdAt?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
  createdAt?: string;
  subtasks: ChecklistSubtask[];
  expanded?: boolean;
}

export interface Checklist {
  id: string;
  title: string;
  description?: string;
  items: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
  color?: string;
}
