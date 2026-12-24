/**
 * Traducción de los `kind` del enum viejo (pre 2026-09-21) al $id del tipo.
 *
 * Lo que protegen estos tests (salió de un bug real, no son assertions vacías):
 * Augusto restauró un backup viejo y sus 7 eventos volvieron a `"fijo"` /
 * `"puntual"`. Nada falló — todos los requests 200 — pero los 3 exámenes
 * "Puntual" quedaron pintados del color de "Fijo" y se volvieron
 * indistinguibles de las clases. Para él, "se borraron".
 *
 * El dato no se perdía: `kindStyleIn` degrada al primer tipo al DIBUJAR. Lo que
 * se perdía era el tipo REAL guardado, porque el restore escribía el string
 * muerto en la base.
 */
import { describe, it, expect } from "vitest";
import { migrateLegacyKind, toKindStyle, EventKindRow, EventKindStyle } from "../../features/events/utils/eventKinds";

const rows: EventKindRow[] = [
  { id: "id-fijo", name: "Fijo", color: "#4F6BED", order: 0 },
  { id: "id-rutina", name: "Rutina", color: "#5C8B7B", order: 1 },
  { id: "id-puntual", name: "Puntual", color: "#D97706", order: 2 },
];
const kinds: EventKindStyle[] = rows.map(toKindStyle);

describe("migrateLegacyKind", () => {
  it("traduce cada valor del enum viejo al id del tipo con ese nombre", () => {
    expect(migrateLegacyKind("fijo", kinds)).toBe("id-fijo");
    expect(migrateLegacyKind("rutina", kinds)).toBe("id-rutina");
    expect(migrateLegacyKind("puntual", kinds)).toBe("id-puntual");
  });

  it("el caso que rompió: un examen 'puntual' NO queda apuntando a Fijo", () => {
    // Antes del fix esto devolvía "puntual", que kindStyleIn degradaba al
    // PRIMER tipo (Fijo) al dibujar: el examen salía azul como una clase.
    const migrado = migrateLegacyKind("puntual", kinds);
    expect(migrado).toBe("id-puntual");
    expect(migrado).not.toBe(kinds[0].id);
  });

  it("deja intacto un id que ya apunta a un tipo existente", () => {
    expect(migrateLegacyKind("id-rutina", kinds)).toBe("id-rutina");
  });

  it("deja intacto un id desconocido en vez de pisarlo con un default", () => {
    // Invariante 10undecies: pisar un huérfano perdería la intención original
    // si ese tipo vuelve a crearse. Se dibuja degradado, pero se GUARDA tal cual.
    expect(migrateLegacyKind("id-de-un-tipo-borrado", kinds)).toBe("id-de-un-tipo-borrado");
  });

  it("no inventa un tipo cuando el usuario renombró o borró el equivalente", () => {
    // Si no hay ningún tipo llamado "Fijo", no hay a dónde traducir: pasa crudo.
    const sinFijo = kinds.filter((k) => k.label !== "Fijo");
    expect(migrateLegacyKind("fijo", sinFijo)).toBe("fijo");
  });

  it("no rompe con lista vacía ni con valores no-string", () => {
    expect(migrateLegacyKind("fijo", [])).toBe("fijo");
    expect(migrateLegacyKind(null, kinds)).toBe("");
    expect(migrateLegacyKind(undefined, kinds)).toBe("");
    expect(migrateLegacyKind(42, kinds)).toBe("");
  });

  it("matchea el nombre sin importar mayúsculas", () => {
    expect(migrateLegacyKind("FIJO", kinds)).toBe("id-fijo");
  });
});
