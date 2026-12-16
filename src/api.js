export const API_URL = import.meta.env.VITE_API_URL ?? "";

function cookieValue(name) {
  const prefix = `${encodeURIComponent(name)}=`;
  const item = document.cookie.split("; ").find(part => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : "";
}

function csrfToken() {
  return cookieValue("__Host-siepric_csrf") || cookieValue("siepric_csrf");
}

async function parseResponse(response) {
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : detail?.message
          ? `${detail.message}${detail.errors?.length ? `: ${detail.errors.slice(0, 5).join(" · ")}` : ""}`
          : `Error HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }
  return payload;
}

async function authFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const method = String(options.method || "GET").toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const token = csrfToken();
    if (token) headers.set("X-CSRF-Token", token);
  }
  return fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
}

export async function fetchHealth() {
  return parseResponse(await fetch(`${API_URL}/api/health`, { credentials: "include" }));
}

export function startSsoLogin(returnTo = "/", portal = "tenant") {
  const params = new URLSearchParams({ return_to: returnTo, portal });
  const target = `${API_URL}/api/auth/sso/login?${params.toString()}`;
  window.location.assign(target);
}

export async function fetchMe() {
  return parseResponse(await authFetch("/api/auth/me"));
}

export async function logout() {
  return parseResponse(await authFetch("/api/auth/logout", { method: "POST" }));
}

export async function fetchDocuments() {
  return parseResponse(await authFetch("/api/documents"));
}

export async function fetchDocument(id) {
  return parseResponse(await authFetch(`/api/documents/${encodeURIComponent(id)}`));
}

export async function processDocument(file, minimumConfidence = 0.65, periodYear = null) {
  const body = new FormData();
  await appendUpload(body, file, "document");
  body.append("minimum_confidence", String(minimumConfidence));
  if (periodYear) body.append("period_year", String(periodYear));
  return parseResponse(await authFetch("/api/documents/process", { method: "POST", body }));
}

export async function updateDocumentPeriod(id, periodYear) {
  return parseResponse(
    await authFetch(`/api/documents/${encodeURIComponent(id)}/period`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ period_year: periodYear }),
    }),
  );
}

export async function fetchProcessingJob(jobId) {
  return parseResponse(await authFetch(`/api/processing-jobs/${encodeURIComponent(jobId)}`));
}

export async function deleteDocument(id) {
  return parseResponse(await authFetch(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" }));
}

export async function updateRequirementManagement(documentId, requirementId, payload) {
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}/management`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    ),
  );
}

export async function updateRequirement(documentId, requirementId, payload) {
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    ),
  );
}

export async function updateRequirementOrder(documentId, requirementIds) {
  return parseResponse(
    await authFetch(`/api/documents/${encodeURIComponent(documentId)}/requirements/order`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requirement_ids: requirementIds }),
    }),
  );
}

export async function fetchAssignees() {
  return parseResponse(await authFetch("/api/users/assignees"));
}

export async function updateRequirementAssignments(documentId, requirementId, payload) {
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}/assignments`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    ),
  );
}

export async function updateMyRequirementResponse(documentId, requirementId, response) {
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}/assignments/me`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response }),
      },
    ),
  );
}

