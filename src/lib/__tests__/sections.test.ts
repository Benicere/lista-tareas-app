/**
 * Las secciones son UN dato en UN solo lugar (app/sections.ts): de ahi leen el
 * nav, el drawer, el ancho de cada seccion y la validacion del hash de la URL.
 *
 * El hash entro cuando un F5 en la Agenda devolvia a Tareas. Como ahora la URL
 * decide que seccion se muestra, lo que llegue por ahi es entrada del usuario:
 * un `#loquesea` escrito a mano no puede dejar la app en una seccion que no
 * existe.
 */
import { describe, it, expect } from "vitest";
import {
  ALL_SECTIONS,
  NAV_AGENDA,
  NAV_TAREAS,
  DEFAULT_SECTION,
  sectionById,
  isSectionId,
} from "../../app/sections";

describe("secciones de la app", () => {
  it("ALL_SECTIONS es la union de los dos grupos, sin perder ninguna", () => {
    expect(ALL_SECTIONS).toHaveLength(NAV_AGENDA.length + NAV_TAREAS.length);
  });

  it("no hay ids repetidos", () => {
    const ids = ALL_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("toda seccion tiene id, label e icono", () => {
    for (const s of ALL_SECTIONS) {
      expect(s.id.trim()).not.toBe("");
      expect(s.label.trim()).not.toBe("");
      expect(s.icon).toBeTruthy();
    }
  });

  it("la seccion por defecto existe de verdad", () => {
    // Si alguien renombra "tareas", esto avisa en vez de dejar la app
    // arrancando en una seccion inexistente.
    expect(isSectionId(DEFAULT_SECTION)).toBe(true);
  });

  it("`short` solo esta donde de verdad difiere de `label`", () => {
    // Repetir el mismo texto en los dos obliga a renombrar en dos lugares.
    for (const s of ALL_SECTIONS) {
      if (s.short !== undefined) expect(s.short).not.toBe(s.label);
    }
  });

  describe("isSectionId — valida lo que llega por la URL", () => {
    it("acepta las secciones reales", () => {
      for (const s of ALL_SECTIONS) expect(isSectionId(s.id)).toBe(true);
    });

    it("rechaza cualquier otra cosa", () => {
      for (const basura of ["", " ", "borrartodo", "TAREAS", "agenda ", "../x", "<script>"]) {
        expect(isSectionId(basura)).toBe(false);
      }
    });
  });

  describe("sectionById", () => {
    it("encuentra la seccion", () => {
      expect(sectionById("agenda")?.label).toBe("Agenda");
    });

    it("devuelve undefined en vez de romper con un id inventado", () => {
      expect(sectionById("noexiste")).toBeUndefined();
    });
  });

  it("la agenda es la que pide todo el ancho", () => {
    // El ancho se declara junto a la seccion, no con un `=== "agenda"` suelto.
    expect(sectionById("agenda")?.layout).toBe("full");
    expect(sectionById("tareas")?.layout).toBeUndefined();
  });
});
