import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AssetsView,
  RequirementAssetsPanel,
  RequirementAssignmentsPanel,
  RequirementEditPanel,
  RequirementEvidencePanel,
} from "../../src/compliance";
import { ASSET, auditor, bareRequirement, operative, requirement } from "../support/fixtures";
import { installFakeApi, reply } from "../support/fakeApi";

function setup(element) {
  const api = installFakeApi();
  const onToast = vi.fn();
  const onChanged = vi.fn(async () => {});
  const user = userEvent.setup();
  const view = render(React.cloneElement(element, { onToast, onChanged }));
  return { api, onToast, onChanged, user, ...view };
}

describe("edición del requisito", () => {
  it("envía la corrección con controles y evidencias por línea", async () => {
    const { api, onToast, onChanged, user } = setup(<RequirementEditPanel req={requirement()} documentId="doc-1" />);
    expect(screen.getByText("Este requisito tiene ajustes manuales.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1.1.1")).toBeInTheDocument();

    const [controls, evidence] = screen.getAllByRole("textbox").slice(-2);
    await user.clear(controls);
    await user.type(controls, "MFA{enter}{enter}  VPN  ");
    await user.type(evidence, "{enter}Política");
    await user.click(screen.getByRole("button", { name: "Guardar corrección" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.last("PATCH", /requirements\/REQ-1$/).body).toMatchObject({
      reference: "1.1.1",
      section: "Gestión de accesos",
      expected_controls: ["MFA", "VPN"],
      required_evidence: ["Configuración del IdP", "Política"],
    });
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining("Requisito actualizado"));
  });

  it("informa errores y admite requisitos sin referencia ni sección", async () => {
    const req = bareRequirement("REQ-2", "", { identidad_normativa: {}, controles_esperados: "no-lista" });
    const { api, onToast, user } = setup(<RequirementEditPanel req={req} documentId="doc-1" />);
    api.on("PATCH", /requirements\/REQ-2$/, reply(422, { detail: "Texto obligatorio" }));
    await user.type(screen.getAllByRole("textbox")[0], "9.9");
    await user.type(screen.getAllByRole("textbox")[1], "Sección");
    await user.click(screen.getByRole("button", { name: "Guardar corrección" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Texto obligatorio"));
  });
});

describe("asignación de responsables", () => {
  it("permite al auditor asignar operativos con consigna y fecha", async () => {
    const { api, onToast, user } = setup(
      <RequirementAssignmentsPanel req={requirement()} documentId="doc-1" user={auditor} />,
    );
    const pedro = await screen.findByText("Pedro Operativo");
    await user.click(pedro);
    await user.click(screen.getByText("Lucía Operativa", { selector: "label strong" }));
    await user.clear(screen.getByDisplayValue("Subir la configuración"));
    await user.type(screen.getAllByRole("textbox")[0], "Nueva consigna");
    await user.clear(screen.getByDisplayValue("2026-12-31"));
    await user.click(screen.getByRole("button", { name: "Guardar asignación" }));

    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Responsables actualizados."));
    expect(api.last("PUT", /assignments$/).body).toEqual({
      user_ids: [3],
      instructions: "Nueva consigna",
      due_date: null,
    });
    expect(screen.getByText("Seguimiento de responsables")).toBeInTheDocument();
    expect(screen.getByText("En curso")).toBeInTheDocument();

    api.on("PUT", /assignments$/, reply(422, { detail: "Usuario inválido" }));
    await user.click(screen.getByRole("button", { name: "Guardar asignación" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Usuario inválido"));
  });

  it("muestra estados vacíos y errores de la lista de operativos", async () => {
    const api = installFakeApi();
    api.on("GET", /assignees$/, reply(500, { detail: "No disponible" }));
    const onToast = vi.fn();
    render(
      <RequirementAssignmentsPanel
        req={bareRequirement("REQ-2", "1.2")}
        documentId="doc-1"
        user={auditor}
        onToast={onToast}
        onChanged={vi.fn()}
      />,
    );
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("No disponible"));
    expect(screen.getByText(/No hay usuarios operativos activos/)).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay responsables asignados.")).toBeInTheDocument();
  });

  it("permite al operativo responder su asignación", async () => {
    const pending = requirement({
      asignaciones: [{ user_id: 2, display_name: "Lucía", username: "l", instructions: "", response: "" }],
    });
    const { api, onToast, user } = setup(
      <RequirementAssignmentsPanel req={pending} documentId="doc-1" user={operative} />,
    );
    expect(screen.getByText("No hay una consigna adicional.")).toBeInTheDocument();
    expect(screen.queryByText("Seguimiento de responsables")).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Describí el avance/), "Configuración aplicada");
    await user.click(screen.getByRole("button", { name: "Guardar respuesta" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Respuesta guardada."));
    expect(api.last("PATCH", /assignments\/me$/).body).toEqual({ response: "Configuración aplicada" });

    api.on("PATCH", /assignments\/me$/, reply(404, { detail: "No tenés este requisito asignado" }));
    await user.click(screen.getByRole("button", { name: "Guardar respuesta" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("No tenés este requisito asignado"));
  });
});

describe("evidencias del requisito", () => {
  it("carga, descarga y revisa evidencias", async () => {
    const reviewed = requirement({
      evidencias: [
        ...requirement().evidencias,
        {
          id: "ev-2",
          original_filename: "grande.zip",
          size_bytes: 5 * 1024 * 1024,
          uploaded_by_name: null,
          created_at: null,
          status: "observed",
          review_note: "Incompleta",
          description: "",
        },
        { id: "ev-3", original_filename: "chico.txt", size_bytes: 10, status: "estado-raro" },
      ],
    });
    const { api, onToast, user } = setup(<RequirementEvidencePanel req={reviewed} documentId="doc-1" user={auditor} />);
    expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
    expect(screen.getByText(/5\.0 MB · Usuario · —/)).toBeInTheDocument();
    expect(screen.getByText(/10 B/)).toBeInTheDocument();
    expect(screen.getByText("Incompleta")).toBeInTheDocument();
    expect(screen.getByText("estado-raro")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Cargar evidencia" })).toBeDisabled();
    await user.upload(
      document.querySelector('input[type="file"]'),
      new File(["log"], "registro.txt", { type: "text/plain" }),
    );
    await user.type(screen.getByPlaceholderText("Descripción breve de la evidencia"), "Registro de accesos");
    await user.click(screen.getByRole("button", { name: "Cargar evidencia" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evidencia cargada."));
    expect(api.last("POST", /evidence$/).body.get("description")).toBe("Registro de accesos");

    api.on("POST", /requirements\/REQ-1\/evidence$/, reply(415, { detail: "Tipo no admitido" }));
    await user.upload(
      document.querySelector('input[type="file"]'),
      new File(["x"], "falsa.pdf", { type: "application/pdf" }),
    );
    await user.click(screen.getByRole("button", { name: "Cargar evidencia" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Tipo no admitido"));

    await user.click(screen.getAllByRole("button", { name: "Descargar y verificar" })[0]);
    await waitFor(() => expect(api.last("GET", /evidence\/ev-1\/download/)).toBeTruthy());

    const first = screen.getByText("mfa.pdf").closest("article");
    await user.selectOptions(within(first).getByRole("combobox"), "rejected");
    await user.type(within(first).getByPlaceholderText("Observación de revisión"), "Ilegible");
    await user.click(within(first).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Revisión de evidencia guardada."));
    expect(api.last("PATCH", /review$/).body).toEqual({ status: "rejected", review_note: "Ilegible" });

    api.on("PATCH", /review$/, reply(404, { detail: "Evidencia no encontrada" }));
    await user.click(within(first).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evidencia no encontrada"));
  });

  it("muestra solo la lista a quien no puede cargar", () => {
    installFakeApi();
    const viewer = { ...operative, permissions: ["documents:read"] };
    render(
      <RequirementEvidencePanel
        req={bareRequirement("REQ-2", "1.2")}
        documentId="doc-1"
        user={viewer}
        onToast={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByText("Adjuntar evidencia")).not.toBeInTheDocument();
    expect(screen.getByText("Todavía no se adjuntaron evidencias.")).toBeInTheDocument();
  });
});

describe("activos del requisito", () => {
  it("filtra el inventario y guarda la asociación", async () => {
    const { api, onToast, user } = setup(
      <RequirementAssetsPanel req={requirement()} documentId="doc-1" user={auditor} />,
    );
    expect(await screen.findByText("APP-002 · Home banking")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Procesa tarjetas")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Buscar por código/), "canales");
    expect(screen.queryByText("SRV-001 · Servidor de pagos", { selector: "label strong" })).not.toBeInTheDocument();
    await user.click(screen.getByText("APP-002 · Home banking"));
    await user.clear(screen.getByPlaceholderText(/Buscar por código/));
    await user.click(screen.getByText("SRV-001 · Servidor de pagos", { selector: "label strong" }));
    await user.click(screen.getByRole("button", { name: "Guardar asociación" }));

    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Activos asociados al requisito."));
    expect(api.last("PUT", /assets$/).body).toEqual({ asset_ids: ["asset-2"], reason: "Procesa tarjetas" });

    api.on("PUT", /\/assets$/, reply(422, { detail: "Activos repetidos" }));
    await user.click(screen.getByRole("button", { name: "Guardar asociación" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Activos repetidos"));
  });

  it("indica que falta el inventario o que no hay activos asociados", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/assets$/, reply(500, { detail: "Sin inventario" }));
    const onToast = vi.fn();
    render(
      <RequirementAssetsPanel
        req={bareRequirement("REQ-2", "1.2")}
        documentId="doc-1"
        user={auditor}
        onToast={onToast}
        onChanged={vi.fn()}
      />,
    );
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Sin inventario"));
    expect(screen.getByText("No hay activos asociados.")).toBeInTheDocument();
    expect(screen.getByText(/Primero importá el inventario/)).toBeInTheDocument();
  });

  it("no ofrece edición a roles sin permiso", () => {
    installFakeApi();
    render(
      <RequirementAssetsPanel
        req={requirement()}
        documentId="doc-1"
        user={operative}
        onToast={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByText("Editar asociación")).not.toBeInTheDocument();
  });
});

describe("inventario de activos", () => {
  it("filtra, resume e importa el inventario", async () => {
    const { api, onToast, user } = setup(<AssetsView user={auditor} />);
    await screen.findByText("SRV-001");
    expect(screen.getByText("2 de 2")).toBeInTheDocument();

    const selects = screen.getAllByRole("combobox");
    for (const [index, value] of [
      [0, "qa"],
      [1, "aplicacion"],
      [2, "Canales"],
      [3, "low"],
    ]) {
      await user.selectOptions(selects[index], value);
      expect(screen.getByText("1 de 2")).toBeInTheDocument();
    }
    await user.selectOptions(selects[3], "critical");
    expect(screen.getByText("No hay activos para mostrar.")).toBeInTheDocument();
    for (const select of selects) await user.selectOptions(select, "todos");
    await user.type(screen.getByPlaceholderText(/Buscar activo/), "pagos");
    expect(screen.getByText("1 de 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Descargar plantilla CSV" }));
    await waitFor(() => expect(api.last("GET", /template\.csv$/)).toBeTruthy());

    await user.upload(
      document.querySelector('input[accept=".csv,text/csv"]'),
      new File(["csv"], "activos.csv", { type: "text/csv" }),
    );
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Inventario actualizado: 2 nuevos y 1 modificados."));

    api.on("POST", /assets\/import$/, reply(422, { detail: { message: "Inválido", errors: ["fila 2"] } }));
    await user.upload(
      document.querySelector('input[accept=".csv,text/csv"]'),
      new File(["csv"], "activos.csv", { type: "text/csv" }),
    );
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Inválido: fila 2"));
  });

  it("muestra el detalle del activo con los requisitos que lo alcanzan", async () => {
    const { user } = setup(<AssetsView user={auditor} />);
    await user.click(await screen.findByText("SRV-001"));

    const drawer = screen.getByRole("button", { name: "Cerrar" }).closest("aside");
    expect(await within(drawer).findByText("2 abiertos de 3")).toBeInTheDocument();
    expect(within(drawer).getByText(/2 evidencias/)).toBeInTheDocument();
    expect(within(drawer).getByText(/1 evidencia$/)).toBeInTheDocument();
    expect(within(drawer).getByText("Controles declarados")).toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText("Controles declarados")).not.toBeInTheDocument();
  });

  it("maneja activos sin requisitos y errores al consultarlos", async () => {
    const api = installFakeApi();
    api.on("GET", /requirements$/, []);
    const onToast = vi.fn();
    const user = userEvent.setup();
    render(<AssetsView user={operative} onToast={onToast} />);
    expect(screen.queryByRole("button", { name: "Importar CSV" })).not.toBeInTheDocument();
    await user.click(await screen.findByText("APP-002"));
    expect(await screen.findByText(/Todavía no se asoció este activo/)).toBeInTheDocument();
    await user.click(document.querySelector(".drawer-backdrop"));

    api.on("GET", /requirements$/, reply(500, { detail: "Error de consulta" }));
    await user.click(screen.getByText("SRV-001"));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Error de consulta"));
  });

  it("informa si no puede cargar el inventario", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/assets$/, reply(500, { detail: "Inventario no disponible" }));
    const onToast = vi.fn();
    render(<AssetsView user={auditor} onToast={onToast} />);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Inventario no disponible"));
    expect(screen.getByText("No hay activos para mostrar.")).toBeInTheDocument();
  });

  it("muestra contexto por defecto cuando faltan datos del activo", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/assets$/, [
      { ...ASSET, context_level: null, context_score: null, business_impact: undefined },
    ]);
    render(<AssetsView user={auditor} onToast={vi.fn()} />);
    expect(await screen.findByText("— · 0")).toBeInTheDocument();
  });
});
