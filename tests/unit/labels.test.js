import { describe, expect, it } from "vitest";
import { actionLabel, entityLabel } from "../../src/labels";

describe("etiquetas de auditoría", () => {
  it("traduce las acciones y los recursos conocidos", () => {
    expect(actionLabel("gap_priority_overridden")).toBe("Prioridad modificada");
    expect(entityLabel("evaluation_run")).toBe("Evaluación");
  });

  it("presenta legible un código sin etiqueta y tolera valores vacíos", () => {
    expect(actionLabel("nueva_accion_futura")).toBe("Nueva accion futura");
    expect(entityLabel("tipo_nuevo")).toBe("Tipo nuevo");
    expect(actionLabel(null)).toBe("—");
    expect(entityLabel("")).toBe("—");
  });
});