export async function uploadEvidence(documentId, requirementId, file, description = "") {
  const body = new FormData();
  await appendUpload(body, file, "evidence");
  body.append("description", description);
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}/evidence`,
      { method: "POST", body },
    ),
  );
}

export async function reviewEvidence(evidenceId, payload) {
  return parseResponse(
    await authFetch(`/api/evidence/${encodeURIComponent(evidenceId)}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function downloadEvidence(evidenceId, filename) {
  const response = await authFetch(`/api/evidence/${encodeURIComponent(evidenceId)}/download`);
  if (!response.ok) await parseResponse(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || "evidencia";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function fetchAssets() {
  return parseResponse(await authFetch("/api/assets"));
}

export async function fetchAssetRequirements(assetId) {
  return parseResponse(await authFetch(`/api/assets/${encodeURIComponent(assetId)}/requirements`));
}

export async function importAssets(file) {
  const body = new FormData();
  await appendUpload(body, file, "assets_csv");
  return parseResponse(await authFetch("/api/assets/import", { method: "POST", body }));
}

export async function downloadAssetTemplate() {
  const response = await authFetch("/api/assets/template.csv");
  if (!response.ok) await parseResponse(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "siepric-activos.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function updateRequirementAssets(documentId, requirementId, payload) {
  return parseResponse(
    await authFetch(
      `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}/assets`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    ),
  );
}

export async function fetchUsers() {
  return parseResponse(await authFetch("/api/users"));
}

export async function inviteUser(payload) {
  return parseResponse(
    await authFetch("/api/users/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function resendUserInvitation(id) {
  return parseResponse(
    await authFetch(`/api/users/${id}/invitation/resend`, {
      method: "POST",
    }),
  );
}

export async function updateUser(id, payload) {
  return parseResponse(
    await authFetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function deleteUser(id) {
  return parseResponse(await authFetch(`/api/users/${id}`, { method: "DELETE" }));
}

export async function fetchPlatformOrganizations() {
  return parseResponse(await authFetch("/api/platform/organizations"));
}

export async function createPlatformOrganization(payload) {
  return parseResponse(
    await authFetch("/api/platform/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function updatePlatformOrganization(id, payload) {
  return parseResponse(
    await authFetch(`/api/platform/organizations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function invitePlatformOrganizationAdmin(id, payload) {
  return parseResponse(
    await authFetch(`/api/platform/organizations/${encodeURIComponent(id)}/admin-invitations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

export async function resendPlatformAdminInvitation(tenantId, userId) {
  return parseResponse(
    await authFetch(
      `/api/platform/organizations/${encodeURIComponent(tenantId)}/admins/${encodeURIComponent(userId)}/invitation/resend`,
      { method: "POST" },
    ),
  );
}

export async function openPdf(documentId, page) {
  const response = await authFetch(`/api/documents/${encodeURIComponent(documentId)}/pdf`);
  if (!response.ok) await parseResponse(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  window.open(`${url}${page ? `#page=${page}` : ""}`, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 120000);
}

// ---------------------------------------------------------------------------
// Bloque final: evaluación determinista -> brecha -> priorización -> remediación
// ---------------------------------------------------------------------------
function jsonRequest(method, path, payload) {
  return authFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

function query(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && value !== "todos") search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

const reqPath = (documentId, requirementId) =>
  `/api/documents/${encodeURIComponent(documentId)}/requirements/${encodeURIComponent(requirementId)}`;

export async function fetchTaxonomy() {
  return parseResponse(await authFetch("/api/evaluation/taxonomy"));
}

export async function updateRequirementSeverity(documentId, requirementId, payload) {
  return parseResponse(await jsonRequest("PATCH", `${reqPath(documentId, requirementId)}/risk-settings`, payload));
}

export async function updateRequirementControls(documentId, requirementId, descriptions) {
  return parseResponse(await jsonRequest("PUT", `${reqPath(documentId, requirementId)}/controls`, { descriptions }));
}

export async function assessControl(controlId, payload) {
  return parseResponse(await jsonRequest("PUT", `/api/controls/${encodeURIComponent(controlId)}/assessment`, payload));
}

export async function assessEvidence(controlId, payload) {
  return parseResponse(
    await jsonRequest("PUT", `/api/controls/${encodeURIComponent(controlId)}/evidence-assessment`, payload),
  );
}

export async function approveRule(documentId, requirementId) {
  return parseResponse(await jsonRequest("POST", `${reqPath(documentId, requirementId)}/rules/approve`));
}

export async function fetchRules(documentId, requirementId) {
  return parseResponse(await authFetch(`${reqPath(documentId, requirementId)}/rules`));
}

export async function fetchManagementHistory(documentId, requirementId) {
  return parseResponse(await authFetch(`${reqPath(documentId, requirementId)}/management/history`));
}

export async function runEvaluation(documentId, requirementIds = null) {
  return parseResponse(
    await jsonRequest(
      "POST",
      `/api/documents/${encodeURIComponent(documentId)}/evaluations`,
      requirementIds ? { requirement_ids: requirementIds } : {},
    ),
  );
}

export async function fetchEvaluations(documentId) {
  return parseResponse(await authFetch(`/api/documents/${encodeURIComponent(documentId)}/evaluations`));
}

export async function fetchEvaluation(runId) {
  return parseResponse(await authFetch(`/api/evaluations/${encodeURIComponent(runId)}`));
}

export async function fetchGaps(filters = {}) {
  return parseResponse(await authFetch(`/api/gaps${query(filters)}`));
}

export async function fetchGapFilters() {
  return parseResponse(await authFetch("/api/gaps/filters"));
}

export async function fetchPrioritizationModel() {
  return parseResponse(await authFetch("/api/gaps/model"));
}

export async function fetchGap(gapId) {
  return parseResponse(await authFetch(`/api/gaps/${encodeURIComponent(gapId)}`));
}

export async function reviewGapPriority(gapId, payload) {
  return parseResponse(await jsonRequest("PATCH", `/api/gaps/${encodeURIComponent(gapId)}/priority`, payload));
}

export async function createRemediation(gapId, payload) {
  return parseResponse(await jsonRequest("POST", `/api/gaps/${encodeURIComponent(gapId)}/remediations`, payload));
}

export async function fetchRemediations(filters = {}) {
  return parseResponse(await authFetch(`/api/remediations${query(filters)}`));
}

export async function fetchRemediation(actionId) {
  return parseResponse(await authFetch(`/api/remediations/${encodeURIComponent(actionId)}`));
}

export async function updateRemediationProgress(actionId, payload) {
  return parseResponse(
    await jsonRequest("PATCH", `/api/remediations/${encodeURIComponent(actionId)}/progress`, payload),
  );
}

export async function verifyRemediation(actionId, payload) {
  return parseResponse(await jsonRequest("POST", `/api/remediations/${encodeURIComponent(actionId)}/verify`, payload));
}

export async function uploadRemediationEvidence(actionId, file, description = "") {
  const body = new FormData();
  await appendUpload(body, file, "remediation_evidence");
  body.append("description", description);
  return parseResponse(
    await authFetch(`/api/remediations/${encodeURIComponent(actionId)}/evidence`, { method: "POST", body }),
  );
}

export async function downloadRemediationEvidence(evidenceId, filename) {
  const response = await authFetch(`/api/remediation-evidence/${encodeURIComponent(evidenceId)}/download`);
  if (!response.ok) await parseResponse(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || "evidencia";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function fetchDashboard() {
  return parseResponse(await authFetch("/api/dashboard"));
}

export async function fetchAuditLog(filters = {}) {
  return parseResponse(await authFetch(`/api/audit-log${query(filters)}`));
}

export async function fetchProcessingRuns(documentId) {
  return parseResponse(await authFetch(`/api/documents/${encodeURIComponent(documentId)}/processing-runs`));
}

export async function reprocessDocument(documentId, minimumConfidence) {
  return parseResponse(
    await jsonRequest(
      "POST",
      `/api/documents/${encodeURIComponent(documentId)}/reprocess`,
      minimumConfidence ? { minimum_confidence: minimumConfidence } : {},
    ),
  );
}

export async function archiveDocument(documentId) {
  return parseResponse(await jsonRequest("POST", `/api/documents/${encodeURIComponent(documentId)}/archive`));
}

// Los archivos se suben directo a S3 con una URL prefirmada: el cuerpo grande
// no pasa por CloudFront/WAF ni por la API, que luego recibe solo upload_id.
async function stageUpload(file, purpose) {
  const ticket = await parseResponse(
    await authFetch("/api/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose,
        filename: file.name,
        size: file.size,
        content_type: file.type || "application/octet-stream",
      }),
    }),
  );
  const put = await fetch(ticket.url, { method: "PUT", headers: ticket.headers, body: file });
  if (!put.ok) throw new Error("No se pudo subir el archivo. Intentá de nuevo.");
  return ticket.upload_id;
}

async function appendUpload(form, file, purpose) {
  form.append("upload_id", await stageUpload(file, purpose));
  form.append("filename", file.name);
}
