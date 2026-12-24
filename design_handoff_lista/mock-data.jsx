// Datos mock compartidos por las 4 direcciones visuales.
// Tareas realistas, en español, con la mezcla de campos del modelo real.

const TASKS = [
  {
    id: "T-001",
    text: "Terminar el ensayo sobre IA aplicada a educación",
    done: false,
    category: "Trabajo",
    priority: "alta",
    dueDate: "2026-05-10", // hoy
    notes: "Revisar el feedback de Mariana antes de cerrar.",
    estimatedTime: 180,
    actualTime: 95,
    timeTracking: true,
    subtasks: [
      { id: "s1", text: "Esquema y bullets", done: true },
      { id: "s2", text: "Primer borrador", done: true },
      { id: "s3", text: "Citas y referencias", done: false },
      { id: "s4", text: "Pasada de edición", done: false },
    ],
  },
  {
    id: "T-002",
    text: "Llamar a mamá",
    done: false,
    category: "Personal",
    priority: "media",
    dueDate: "2026-05-10",
    notes: "",
    estimatedTime: 15,
    actualTime: 0,
    subtasks: [],
  },
  {
    id: "T-003",
    text: "Refactor del módulo de checklists",
    done: false,
    category: "Trabajo",
    priority: "alta",
    dueDate: "2026-05-09", // atrasada
    notes: "Extraer el state de subtareas a un hook.",
    estimatedTime: 120,
    actualTime: 60,
    subtasks: [
      { id: "s1", text: "Mover lógica a useChecklists", done: true },
      { id: "s2", text: "Tests del flujo de reorden", done: false },
    ],
  },
  {
    id: "T-004",
    text: "Comprar regalo de cumple para Lu",
    done: false,
    category: "Personal",
    priority: "media",
    dueDate: "2026-05-13",
    notes: "Pensé en un libro o algo de cerámica.",
    estimatedTime: 45,
    actualTime: 0,
    subtasks: [],
  },
  {
    id: "T-005",
    text: "Sesión de gym — piernas",
    done: true,
    completedAt: "2026-05-10T08:20:00",
    category: "Salud",
    priority: "baja",
    dueDate: "2026-05-10",
    notes: "",
    estimatedTime: 60,
    actualTime: 65,
    subtasks: [],
  },
  {
    id: "T-006",
    text: "Pagar el alquiler",
    done: true,
    completedAt: "2026-05-09T19:10:00",
    category: "Personal",
    priority: "alta",
    dueDate: "2026-05-09",
    notes: "",
    estimatedTime: 10,
    actualTime: 8,
    subtasks: [],
  },
  {
    id: "T-007",
    text: "Leer 30 páginas de 'The Pragmatic Programmer'",
    done: false,
    category: "Aprendizaje",
    priority: "baja",
    dueDate: "2026-05-12",
    notes: "Capítulo de DRY y ortogonalidad.",
    estimatedTime: 45,
    actualTime: 0,
    subtasks: [],
  },
  {
    id: "T-008",
    text: "Responder mail a recursos humanos",
    done: false,
    category: "Trabajo",
    priority: "media",
    dueDate: "2026-05-11",
    notes: "",
    estimatedTime: 20,
    actualTime: 0,
    subtasks: [],
  },
];

const STATS = {
  total: 8,
  completed: 2,
  pending: 6,
  overdue: 1,
  completionRate: 25,
  // Hora del día x productividad
  hourly: [0,0,0,0,0,0,1,2,4,6,5,3,2,4,7,6,4,3,5,4,2,1,0,0],
  // Últimos 14 días
  weekly: [3,5,4,6,8,7,5,4,6,9,7,5,6,2],
  categoryDistribution: { Trabajo: 4, Personal: 3, Salud: 1, Aprendizaje: 1 },
  priorityDistribution: { alta: 3, media: 3, baja: 2 },
};

const CATEGORIES = ["Trabajo", "Personal", "Salud", "Aprendizaje"];

Object.assign(window, { TASKS, STATS, CATEGORIES });
