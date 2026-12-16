import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AuditLogView,
  DashboardView,
  DocumentEvaluationsView,
  GapDetail,
  GapsView,
  PriorityBadge,
  RemediationDetail,
  RemediationsView,
  RequirementEvaluationPanel,
} from "../../src/gaps";
import {
  DASHBOARD,
  auditPage,
  auditor,
  bareRequirement,
  documentDetail,
  gapDetail,
  operative,
  remediationAction,
  requirement,
} from "../support/fixtures";
import { installFakeApi, reply } from "../support/fakeApi";

function setup(element, { me } = {}) {
  const api = installFakeApi({ me });
  const onToast = vi.fn();
  const onChanged = vi.fn(async () => {});
  const user = userEvent.setup();
  render(React.cloneElement(element, { onToast, onChanged }));
  return { api, onToast, onChanged, user };
}

describe("panel de controles y evaluación del requisito", () => {
  it("configura severidad, controles, regla y relevamiento", async () => {
    const { api, onToast, user } = setup(
      <RequirementEvaluationPanel req={requirement()} documentId="doc-1" user={auditor} />,
    );

    await user.selectOptions(screen.getByDisplayValue("Alta"), "critical");
    await user.clear(screen.getByDisplayValue("365"));
    await user.type(screen.getByRole("spinbutton"), "180");
    await user.click(screen.getByRole("button", { name: "Guardar severidad" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Severidad normativa guardada."));
    expect(api.last("PATCH", /risk-settings$/).body).toEqual({
      normative_severity: "critical",
      severity_reason: "Exigencia regulatoria",
      evidence_validity_days: 180,
    });

    await user.type(screen.getByPlaceholderText("Un control por línea…"), "{enter}Revisión trimestral");
    await user.click(screen.getByRole("button", { name: "Guardar controles" }));
    await waitFor(() =>
      expect(api.last("PUT", /controls$/).body).toEqual({
        descriptions: ["Autenticación multifactor", "Revisión trimestral"],
      }),
    );

    await user.click(screen.getByRole("button", { name: "Reaprobar con la configuración actual" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Regla v2 aprobada."));
    await user.click(screen.getByRole("button", { name: "Evaluar este requisito" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evaluado: 1 unidad, 1 brecha."));

    await user.selectOptions(screen.getByDisplayValue("Parcialmente implementado"), "implemented");
    await waitFor(() =>
      expect(api.last("PUT", /assessment$/).body).toEqual({ asset_id: "asset-1", status: "implemented", note: "" }),
    );

    await user.click(screen.getByRole("button", { name: "Ver historial" }));
    expect(await screen.findByText("Falta VPN")).toBeInTheDocument();
    expect(screen.getByText("Brechas abiertas de este requisito")).toBeInTheDocument();
  });

  it("evalúa la evidencia por activo con los criterios de la tesis", async () => {
    const { api, onToast, user } = setup(
      <RequirementEvaluationPanel req={requirement()} documentId="doc-1" user={auditor} />,
    );
    await user.click(screen.getByRole("button", { name: "Evaluar evidencia" }));

    expect(screen.getByText(/Última evaluación/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("¿Corresponde al activo?"), "partial");
    await user.selectOptions(screen.getByLabelText("Calidad global"), "insufficient");
    await user.click(screen.getByLabelText("Origen trazable"));
    await user.click(screen.getByLabelText(/mfa\.pdf/));
    await user.type(screen.getByPlaceholderText("Observación de la evaluación"), "Falta alcance");
    await user.click(screen.getByRole("button", { name: "Actualizar evaluación" }));

    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evidencia evaluada."));
    expect(api.last("PUT", /evidence-assessment$/).body).toMatchObject({
      asset_id: "asset-1",
      asset_scope: "partial",
      quality_level: "insufficient",
      traceable: false,
      evidence_ids: [],
      review_note: "Falta alcance",
    });
    await user.click(screen.getByLabelText(/mfa\.pdf/));
    api.on("PUT", /evidence-assessment$/, reply(422, { detail: "Evidencia ajena" }));
    await user.click(screen.getByRole("button", { name: "Actualizar evaluación" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evidencia ajena"));
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
  });

  it("propone una evaluación nueva cuando no hay revisión previa", async () => {
    const req = requirement({
      evidencias: [{ id: "ev-9", original_filename: "ok.pdf", status: "accepted" }],
      controles: [{ id: "ctrl-2", description: "Manual", source: "manual", assessments: {}, evidence_reviews: {} }],
    });
    const { api, user } = setup(<RequirementEvaluationPanel req={req} documentId="doc-1" user={auditor} />);
    expect(screen.getByText("manual")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Evaluar evidencia" }));
    await user.click(screen.getByRole("button", { name: "Guardar evaluación" }));
    await waitFor(() => expect(api.last("PUT", /evidence-assessment$/).body.evidence_ids).toEqual(["ev-9"]));
  });

  it("informa los errores de cada acción", async () => {
    const { api, onToast, user } = setup(
      <RequirementEvaluationPanel req={requirement()} documentId="doc-1" user={auditor} />,
    );
    api.on("PATCH", /risk-settings$/, reply(422, { detail: "e1" }));
    api.on("PUT", /\/controls$/, reply(422, { detail: "e2" }));
    api.on("POST", /rules\/approve$/, reply(422, { detail: "e3" }));
    api.on("POST", /evaluations$/, reply(422, { detail: "e4" }));
    api.on("PUT", /assessment$/, reply(422, { detail: "e5" }));
    api.on("GET", /history$/, reply(500, { detail: "e6" }));

    await user.click(screen.getByRole("button", { name: "Guardar severidad" }));
    await user.click(screen.getByRole("button", { name: "Guardar controles" }));
    await user.click(screen.getByRole("button", { name: /Reaprobar/ }));
    await user.click(screen.getByRole("button", { name: "Evaluar este requisito" }));
    await user.selectOptions(screen.getByDisplayValue("Parcialmente implementado"), "not_implemented");
    await user.click(screen.getByRole("button", { name: "Ver historial" }));
    await waitFor(() => expect(onToast.mock.calls.map(c => c[0])).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]));
  });

  it("guía al auditor cuando el requisito no está configurado", async () => {
    const api = installFakeApi();
    api.on("GET", /history$/, []);
    const onToast = vi.fn();
    const user = userEvent.setup();
    render(
      <RequirementEvaluationPanel
        req={bareRequirement("REQ-2", "1.2", { severidad: undefined })}
        documentId="doc-1"
        user={auditor}
        onToast={onToast}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.getByText("Sin regla aprobada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprobar regla" })).toBeDisabled();
    expect(screen.getByText(/Definí al menos un control esperado/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar severidad" }));
    expect(onToast).toHaveBeenCalledWith("Elegí una severidad normativa.");
    await user.click(screen.getByRole("button", { name: "Ver historial" }));
    expect(await screen.findByText("Sin cambios registrados.")).toBeInTheDocument();
  });

  it("muestra el relevamiento en solo lectura al operativo", () => {
    installFakeApi();
    render(
      <RequirementEvaluationPanel
        req={requirement()}
        documentId="doc-1"
        user={operative}
        onToast={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByText("Severidad normativa (N)")).not.toBeInTheDocument();
    expect(screen.getByText("Parcialmente implementado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Evaluar evidencia" })).not.toBeInTheDocument();
  });
});

describe("evaluaciones del documento", () => {
  it("ejecuta, abre y filtra corridas", async () => {
    const onOpenGap = vi.fn();
    const { onToast, user } = setup(
      <DocumentEvaluationsView document={documentDetail()} user={auditor} onOpenGap={onOpenGap} />,
    );
    expect(screen.getByText("Elegí una corrida o ejecutá una evaluación.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ejecutar evaluación del documento" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evaluación completa: 2 brechas detectadas."));
    expect(screen.getByText("+1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Cumple/ }));
    expect(screen.queryByText("SRV-001")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Evidencia insuficiente/ }));
    expect(screen.getByText("Sin resultados para este filtro.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Evidencia insuficiente/ }));

    await user.click(screen.getByRole("button", { name: "Ver brecha" }));
    expect(onOpenGap).toHaveBeenCalledWith("gap-1");
    expect(screen.queryByText(/reglas 1\.0\.0/)).not.toBeInTheDocument();
    const runs = screen.getByText("Corrida").closest("table");
    await user.click(within(runs).getAllByRole("row")[2].querySelector("td"));
    await waitFor(() => expect(screen.getAllByRole("row").length).toBeGreaterThan(3));
  });

  it("informa errores y la ausencia de corridas", async () => {
    const api = installFakeApi();
    api.on("GET", /evaluations$/, []);
    api.on("POST", /evaluations$/, reply(422, { detail: "El documento todavía no tiene requisitos procesados" }));
    const onToast = vi.fn();
    const user = userEvent.setup();
    render(
      <DocumentEvaluationsView document={documentDetail()} user={auditor} onToast={onToast} onOpenGap={vi.fn()} />,
    );
    expect(await screen.findByText("Todavía no se ejecutó ninguna evaluación.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ejecutar evaluación del documento" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("El documento todavía no tiene requisitos procesados"));

    api.on("GET", /evaluations$/, reply(500, { detail: "Sin corridas" }));
    api.on("GET", /^\/api\/evaluations\//, reply(404, { detail: "Evaluación no encontrada" }));
    render(
      <DocumentEvaluationsView
        document={documentDetail({ id: "doc-2" })}
        user={auditor}
        onToast={onToast}
        onOpenGap={vi.fn()}
      />,
    );
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Sin corridas"));
  });
});

describe("listado y detalle de brechas", () => {
  it("lista, filtra y abre brechas", async () => {
    const onGapOpened = vi.fn();
    const { api, user } = setup(<GapsView user={auditor} onGapOpened={onGapOpened} />);
    expect(await screen.findByText("Sin confirmar")).toBeInTheDocument();
    expect(screen.queryByText(/Modelo activo|modelo no disponible/)).not.toBeInTheDocument();
    expect(screen.getByText(/sugerida Media/)).toBeInTheDocument();
    expect(screen.getByText("Sin calcular")).toBeInTheDocument();

    const [priority, type, status, documentFilter, area, assignee] = screen.getAllByRole("combobox");
    for (const [select, value] of [
      [priority, "high"],
      [type, "B2"],
      [status, "open"],
      [documentFilter, "doc-1"],
      [area, "Tecnología"],
      [assignee, "2"],
    ]) {
      await user.selectOptions(select, value);
    }
    expect(api.last("GET", /^\/api\/gaps\?/).path).toBe(
      "/api/gaps?status=open&priority=high&gap_type=B2&document_id=doc-1&owner_area=Tecnolog%C3%ADa&assignee_id=2",
    );
    await user.type(screen.getByPlaceholderText(/Buscar requisito/), "MFA{enter}");
    await waitFor(() => expect(api.last("GET", /^\/api\/gaps\?/).path).toContain("q=MFA"));

    await user.click(screen.getAllByText("Autenticación multifactor")[0]);
    expect(await screen.findByRole("button", { name: "Origen y evaluación" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onGapOpened).toHaveBeenCalledWith(null);
  });

  it("muestra el modelo no disponible, listas vacías y errores", async () => {
    const api = installFakeApi();
    api.on("GET", /gaps\/model$/, { available: false });
    api.on("GET", /^\/api\/gaps(\?.*)?$/, []);
    const onToast = vi.fn();
    const { unmount } = render(<GapsView user={auditor} onToast={onToast} />);
    expect(await screen.findByText("No hay brechas para estos filtros.")).toBeInTheDocument();
    expect(screen.queryByText(/modelo no disponible/)).not.toBeInTheDocument();
    unmount();

    api.on("GET", /^\/api\/gaps(\?.*)?$/, reply(500, { detail: "Error de brechas" }));
    render(<GapsView user={operative} onToast={onToast} initialGapId="gap-1" />);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Error de brechas"));
    expect(api.count("GET", /gaps\/model$/)).toBe(0);
  });

  it("presenta origen, priorización, tratamiento e historial de la brecha", async () => {
    const onClose = vi.fn();
    const { api, onToast, onChanged, user } = setup(<GapDetail gapId="gap-1" user={auditor} onClose={onClose} />);
    expect(await screen.findByText("El control no cubre la VPN.")).toBeInTheDocument();
    expect(screen.getByText("Observaciones menores")).toBeInTheDocument();
    expect(screen.getByText("Sí / No")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Priorización" }));
    expect(screen.getByText("Exposición muy alta")).toBeInTheDocument();
    expect(screen.getByText(/Histórico de priorizaciones \(2\)/)).toBeInTheDocument();
    await user.selectOptions(screen.getByDisplayValue("Alta"), "critical");
    expect(screen.getByPlaceholderText("Justificación (obligatoria si difiere)")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Justificación/), "Activo expuesto");
    await user.click(screen.getByRole("button", { name: "Confirmar prioridad" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Prioridad registrada."));
    expect(api.last("PATCH", /priority$/).body).toEqual({
      final_priority: "critical",
      override_reason: "Activo expuesto",
    });
    expect(onChanged).toHaveBeenCalled();
    api.on("PATCH", /priority$/, reply(422, { detail: "Justificá el cambio" }));
    await user.click(screen.getByRole("button", { name: "Confirmar prioridad" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Justificá el cambio"));

    await user.click(screen.getByRole("button", { name: /^Tratamiento/ }));
    expect(screen.getByText("1 abierta")).toBeInTheDocument();
    expect(screen.getByText(/Verificada .* · Ana Auditora/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Crear acción" }));
    expect(onToast).toHaveBeenCalledWith("Indicá un título para la acción.");
    await user.type(screen.getByPlaceholderText(/Implementar monitoreo/), "Habilitar MFA en VPN");
    await user.selectOptions(await screen.findByDisplayValue("Sin asignar"), "2");
    await user.type(screen.getByPlaceholderText(/Qué se espera/), "Criterio: 100 % de cuentas");
    await user.click(screen.getByRole("button", { name: "Crear acción" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Acción correctiva creada."));
    expect(api.last("POST", /remediations$/).body).toEqual({
      title: "Habilitar MFA en VPN",
      description: "Criterio: 100 % de cuentas",
      assigned_to: 2,
      due_date: null,
    });
    api.on("POST", /remediations$/, reply(422, { detail: "La brecha ya está resuelta" }));
    await user.type(screen.getByPlaceholderText(/Implementar monitoreo/), "Otra");
    await user.click(screen.getByRole("button", { name: "Crear acción" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("La brecha ya está resuelta"));

    await user.click(screen.getByText("Extender MFA a la VPN"));
    expect(await screen.findByText("Verificación del auditor")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Cerrar" }).at(-1));

    await user.click(screen.getByRole("button", { name: /^Historial/ }));
    expect(screen.getByText("Prioridad modificada")).toBeInTheDocument();
    expect(screen.getByText(/sugerida Media → Alta/)).toBeInTheDocument();
    expect(screen.getByText(/Sistema · En curso/)).toBeInTheDocument();
    expect(screen.queryByText(/gap_priority_overridden|in_progress/)).not.toBeInTheDocument();

    await user.pointer({ keys: "[MouseLeft>]", target: document.querySelector(".drawer-backdrop") });
    expect(onClose).toHaveBeenCalled();
  });

  it("muestra brechas resueltas, sin priorización y sin evidencia evaluada", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/users$/, reply(403, { detail: "sin permiso" }));
    api.on(
      "GET",
      /^\/api\/gaps\/[^/]+$/,
      gapDetail({
        status: "resolved",
        resolved_at: "2026-10-09T10:00:00Z",
        resolution_reason: "reevaluated",
        asset_code: null,
        control_description: null,
        requirement_text: null,
        prioritizations: [],
        remediations: [],
        history: undefined,
        evaluation: { gap_reasons: [], input_snapshot: {}, evidence_snapshot: { files: [{ id: "f" }] } },
      }),
    );
    const user = userEvent.setup();
    render(<GapDetail gapId="gap-1" user={auditor} onToast={vi.fn()} onChanged={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/Archivos presentados: 1/)).toBeInTheDocument();
    expect(screen.getByText("sin regla")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Priorización" }));
    expect(screen.getByText(/La brecha no tiene priorización/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Tratamiento/ }));
    expect(screen.queryByText("Crear acción correctiva")).not.toBeInTheDocument();
    expect(screen.getByText(/reevaluada como cumplida/)).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay acciones de remediación.")).toBeInTheDocument();
  });

  it("muestra la decisión ya tomada al operativo y resuelve por remediación", async () => {
    const api = installFakeApi();
    const reviewed = gapDetail({ status: "resolved", resolution_reason: "remediated" });
    reviewed.prioritizations[0] = {
      ...reviewed.prioritizations[0],
      final_priority: "high",
      override_reason: "ok",
      reviewed_at: "2026-10-09T10:00:00Z",
      reviewed_by_name: "Ana",
    };
    api.on("GET", /^\/api\/gaps\/[^/]+$/, reviewed);
    const user = userEvent.setup();
    render(<GapDetail gapId="gap-1" user={operative} onToast={vi.fn()} onChanged={vi.fn()} onClose={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Priorización" }));
    expect(screen.queryByRole("button", { name: /prioridad|decisión/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Ana · /)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Tratamiento/ }));
    expect(screen.getByText(/remediación verificada/)).toBeInTheDocument();
  });

  it("cierra el detalle si la brecha no existe", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/gaps\/[^/]+$/, reply(404, { detail: "Brecha no encontrada" }));
    const onClose = vi.fn();
    const onToast = vi.fn();
    render(<GapDetail gapId="gap-x" user={auditor} onToast={onToast} onChanged={vi.fn()} onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onToast).toHaveBeenCalledWith("Brecha no encontrada");
  });
});

describe("remediación", () => {
  it("permite al responsable registrar avance y subir evidencia", async () => {
    const { api, onToast, user } = setup(<RemediationDetail actionId="act-1" user={operative} onClose={vi.fn()} />);
    expect(await screen.findByText(/vencida/)).toBeInTheDocument();
    expect(screen.getByText(/3\.0 MB/)).toBeInTheDocument();
    expect(screen.queryByText("Verificación del auditor")).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Reabrir" })).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Comentario del avance"), "Listo para revisar");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Avance registrado."));
    expect(api.last("PATCH", /progress$/).body).toEqual({ status: "in_review", comment: "Listo para revisar" });

    await user.upload(
      document.querySelector('input[type="file"]'),
      new File(["a"], "cuentas.csv", { type: "text/csv" }),
    );
    await user.type(screen.getByPlaceholderText("Descripción de la evidencia"), "Cuentas con MFA");
    await user.click(screen.getByRole("button", { name: "Subir evidencia" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Evidencia de remediación cargada."));

    await user.click(screen.getByRole("button", { name: "Descargar" }));
    await waitFor(() => expect(api.last("GET", /remediation-evidence\/rev-1\/download/)).toBeTruthy());

    api.on("PATCH", /progress$/, reply(422, { detail: "Transición inválida" }));
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Transición inválida"));
    api.on("POST", /remediations\/act-1\/evidence$/, reply(422, { detail: "Acción cerrada" }));
    await user.upload(document.querySelector('input[type="file"]'), new File(["a"], "otra.csv", { type: "text/csv" }));
    await user.click(screen.getByRole("button", { name: "Subir evidencia" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Acción cerrada"));
  });

  it("permite al auditor verificar, observar o reabrir", async () => {
    const pending = remediationAction({
      status: "pending",
      is_overdue: false,
      assigned_to: null,
      assigned_to_name: null,
      due_date: null,
      description: "",
      evidence: [],
    });
    const api = installFakeApi();
    api.on("GET", /^\/api\/remediations\/[^/]+$/, pending);
    const onToast = vi.fn();
    const user = userEvent.setup();
    render(
      <RemediationDetail actionId="act-1" user={auditor} onToast={onToast} onChanged={vi.fn()} onClose={vi.fn()} />,
    );

    expect(await screen.findByText("Sin archivos todavía.")).toBeInTheDocument();
    await user.selectOptions(screen.getByDisplayValue("En curso"), "reopened");
    await user.click(screen.getByLabelText("Resolver la brecha al aceptar"));
    await user.type(screen.getByPlaceholderText("Nota de verificación"), "Revisado");
    await user.click(screen.getByRole("button", { name: "Observar" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Remediación observada."));
    expect(api.last("POST", /verify$/).body).toEqual({ decision: "observe", note: "Revisado", resolve_gap: false });
    await user.click(screen.getByRole("button", { name: "Reabrir" }));
    await user.click(screen.getByRole("button", { name: "Aceptar remediación" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Remediación aceptada y brecha cerrada."));

    api.on("POST", /verify$/, reply(422, { detail: "Hay otras acciones abiertas" }));
    await user.click(screen.getByRole("button", { name: "Aceptar remediación" }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Hay otras acciones abiertas"));
    await user.pointer({ keys: "[MouseLeft>]", target: document.querySelector(".modal-backdrop") });
  });

  it("no ofrece trabajo sobre acciones ajenas o cerradas y cierra si no existe", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/remediations\/[^/]+$/, remediationAction({ assigned_to: 99, status: "reopened" }));
    const { unmount } = render(
      <RemediationDetail actionId="act-1" user={operative} onToast={vi.fn()} onChanged={vi.fn()} onClose={vi.fn()} />,
    );
    await screen.findByText("Extender MFA a la VPN");
    expect(screen.queryByText("Registrar avance")).not.toBeInTheDocument();
    unmount();

    api.on("GET", /^\/api\/remediations\/[^/]+$/, reply(404, { detail: "Acción no encontrada" }));
    const onClose = vi.fn();
    render(
      <RemediationDetail actionId="act-x" user={auditor} onToast={vi.fn()} onChanged={vi.fn()} onClose={onClose} />,
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("lista acciones con filtros y abre su detalle", async () => {
    const { api, user } = setup(<RemediationsView user={auditor} />);
    expect(await screen.findAllByText("Extender MFA a la VPN")).toHaveLength(2);
    expect(screen.getByText("0 evidencias")).toBeInTheDocument();
    expect(screen.getByText("1.1.1 · SRV-001")).toBeInTheDocument();
    expect(screen.getByText("REQ-2 · —")).toBeInTheDocument();
    expect(screen.queryByText(/worker-defined_approach/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox"), "in_review");
    await user.click(screen.getByLabelText("Solo asignadas a mí"));
    await waitFor(() =>
      expect(api.last("GET", /^\/api\/remediations\?/).path).toBe("/api/remediations?status=in_review&mine=true"),
    );
    await user.click(screen.getAllByText("Extender MFA a la VPN")[0]);
    expect(await screen.findByText("Verificación del auditor")).toBeInTheDocument();
    expect(screen.getByText("Control parcial · 1.1.1")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Cerrar" }).at(-1));
  });

  it("muestra al operativo sus acciones y los errores de carga", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/remediations(\?.*)?$/, []);
    const onToast = vi.fn();
    const { unmount } = render(<RemediationsView user={operative} onToast={onToast} />);
    expect(await screen.findByText("No hay acciones de remediación para mostrar.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Remediaciones", level: 1 })).toBeInTheDocument();
    expect(api.last("GET", /^\/api\/remediations/).path).toBe("/api/remediations?mine=true");
    unmount();
    api.on("GET", /^\/api\/remediations(\?.*)?$/, reply(500, { detail: "Error de acciones" }));
    render(<RemediationsView user={auditor} onToast={onToast} />);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Error de acciones"));
  });
});

describe("tablero y auditoría", () => {
  it("presenta indicadores y abre las brechas principales", async () => {
    const onOpenGap = vi.fn();
    const { user } = setup(<DashboardView user={auditor} onOpenGap={onOpenGap} />);
    expect(await screen.findByRole("heading", { name: "Tablero de cumplimiento", level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/Última evaluación: pci-dss-v4.pdf/)).toBeInTheDocument();
    await user.click(screen.getByText("REQ-2"));
    expect(onOpenGap).toHaveBeenCalledWith("gap-2");
  });

  it("adapta el tablero al operativo y a un modelo no disponible", async () => {
    const api = installFakeApi();
    api.on("GET", /dashboard$/, {
      ...DASHBOARD,
      top_gaps: [],
      last_evaluation: null,
      gaps_by_type: {},
      remediations: { ...DASHBOARD.remediations, overdue_actions: 0 },
      models: { prioritization: { available: false } },
    });
    render(<DashboardView user={operative} onToast={vi.fn()} onOpenGap={vi.fn()} />);
    expect(await screen.findByText("Sin brechas abiertas.")).toBeInTheDocument();
    expect(screen.queryByText(/modelo no disponible/)).not.toBeInTheDocument();
  });

  it("informa si el tablero no se puede cargar", async () => {
    const api = installFakeApi();
    api.on("GET", /dashboard$/, reply(500, { detail: "Error de tablero" }));
    const onToast = vi.fn();
    render(<DashboardView user={auditor} onToast={onToast} onOpenGap={vi.fn()} />);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Error de tablero"));
  });

  it("filtra y pagina la auditoría", async () => {
    const { api, user } = setup(<AuditLogView />);
    expect(await screen.findByText("1–100 de 150")).toBeInTheDocument();
    expect(screen.getByText("Sistema")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Evaluación completada")).toBeInTheDocument();
    expect(within(table).getByText("Documento")).toBeInTheDocument();
    expect(screen.queryByText(/evaluation_completed|total_items/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Siguientes →" }));
    expect(await screen.findByText("101–150 de 150")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "← Anteriores" }));
    await user.selectOptions(screen.getAllByRole("combobox")[0], "login");
    await user.selectOptions(screen.getAllByRole("combobox")[1], "session");
    await user.type(screen.getByPlaceholderText("Buscar en la auditoría…"), "doc{enter}");
    await waitFor(() =>
      expect(api.last("GET", /audit-log/).path).toBe(
        "/api/audit-log?action=login&entity_type=session&q=doc&offset=0&limit=100",
      ),
    );

    api.on("GET", /audit-log/, { ...auditPage(0), items: [] });
    await user.selectOptions(screen.getAllByRole("combobox")[0], "todos");
    expect(await screen.findByText("Sin eventos para estos filtros.")).toBeInTheDocument();
  });

  it("informa si la auditoría no se puede consultar", async () => {
    const api = installFakeApi();
    api.on("GET", /audit-log/, reply(403, { detail: "Sin permiso" }));
    const onToast = vi.fn();
    render(<AuditLogView onToast={onToast} />);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Sin permiso"));
  });

  it("muestra prioridades desconocidas sin perder el valor", () => {
    render(<PriorityBadge priority="extrema" muted />);
    expect(screen.getByText("extrema")).toHaveClass("faded");
  });
});
