import { describe, expect, it, vi } from "vitest";
import * as api from "../../src/api";
import { installFakeApi, reply } from "../support/fakeApi";

function file(name = "norma.pdf", type = "application/pdf") {
  return new File(["%PDF-1.7"], name, { type });
}

describe("cliente HTTP", () => {
  it("envía cookies y agrega el token CSRF solo en métodos que modifican", async () => {
    const fake = installFakeApi();
    vi.spyOn(Document.prototype, "cookie", "get").mockReturnValue("otra=1; siepric_csrf=token-de-prueba");

    await api.fetchDocuments();
    await api.updateRequirementManagement("doc 1", "REQ/1", { status: "gestionado" });

    expect(fake.calls[0].headers.get("X-CSRF-Token")).toBeNull();
    const patch = fake.last("PATCH", /management/);
    expect(patch.path).toBe("/api/documents/doc%201/requirements/REQ%2F1/management");
    expect(patch.headers.get("X-CSRF-Token")).toBe("token-de-prueba");
    expect(fetch.mock.calls[0][1].credentials).toBe("include");
  });

  it("prefiere la cookie __Host- y omite el encabezado si no hay token", async () => {
    const fake = installFakeApi();
    const cookie = vi.spyOn(Document.prototype, "cookie", "get");
    cookie.mockReturnValue("siepric_csrf=local; __Host-siepric_csrf=seguro");
    await api.logout();
    expect(fake.last("POST", /logout/).headers.get("X-CSRF-Token")).toBe("seguro");
    cookie.mockReturnValue("");
    await api.logout();
    expect(fake.last("POST", /logout/).headers.has("X-CSRF-Token")).toBe(false);
  });

  it("traduce los errores del backend a mensajes legibles", async () => {
    const fake = installFakeApi();
    fake.on("GET", /^\/api\/documents$/, reply(409, { detail: "Conflicto" }));
    await expect(api.fetchDocuments()).rejects.toMatchObject({ message: "Conflicto", status: 409 });

    fake.on(
      "POST",
      /assets\/import/,
      reply(422, { detail: { message: "CSV inválido", errors: ["a", "b", "c", "d", "e", "f"] } }),
    );
    await expect(api.importAssets(file("activos.csv", "text/csv"))).rejects.toThrow("CSV inválido: a · b · c · d · e");

    fake.on("GET", /^\/api\/dashboard$/, reply(422, { detail: { message: "Sin detalle" } }));
    await expect(api.fetchDashboard()).rejects.toThrow("Sin detalle");

    fake.on("GET", /^\/api\/users$/, new Response("<html>", { status: 502 }));
    await expect(api.fetchUsers()).rejects.toMatchObject({ message: "Error HTTP 502", status: 502 });
  });

  it("devuelve null en respuestas sin contenido", async () => {
    installFakeApi();
    await expect(api.deleteDocument("doc-1")).resolves.toBeNull();
  });

  it("sube archivos a S3 con URL prefirmada y envía solo el upload_id", async () => {
    const fake = installFakeApi();

    await api.processDocument(file(), 0.7, 2025);

    const ticket = fake.last("POST", /^\/api\/uploads$/);
    expect(ticket.body).toEqual({
      purpose: "document",
      filename: "norma.pdf",
      size: 8,
      content_type: "application/pdf",
    });
    expect(fake.last("PUT", /s3\.siepric\.test/)).toBeTruthy();
    const form = fake.last("POST", /process$/).body;
    expect(form.get("upload_id")).toBe("u".repeat(32));
    expect(form.get("filename")).toBe("norma.pdf");
    expect(form.get("minimum_confidence")).toBe("0.7");
    expect(form.get("period_year")).toBe("2025");

    await api.processDocument(new File(["x"], "sin-tipo.pdf"));
    expect(fake.last("POST", /^\/api\/uploads$/).body.content_type).toBe("application/octet-stream");
    expect(fake.last("POST", /process$/).body.has("period_year")).toBe(false);
  });

  it("informa cuando S3 rechaza la carga", async () => {
    const fake = installFakeApi();
    fake.on("PUT", /s3\.siepric\.test/, reply(403, null));
    await expect(api.uploadEvidence("doc-1", "REQ-1", file())).rejects.toThrow("No se pudo subir el archivo");
  });

  it("arma los filtros omitiendo valores vacíos y la opción 'todos'", async () => {
    const fake = installFakeApi();
    await api.fetchGaps({
      status: "open",
      priority: "todos",
      q: "",
      gap_type: null,
      asset_id: undefined,
      include_resolved: true,
    });
    expect(fake.last("GET", /^\/api\/gaps/).path).toBe("/api/gaps?status=open&include_resolved=true");
    await api.fetchAuditLog();
    expect(fake.last("GET", /audit-log/).path).toBe("/api/audit-log");
  });

  it("descarga archivos como blob y libera la URL temporal", async () => {
    vi.useFakeTimers();
    installFakeApi();

    await api.downloadEvidence("ev-1", "mfa.pdf");
    await api.downloadEvidence("ev-1");
    await api.downloadAssetTemplate();
    await api.downloadRemediationEvidence("rev-1", "vpn.csv");
    await api.downloadRemediationEvidence("rev-1");
    await api.openPdf("doc-1", 3);
    await api.openPdf("doc-1");

    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(5);
    expect(window.open).toHaveBeenCalledWith("blob:siepric/archivo#page=3", "_blank", "noopener,noreferrer");
    expect(window.open).toHaveBeenCalledWith("blob:siepric/archivo", "_blank", "noopener,noreferrer");
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(7);
  });

  it("propaga el error cuando la descarga falla", async () => {
    const fake = installFakeApi();
    fake.on("GET", /download$|template\.csv$|\/pdf$/, reply(404, { detail: "No encontrado" }));
    for (const call of [
      () => api.downloadEvidence("x"),
      () => api.downloadAssetTemplate(),
      () => api.downloadRemediationEvidence("x"),
      () => api.openPdf("doc-1"),
    ]) {
      await expect(call()).rejects.toThrow("No encontrado");
    }
  });

  it("cubre cada endpoint con el método y la ruta esperados", async () => {
    const fake = installFakeApi();
    const csv = file("activos.csv", "text/csv");
    const expectations = [
      [() => api.fetchHealth(), "GET", "/api/health"],
      [() => api.fetchMe(), "GET", "/api/auth/me"],
      [() => api.fetchDocument("doc-1"), "GET", "/api/documents/doc-1"],
      [() => api.updateDocumentPeriod("doc-1", 2025), "PATCH", "/api/documents/doc-1/period"],
      [() => api.fetchProcessingJob("job-1"), "GET", "/api/processing-jobs/job-1"],
      [() => api.updateRequirement("doc-1", "REQ-1", {}), "PATCH", "/api/documents/doc-1/requirements/REQ-1"],
      [() => api.updateRequirementOrder("doc-1", ["REQ-1"]), "PUT", "/api/documents/doc-1/requirements/order"],
      [() => api.fetchAssignees(), "GET", "/api/users/assignees"],
      [
        () => api.updateRequirementAssignments("doc-1", "REQ-1", {}),
        "PUT",
        "/api/documents/doc-1/requirements/REQ-1/assignments",
      ],
      [
        () => api.updateMyRequirementResponse("doc-1", "REQ-1", "ok"),
        "PATCH",
        "/api/documents/doc-1/requirements/REQ-1/assignments/me",
      ],
      [() => api.uploadEvidence("doc-1", "REQ-1", file()), "POST", "/api/documents/doc-1/requirements/REQ-1/evidence"],
      [() => api.reviewEvidence("ev-1", {}), "PATCH", "/api/evidence/ev-1/review"],
      [() => api.fetchAssets(), "GET", "/api/assets"],
      [() => api.fetchAssetRequirements("asset-1"), "GET", "/api/assets/asset-1/requirements"],
      [() => api.importAssets(csv), "POST", "/api/assets/import"],
      [
        () => api.updateRequirementAssets("doc-1", "REQ-1", {}),
        "PUT",
        "/api/documents/doc-1/requirements/REQ-1/assets",
      ],
      [() => api.inviteUser({ email: "a@b.com" }), "POST", "/api/users/invitations"],
      [() => api.resendUserInvitation(2), "POST", "/api/users/2/invitation/resend"],
      [() => api.updateUser(2, {}), "PATCH", "/api/users/2"],
      [() => api.deleteUser(2), "DELETE", "/api/users/2"],
      [() => api.fetchPlatformOrganizations(), "GET", "/api/platform/organizations"],
      [() => api.createPlatformOrganization({}), "POST", "/api/platform/organizations"],
      [() => api.updatePlatformOrganization("org-1", {}), "PATCH", "/api/platform/organizations/org-1"],
      [
        () => api.invitePlatformOrganizationAdmin("org-1", {}),
        "POST",
        "/api/platform/organizations/org-1/admin-invitations",
      ],
      [
        () => api.resendPlatformAdminInvitation("org-1", 12),
        "POST",
        "/api/platform/organizations/org-1/admins/12/invitation/resend",
      ],
      [() => api.fetchTaxonomy(), "GET", "/api/evaluation/taxonomy"],
      [
        () => api.updateRequirementSeverity("doc-1", "REQ-1", {}),
        "PATCH",
        "/api/documents/doc-1/requirements/REQ-1/risk-settings",
      ],
      [
        () => api.updateRequirementControls("doc-1", "REQ-1", ["MFA"]),
        "PUT",
        "/api/documents/doc-1/requirements/REQ-1/controls",
      ],
      [() => api.assessControl("c-1", {}), "PUT", "/api/controls/c-1/assessment"],
      [() => api.assessEvidence("c-1", {}), "PUT", "/api/controls/c-1/evidence-assessment"],
      [() => api.approveRule("doc-1", "REQ-1"), "POST", "/api/documents/doc-1/requirements/REQ-1/rules/approve"],
      [() => api.fetchRules("doc-1", "REQ-1"), "GET", "/api/documents/doc-1/requirements/REQ-1/rules"],
      [
        () => api.fetchManagementHistory("doc-1", "REQ-1"),
        "GET",
        "/api/documents/doc-1/requirements/REQ-1/management/history",
      ],
      [() => api.runEvaluation("doc-1", ["REQ-1"]), "POST", "/api/documents/doc-1/evaluations"],
      [() => api.fetchEvaluations("doc-1"), "GET", "/api/documents/doc-1/evaluations"],
      [() => api.fetchEvaluation("run-1"), "GET", "/api/evaluations/run-1"],
      [() => api.fetchGapFilters(), "GET", "/api/gaps/filters"],
      [() => api.fetchPrioritizationModel(), "GET", "/api/gaps/model"],
      [() => api.fetchGap("gap-1"), "GET", "/api/gaps/gap-1"],
      [() => api.reviewGapPriority("gap-1", {}), "PATCH", "/api/gaps/gap-1/priority"],
      [() => api.createRemediation("gap-1", {}), "POST", "/api/gaps/gap-1/remediations"],
      [() => api.fetchRemediations({ mine: "true" }), "GET", "/api/remediations?mine=true"],
      [() => api.fetchRemediation("act-1"), "GET", "/api/remediations/act-1"],
      [() => api.updateRemediationProgress("act-1", {}), "PATCH", "/api/remediations/act-1/progress"],
      [() => api.verifyRemediation("act-1", {}), "POST", "/api/remediations/act-1/verify"],
      [() => api.uploadRemediationEvidence("act-1", file()), "POST", "/api/remediations/act-1/evidence"],
      [() => api.fetchProcessingRuns("doc-1"), "GET", "/api/documents/doc-1/processing-runs"],
      [() => api.reprocessDocument("doc-1", 0.7), "POST", "/api/documents/doc-1/reprocess"],
      [() => api.reprocessDocument("doc-1"), "POST", "/api/documents/doc-1/reprocess"],
      [() => api.archiveDocument("doc-1"), "POST", "/api/documents/doc-1/archive"],
    ];
    for (const [call, method, path] of expectations) {
      await call().catch(() => {});
      expect(fake.calls.at(-1)).toMatchObject({ method, path });
    }
    expect(fake.last("POST", /reprocess$/).body).toEqual({});
    await api.runEvaluation("doc-1");
    expect(fake.last("POST", /evaluations$/).body).toEqual({});
  });

  it("inicia el ingreso SSO con destino y portal", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    api.startSsoLogin("/brechas", "platform");
    expect(assign).toHaveBeenCalledWith("/api/auth/sso/login?return_to=%2Fbrechas&portal=platform");
  });
});
