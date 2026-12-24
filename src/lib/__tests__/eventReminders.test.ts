/**
 * Cuando corresponde mandar un aviso.
 *
 * Esta es la lógica que decide a qué hora suena el celular. Los dos errores que
 * importan son opuestos y los dos son graves: avisar tarde (la clase ya
 * empezó) y avisar de más (el mismo aviso una y otra vez). Ambos tienen test.
 */
import { describe, it, expect } from "vitest";
import {
  dueReminders,
  remindBeforeOf,
  hasReminder,
  reminderKey,
  reminderBody,
  MAX_REMIND_BEFORE,
} from "../../features/events/utils/eventReminders";
import { AgendaEvent } from "../../features/events/types";

// 2026-09-15 es martes. La clase empieza 09:00 (540 minutos).
const ev = (over: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id: over.id ?? "e1",
  title: over.title ?? "Clase de Análisis",
  date: over.date ?? "2026-09-15",
  startMinutes: over.startMinutes ?? 540,
  duration: over.duration ?? 120,
  kind: over.kind ?? "fijo",
  notes: over.notes ?? "",
  repeat: over.repeat ?? "none",
  repeatEvery: over.repeatEvery ?? 1,
  repeatUntil: over.repeatUntil ?? "",
  active: over.active ?? true,
  remindBefore: over.remindBefore ?? 0,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
});

describe("cuándo se dispara el aviso", () => {
  it("avisa cuando faltan exactamente los minutos configurados", () => {
    const e = ev({ remindBefore: 15 });
    // 08:45 = 525 → faltan 15 para las 09:00.
    const out = dueReminders([e], "2026-09-15", 525);
    expect(out).toHaveLength(1);
    expect(out[0].minutesUntilStart).toBe(15);
  });

  it("no avisa todavía si falta más que la antelación", () => {
    // 08:30: faltan 30, el aviso es a los 15.
    expect(dueReminders([ev({ remindBefore: 15 })], "2026-09-15", 510)).toEqual([]);
  });

  it("no avisa si el evento ya empezó", () => {
    // Recibir "en 15 minutos tenés clase" con la clase ya empezada es peor
    // que no recibir nada.
    expect(dueReminders([ev({ remindBefore: 15 })], "2026-09-15", 600)).toEqual([]);
  });

  it("un evento sin aviso configurado nunca dispara", () => {
    expect(dueReminders([ev({ remindBefore: 0 })], "2026-09-15", 525)).toEqual([]);
  });
});

