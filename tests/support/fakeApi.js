import { vi } from "vitest";
import {
  ASSET,
  ASSET_2,
  DASHBOARD,
  EVALUATION_RUN,
  auditPage,
  auditor,
  documentDetail,
  documentSummary,
  gapDetail,
  gapRow,
  organization,
  remediationAction,
} from "./fixtures";

const REPLY = Symbol("reply");

export function reply(status, body) {
  return { [REPLY]: true, status, body };
}

/** Contenido binario de una descarga (PDF, evidencia, plantilla). */
export function binary(content) {
  return { binary: content };
}

function toResponse(result) {
  if (result instanceof Response) return result;
  const { status, body } = result?.[REPLY] ? result : { status: 200, body: result };
  if (status === 204) return new Response(null, { status });
  if (body && typeof body === "object" && "binary" in body) return new Response(body.binary, { status });
  return new Response(JSON.stringify(body ?? null), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Reemplaza fetch por un backend en memoria. Cada ruta se puede redefinir con
 * `api.on(método, patrón, handler)`; las llamadas quedan en `api.calls` para
 * verificar qué envió la interfaz.
 */
export function installFakeApi({ me = auditor } = {}) {
  const routes = [];
  const calls = [];
  const document = documentDetail();

  const api = {
    calls,
    on(method, pattern, handler) {
      routes.unshift({ method, pattern, handler: typeof handler === "function" ? handler : () => handler });
      return api;
    },
    last(method, pattern) {
      return [...calls].reverse().find(call => call.method === method && pattern.test(call.path));
    },
    count(method, pattern) {
      return calls.filter(call => call.method === method && pattern.test(call.path)).length;
    },
  };

  const defaults = [
    ["GET", /^\/api\/auth\/me$/, () => me ?? reply(401, { detail: "Sesión requerida" })],
    ["POST", /^\/api\/auth\/logout$/, { logout_url: null }],
    ["GET", /^\/api\/documents$/, [documentSummary(document)]],
    ["GET", /^\/api\/documents\/[^/]+$/, document],
    [
      "POST",
      /^\/api\/uploads$/,
      ({ body }) => ({
        upload_id: "u".repeat(32),
        url: "https://s3.siepric.test/staging",
        method: "PUT",
        headers: { "Content-Type": body.content_type },
        expires_in: 900,
      }),
    ],
    ["PUT", /^https:\/\/s3\.siepric\.test\//, reply(200, null)],
    ["POST", /^\/api\/documents\/process$/, reply(202, { id: "job-1", document_id: "doc-1", status: "queued" })],
    ["GET", /^\/api\/processing-jobs\//, { id: "job-1", status: "completed" }],
    ["PATCH", /\/period$/, ({ body }) => ({ id: "doc-1", period_year: body.period_year })],
    ["DELETE", /^\/api\/documents\/[^/]+$/, reply(204)],
    ["POST", /\/archive$/, { id: "doc-1", archived: true }],
    ["POST", /\/reprocess$/, reply(202, { id: "job-2", document_id: "doc-1", status: "queued" })],
    ["GET", /\/pdf$/, binary("%PDF-1.7")],
    ["PATCH", /\/management$/, ({ body }) => ({ ...body, updated_at: "2026-10-08T10:00:00Z" })],
    ["PUT", /\/requirements\/order$/, ({ body }) => body],
    ["PATCH", /\/requirements\/[^/]+$/, {}],
    [
      "GET",
      /^\/api\/users\/assignees$/,
      [
        { id: 2, display_name: "Lucía Operativa", username: "operativo@banco.com.ar" },
        { id: 3, display_name: "Pedro Operativo", username: "pedro@banco.com.ar" },
      ],
    ],
    ["PUT", /\/assignments$/, []],
    ["PATCH", /\/assignments\/me$/, {}],
    ["POST", /\/requirements\/[^/]+\/evidence$/, reply(201, { id: "ev-2" })],
    ["PATCH", /^\/api\/evidence\/[^/]+\/review$/, {}],
    ["GET", /^\/api\/evidence\/[^/]+\/download$/, binary("contenido")],
    ["GET", /^\/api\/assets$/, [ASSET, ASSET_2]],
    [
      "GET",
      /^\/api\/assets\/[^/]+\/requirements$/,
      [
        {
          document_id: "doc-1",
          requirement_id: "REQ-1",
          status: "requiere_accion",
          texto: "MFA",
          document_filename: "pci.pdf",
          period_year: 2026,
          evidence_count: 2,
        },
        {
          document_id: "doc-1",
          requirement_id: "REQ-2",
          status: "gestionado",
          texto: "Inventario",
          document_filename: "pci.pdf",
          period_year: 2026,
          evidence_count: 1,
        },
        {
          document_id: "doc-1",
          requirement_id: "REQ-3",
          status: "otro",
          texto: "Otro",
          document_filename: "pci.pdf",
          period_year: 2026,
          evidence_count: 0,
        },
      ],
    ],
    ["GET", /^\/api\/assets\/template\.csv$/, binary("codigo_activo")],
    ["POST", /^\/api\/assets\/import$/, reply(201, { created: 2, updated: 1 })],
    ["PUT", /\/assets$/, []],
    [
      "GET",
      /^\/api\/users$/,
      [
        {
          id: 1,
          username: "auditora@banco.com.ar",
          display_name: "Ana Auditora",
          role: "auditor",
          is_active: true,
          access_status: "active",
        },
        {
          id: 2,
          username: "operativo@banco.com.ar",
          display_name: "Lucía Operativa",
          role: "operative",
          is_active: true,
          access_status: "invited",
        },
        {
          id: 3,
          username: "baja@banco.com.ar",
          display_name: "Baja",
          role: "operative",
          is_active: false,
          access_status: "active",
        },
      ],
    ],
    [
      "POST",
      /^\/api\/users\/invitations$/,
      ({ body }) =>
        reply(201, {
          id: 4,
          username: body.email,
          display_name: body.display_name,
          role: body.role,
          is_active: true,
          access_status: "invited",
        }),
    ],
    ["POST", /\/invitation\/resend$/, { status: "resent" }],
    [
      "PATCH",
      /^\/api\/users\/\d+$/,
      ({ path, body }) => ({
        id: Number(path.split("/").pop()),
        username: "u",
        display_name: "Actualizado",
        role: body.role || "operative",
        is_active: body.is_active ?? true,
        access_status: "active",
      }),
    ],
    ["PATCH", /\/risk-settings$/, ({ body }) => body],
    ["PUT", /\/controls$/, []],
    ["PUT", /^\/api\/controls\/[^/]+\/assessment$/, {}],
    ["PUT", /^\/api\/controls\/[^/]+\/evidence-assessment$/, { quality_value: 0.33 }],
    ["POST", /\/rules\/approve$/, reply(201, { version: 2 })],
    [
      "GET",
      /\/management\/history$/,
      [
        {
          changed_at: "2026-10-01T10:00:00Z",
          status: "requiere_accion",
          note: "Falta VPN",
          changed_by_name: "Ana Auditora",
        },
        { changed_at: null, status: "pendiente" },
      ],
    ],
    [
      "POST",
      /\/evaluations$/,
      ({ body }) =>
        reply(201, body?.requirement_ids ? { ...EVALUATION_RUN, total_items: 1, total_gaps: 1 } : EVALUATION_RUN),
    ],
    [
      "GET",
      /\/evaluations$/,
      [EVALUATION_RUN, { ...EVALUATION_RUN, id: "run-0", started_by_name: null, completed_at: null }],
    ],
    ["GET", /^\/api\/evaluations\/[^/]+$/, EVALUATION_RUN],
    [
      "GET",
      /^\/api\/gaps(\?.*)?$/,
      [
        gapRow(),
        gapRow({
          id: "gap-2",
          gap_type: "B7",
          asset_code: null,
          control_description: null,
          assignees: null,
          next_due_date: null,
          reference: null,
          priority: { predicted: null, final: null, effective: null },
        }),
        gapRow({ id: "gap-3", priority: { predicted: "medium", final: "critical", effective: "critical" } }),
      ],
    ],
    [
      "GET",
      /^\/api\/gaps\/filters$/,
      {
        documents: [{ id: "doc-1", filename: "pci-dss-v4.pdf", period_year: 2026 }],
        owner_areas: ["Tecnología"],
        assignees: [{ id: 2, display_name: "Lucía Operativa" }],
      },
    ],
    ["GET", /^\/api\/gaps\/model$/, { available: true, model_version: "1.2.0" }],
    ["GET", /^\/api\/gaps\/[^/]+$/, gapDetail()],
    ["PATCH", /^\/api\/gaps\/[^/]+\/priority$/, gapDetail()],
    ["POST", /^\/api\/gaps\/[^/]+\/remediations$/, reply(201, remediationAction())],
    [
      "GET",
      /^\/api\/remediations(\?.*)?$/,
      [
        remediationAction(),
        remediationAction({
          id: "act-2",
          status: "completed",
          is_overdue: false,
          assigned_to_name: null,
          due_date: null,
          evidence_count: 0,
          gap: { gap_type: "B7", requirement_id: "REQ-2", asset_code: null, priority: null },
        }),
      ],
    ],
    ["GET", /^\/api\/remediations\/[^/]+$/, remediationAction()],
    ["PATCH", /^\/api\/remediations\/[^/]+\/progress$/, {}],
    ["POST", /^\/api\/remediations\/[^/]+\/verify$/, ({ body }) => ({ gap_resolved: body.decision === "accept" })],
    ["POST", /^\/api\/remediations\/[^/]+\/evidence$/, reply(201, { id: "rev-2" })],
    ["GET", /^\/api\/remediation-evidence\/[^/]+\/download$/, binary("csv")],
    ["GET", /^\/api\/dashboard$/, DASHBOARD],
    ["GET", /^\/api\/audit-log(\?.*)?$/, auditPage()],
    [
      "GET",
      /^\/api\/platform\/organizations$/,
      [
        organization(),
        organization({ id: "org-2", name: "Banco Inactivo", slug: "inactivo", is_active: false, administrators: [] }),
      ],
    ],
    [
      "POST",
      /^\/api\/platform\/organizations$/,
      ({ body }) => reply(201, organization({ id: "org-3", name: body.name, slug: body.slug, administrators: [] })),
    ],
    [
      "PATCH",
      /^\/api\/platform\/organizations\/[^/]+$/,
      ({ body, path }) => organization({ id: path.split("/").pop(), ...body }),
    ],
    ["POST", /\/admin-invitations$/, reply(201, organization())],
    ["POST", /\/admins\/[^/]+\/invitation\/resend$/, { status: "resent" }],
  ];
  defaults.forEach(([method, pattern, handler]) =>
    routes.push({ method, pattern, handler: typeof handler === "function" ? handler : () => handler }),
  );

  const fetchMock = vi.fn(async (input, options = {}) => {
    const method = String(options.method || "GET").toUpperCase();
    const path = String(input);
    let body = options.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        /* cuerpo no JSON */
      }
    }
    const headers = new Headers(options.headers || {});
    calls.push({ method, path, body, headers });
    const route = routes.find(item => item.method === method && item.pattern.test(path));
    if (!route) return toResponse(reply(404, { detail: `Ruta no simulada: ${method} ${path}` }));
    return toResponse(await route.handler({ method, path, body, headers }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return api;
}