describe("la ventana del disparador", () => {
  // El disparador corre cada N minutos, no en el instante exacto: sin ventana
  // un aviso que caía entre dos corridas no se mandaría NUNCA.
  it("atrapa el aviso aunque el disparador no corra en el minuto exacto", () => {
    const e = ev({ remindBefore: 15 });
    // Corre 08:47: el momento exacto (08:45) ya pasó por 2 minutos.
    const out = dueReminders([e], "2026-09-15", 527, 5);
    expect(out).toHaveLength(1);
    expect(out[0].minutesUntilStart).toBe(13);
  });

  it("no se adelanta: fuera de la ventana por arriba no dispara", () => {
    // 08:44, faltan 16 > 15. Mejor tarde que temprano.
    expect(dueReminders([ev({ remindBefore: 15 })], "2026-09-15", 524, 5)).toEqual([]);
  });

  it("no dispara dos veces en corridas consecutivas", () => {
    const e = ev({ remindBefore: 15 });
    // Con ventana de 5, solo una de estas corridas puede atrapar el aviso.
    const corridas = [520, 525, 530, 535].map(
      (min) => dueReminders([e], "2026-09-15", min, 5).length
    );
    expect(corridas.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("con ventana chica tampoco se pierde el aviso justo", () => {
    expect(dueReminders([ev({ remindBefore: 15 })], "2026-09-15", 525, 1)).toHaveLength(1);
  });
});

describe("eventos que se repiten", () => {
  it("avisa la clase de esta semana, no la primera de la cursada", () => {
    // La cursada arrancó en marzo: el aviso es por la aparición de hoy.
    const e = ev({ repeat: "weekly", date: "2026-03-10", remindBefore: 15 });
    const out = dueReminders([e], "2026-09-15", 525);
    expect(out).toHaveLength(1);
    expect(out[0].occurrenceDate).toBe("2026-09-15");
  });

  it("no avisa en un día que no le toca", () => {
    // Miércoles: la cursada es los martes.
    const e = ev({ repeat: "weekly", date: "2026-03-10", remindBefore: 15 });
    expect(dueReminders([e], "2026-09-16", 525)).toEqual([]);
  });

  it("semana de por medio no avisa en la semana salteada", () => {
    const e = ev({ repeat: "weekly", date: "2026-09-15", repeatEvery: 2, remindBefore: 15 });
    expect(dueReminders([e], "2026-09-22", 525)).toEqual([]);
    expect(dueReminders([e], "2026-09-29", 525)).toHaveLength(1);
  });

  it("una repetición apagada no avisa", () => {
    // Apagar la cursada tiene que callar el celular, no solo esconderla.
    const e = ev({ repeat: "weekly", date: "2026-03-10", remindBefore: 15, active: false });
    expect(dueReminders([e], "2026-09-15", 525)).toEqual([]);
  });

  it("después del corte deja de avisar", () => {
    const e = ev({
      repeat: "weekly", date: "2026-03-10", remindBefore: 15, repeatUntil: "2026-07-01",
    });
    expect(dueReminders([e], "2026-09-15", 525)).toEqual([]);
  });
});

describe("avisos que cruzan la medianoche", () => {
  it("un aviso de 1 día antes apunta al evento de mañana", () => {
    // El caso que rompe si solo se miran los eventos de hoy.
    const e = ev({ date: "2026-09-16", remindBefore: 1440 });
    const out = dueReminders([e], "2026-09-15", 540);
    expect(out).toHaveLength(1);
    expect(out[0].occurrenceDate).toBe("2026-09-16");
    expect(out[0].minutesUntilStart).toBe(1440);
  });

  it("un aviso de 2 horas para un evento de las 00:30 suena el día anterior", () => {
    // 22:30 de hoy → el evento es a las 00:30 de mañana.
    const e = ev({ date: "2026-09-16", startMinutes: 30, remindBefore: 120 });
    const out = dueReminders([e], "2026-09-15", 1350);
    expect(out).toHaveLength(1);
    expect(out[0].minutesUntilStart).toBe(120);
  });

  it("no avisa por un evento de ayer", () => {
    expect(dueReminders([ev({ date: "2026-09-14", remindBefore: 15 })], "2026-09-15", 525)).toEqual([]);
  });
});

describe("saneo de la antelación", () => {
  it("un dato viejo sin el campo no avisa", () => {
    // Una agenda que ya existía no puede empezar a sonar sola.
    expect(remindBeforeOf({} as never)).toBe(0);
    expect(hasReminder(ev())).toBe(false);
  });

  it("un valor negativo avisaría DESPUÉS del evento: cae a 0", () => {
    expect(remindBeforeOf({ remindBefore: -30 })).toBe(0);
    expect(remindBeforeOf({ remindBefore: NaN })).toBe(0);
  });

  it("se topea en una semana", () => {
    expect(remindBeforeOf({ remindBefore: 999999 })).toBe(MAX_REMIND_BEFORE);
  });
});

describe("la marca de ya-avisado", () => {
  it("es por aparición, no por evento", () => {
    // Si fuera por evento, una clase semanal avisaría solo la primera vez.
    expect(reminderKey("abc", "2026-09-15", 540)).not.toBe(reminderKey("abc", "2026-09-22", 540));
  });

  it("es determinística: el mismo aviso da la misma clave", () => {
    expect(reminderKey("abc", "2026-09-15", 540)).toBe(reminderKey("abc", "2026-09-15", 540));
  });

  it("cambia si el evento se mueve de hora el mismo dia", () => {
    // Bug real: si la clase de las 9 se pasa a las 11 DESPUES de que su aviso
    // ya salio, la marca vieja tapaba al aviso nuevo y no sonaba nada.
    const antes = reminderKey("abc", "2026-09-15", 540);  // 09:00
    const despues = reminderKey("abc", "2026-09-15", 660); // 11:00
    expect(antes).not.toBe(despues);
  });

  it("entra en un $id de Appwrite (36 chars, solo [a-zA-Z0-9_])", () => {
    // Bug real: `${uuid}_${yyyy-MM-dd}` daba 47 chars y llevaba guiones, así
    // que Appwrite rechazaba el documento y el aviso moría con un 500.
    const key = reminderKey("550e8400-e29b-41d4-a716-446655440000", "2026-09-15", 540);
    expect(key.length).toBeLessThanOrEqual(36);
    // El peor caso: el ultimo minuto del dia, que es el numero mas largo.
    const peor = reminderKey("550e8400-e29b-41d4-a716-446655440000", "2026-12-31", 1439);
    expect(peor.length).toBeLessThanOrEqual(36);
    expect(peor).toMatch(/^[a-zA-Z0-9_]+$/);
    expect(key).toMatch(/^[a-zA-Z0-9_]+$/);
    expect(key).not.toMatch(/^_/);
  });

  it("dos eventos distintos no colisionan en la misma fecha", () => {
    const a = reminderKey("550e8400-e29b-41d4-a716-446655440000", "2026-09-15", 540);
    const b = reminderKey("660e8400-e29b-41d4-a716-446655440000", "2026-09-15", 540);
    expect(a).not.toBe(b);
  });

  it("un id corto o raro sigue dando una clave válida", () => {
    const key = reminderKey("abc", "2026-09-15", 540);
    expect(key).toMatch(/^[a-zA-Z0-9_]+$/);
    expect(key.length).toBeLessThanOrEqual(36);
  });
});

describe("el texto del aviso", () => {
  it("dice cuánto falta en lenguaje natural", () => {
    expect(reminderBody(15)).toBe("Empieza en 15 minutos");
    expect(reminderBody(1)).toBe("Empieza en 1 minuto");
    expect(reminderBody(60)).toBe("Empieza en 1 hora");
    expect(reminderBody(120)).toBe("Empieza en 2 horas");
    expect(reminderBody(90)).toBe("Empieza en 1 h 30 min");
    expect(reminderBody(1440)).toBe("Empieza en 1 día");
  });

  it("no dice 'en -5 minutos'", () => {
    expect(reminderBody(0)).toBe("Empieza ahora");
    expect(reminderBody(-3)).toBe("Empieza ahora");
  });
});

describe("varios eventos a la vez", () => {
  it("devuelve todos los que caen en la ventana", () => {
    const a = ev({ id: "a", startMinutes: 540, remindBefore: 15 });
    const b = ev({ id: "b", startMinutes: 540, remindBefore: 15, title: "Otra cosa" });
    const c = ev({ id: "c", startMinutes: 900, remindBefore: 15 });
    const out = dueReminders([a, b, c], "2026-09-15", 525);
    expect(out.map((r) => r.event.id).sort()).toEqual(["a", "b"]);
  });

  it("una lista vacía no rompe", () => {
    expect(dueReminders([], "2026-09-15", 525)).toEqual([]);
  });

  it("una fecha de hoy inválida no rompe", () => {
    expect(dueReminders([ev({ remindBefore: 15 })], "no-es-fecha", 525)).toEqual([]);
  });
});
