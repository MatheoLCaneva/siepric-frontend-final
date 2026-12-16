import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  approveRule,
  assessControl,
  assessEvidence,
  createRemediation,
  downloadRemediationEvidence,
  fetchAssignees,
  fetchAuditLog,
  fetchDashboard,
  fetchEvaluation,
  fetchEvaluations,
  fetchGap,
  fetchGapFilters,
  fetchGaps,
  fetchManagementHistory,
  fetchRemediation,
  fetchRemediations,
  fetchUsers,
  reviewGapPriority,
  runEvaluation,
  updateRemediationProgress,
  updateRequirementControls,
  updateRequirementSeverity,
  uploadRemediationEvidence,
  verifyRemediation,
} from "./api";
import { CloseIcon } from "./icons";
import { actionLabel, entityLabel } from "./labels";
import FilePicker from "./FilePicker";

// ---------------------------------------------------------------------------
// Constantes y utilidades
// ---------------------------------------------------------------------------
export const PRIORITY = {
  critical: { label: "Crítica", tone: "danger" },
  high: { label: "Alta", tone: "warning" },
  medium: { label: "Media", tone: "info" },
  low: { label: "Baja", tone: "neutral" },
};

export const GAP_TYPES = {
  B1: "Control ausente",
  B2: "Control parcial",
  B3: "Evidencia inexistente",
  B4: "Evidencia insuficiente",
  B5: "Evidencia vencida",
  B6: "Brecha de alcance",
  B7: "Brecha de datos",
  B8: "Brecha de trazabilidad",
  B9: "Brecha de no repudio",
};

const RESULT_LABELS = {
  compliant: { label: "Cumple", tone: "success" },
  non_compliant: { label: "No cumple", tone: "danger" },
  evidence_insufficient: { label: "Evidencia insuficiente", tone: "warning" },
  not_evaluable: { label: "No evaluable", tone: "muted" },
};

const GAP_STATUS = {
  open: { label: "Abierta", tone: "danger" },
  in_treatment: { label: "En tratamiento", tone: "info" },
  resolved: { label: "Resuelta", tone: "success" },
};

const ACTION_STATUS = {
  pending: { label: "Pendiente", tone: "neutral" },
  in_progress: { label: "En curso", tone: "info" },
  in_review: { label: "En revisión", tone: "warning" },
  completed: { label: "Verificada", tone: "success" },
  reopened: { label: "Reabierta", tone: "danger" },
};

const SEVERITY = {
  low: { label: "Baja", value: 0.25 },
  medium: { label: "Media", value: 0.5 },
  high: { label: "Alta", value: 0.75 },
  critical: { label: "Crítica", value: 1 },
};

const CONTROL_STATUS = {
  implemented: "Implementado",
  partial: "Parcialmente implementado",
  not_implemented: "No implementado",
  unknown: "Desconocido",
};

const SCOPE_LABELS = { yes: "Sí", partial: "Parcial", no: "No" };

const QUALITY = {
  complete: { label: "Completa", q: 0 },
  minor_observations: { label: "Observaciones menores", q: 0.33 },
  insufficient: { label: "Insuficiente", q: 0.66 },
  invalid: { label: "No válida / inexistente", q: 1 },
};

const FEATURE_LABELS = {
  E: "Exposición",
  C: "Criticidad",
  D: "Sensibilidad",
  O: "Impacto",
  N: "Severidad normativa",
  Q: "Insuficiencia de evidencia",
};

function fmtDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function fmtDay(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`));
}

function fmtDecimal(value) {
  return new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(value) || 0,
  );
}

// La explicación del backend incluye el valor normalizado entre paréntesis.
function cleanFactor(text) {
  const clean = String(text || "")
    .replace(/\s*\(\s*-?\d+(?:[.,]\d+)?\s*\)/g, "")
    .trim();
  return clean ? clean[0].toUpperCase() + clean.slice(1) : clean;
}

function fmtPct(value) {
  return typeof value === "number" ? `${Math.round(value * 100)} %` : "—";
}

function fmtBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function can(user, permission) {
  return Boolean(user?.permissions?.includes(permission));
}

function Button({ children, variant = "primary", className = "", ...props }) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}

function Badge({ children, tone = "neutral", className = "", ...props }) {
  return (
    <span className={`badge ${tone} ${className}`} {...props}>
      {children}
    </span>
  );
}

export function PriorityBadge({ priority, muted = false }) {
  if (!priority) return <Badge tone="muted">Sin calcular</Badge>;
  const item = PRIORITY[priority] || { label: priority, tone: "neutral" };
  return (
    <Badge tone={item.tone} className={muted ? "faded" : ""}>
      {item.label}
    </Badge>
  );
}

function GapTypeBadge({ type, compact = false }) {
  if (!type) return null;
  return <span className={`gap-type ${compact ? "compact" : ""}`}>{GAP_TYPES[type] || type}</span>;
}

function ResultBadge({ result }) {
  const item = RESULT_LABELS[result] || { label: result, tone: "neutral" };
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

function StatusBadge({ map, status }) {
  const item = map[status] || { label: status, tone: "neutral" };
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

function splitLines(value) {
  return value
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// 1. Panel "Controles y evaluación" dentro del requisito
// ---------------------------------------------------------------------------
function SeverityForm({ req, documentId, onChanged, onToast }) {
  const current = req.severidad || {};
  const [severity, setSeverity] = useState(current.normative_severity || "");
  const [reason, setReason] = useState(current.severity_reason || "");
  const [days, setDays] = useState(current.evidence_validity_days || 365);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSeverity(current.normative_severity || "");
    setReason(current.severity_reason || "");
    setDays(current.evidence_validity_days || 365);
  }, [req.id_requisito, current.severity_set_at]);

  async function save() {
    if (!severity) {
      onToast("Elegí una severidad normativa.");
      return;
    }
    setSaving(true);
    try {
      await updateRequirementSeverity(documentId, req.id_requisito, {
        normative_severity: severity,
        severity_reason: reason,
        evidence_validity_days: Number(days),
      });
      onToast("Severidad normativa guardada.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="workflow-section">
      <div className="workflow-intro">
        <strong>Severidad normativa</strong>
        <span>Nivel de exigencia del requisito según su impacto regulatorio.</span>
      </div>
      <div className="form-grid three">
        <label>
          Severidad
          <select value={severity} onChange={e => setSeverity(e.target.value)}>
            <option value="">Sin definir</option>
            {Object.entries(SEVERITY).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vigencia de la evidencia (días)
          <input type="number" min="1" max="3660" value={days} onChange={e => setDays(e.target.value)} />
        </label>
        <label>
          Justificación
          <input
            value={reason}
            onChange={e => setReason(e.target.value)}
            maxLength="2000"
            placeholder="Requisito obligatorio asociado a…"
          />
        </label>
      </div>
      <div className="workflow-actions">
        {current.severity_set_at && <small className="muted-value">Definida {fmtDate(current.severity_set_at)}</small>}
        <Button onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar severidad"}
        </Button>
      </div>
    </section>
  );
}

function ControlsEditor({ req, documentId, onChanged, onToast }) {
  const controls = req.controles || [];
  const [text, setText] = useState(controls.map(c => c.description).join("\n"));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setText(controls.map(c => c.description).join("\n"));
  }, [req.id_requisito, JSON.stringify(controls.map(c => c.id))]);

  async function save() {
    setSaving(true);
    try {
      await updateRequirementControls(documentId, req.id_requisito, splitLines(text));
      onToast("Controles esperados actualizados.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="workflow-section">
      <div className="workflow-intro">
        <strong>Controles esperados</strong>
        <span>Un control por línea.</span>
      </div>
      <textarea rows="4" value={text} onChange={e => setText(e.target.value)} placeholder="Un control por línea…" />
      <div className="workflow-actions">
        <span className="result-count">
          {controls.length} control{controls.length === 1 ? "" : "es"}
        </span>
        <Button variant="secondary" onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar controles"}
        </Button>
      </div>
    </section>
  );
}

function EvidenceAssessmentForm({ control, asset, req, onChanged, onToast }) {
  const existing = control.evidence_reviews?.[asset.id];
  const files = req.evidencias || [];
  const [form, setForm] = useState({
    quality_level: existing?.quality_level || "complete",
    asset_scope: existing?.asset_scope || "yes",
    control_scope: existing?.control_scope || "yes",
    is_current: existing ? existing.is_current : true,
    period_coverage: existing?.period_coverage || "yes",
    traceable: existing ? existing.traceable : true,
    attributable: existing ? existing.attributable : true,
    review_note: existing?.review_note || "",
    evidence_ids: existing?.evidence_ids || files.filter(f => f.status === "accepted").map(f => f.id),
  });
  const [saving, setSaving] = useState(false);
  const field = (name, value) => setForm(current => ({ ...current, [name]: value }));
  const toggleFile = id =>
    field(
      "evidence_ids",
      form.evidence_ids.includes(id) ? form.evidence_ids.filter(x => x !== id) : [...form.evidence_ids, id],
    );

  async function save() {
    setSaving(true);
    try {
      const saved = await assessEvidence(control.id, { ...form, asset_id: asset.id });
      onToast("Evidencia evaluada.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  const tri = (name, label) => (
    <label>
      {label}
      <select value={form[name]} onChange={e => field(name, e.target.value)}>
        <option value="yes">Sí</option>
        <option value="partial">Parcial</option>
        <option value="no">No</option>
      </select>
    </label>
  );
  const yn = (name, label) => (
    <label className="check-inline">
      <input type="checkbox" checked={form[name]} onChange={e => field(name, e.target.checked)} />
      {label}
    </label>
  );

  return (
    <div className="assessment-form">
      <div className="form-grid two">
        {tri("asset_scope", "¿Corresponde al activo?")}
        {tri("control_scope", "¿Corresponde al control?")}
        {tri("period_coverage", "¿Cubre el período solicitado?")}
        <label>
          Calidad global
          <select value={form.quality_level} onChange={e => field("quality_level", e.target.value)}>
            {Object.entries(QUALITY).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="check-row">
        {yn("is_current", "Está vigente")}
        {yn("traceable", "Origen trazable")}
        {yn("attributable", "Permite atribución / no repudio")}
      </div>
      {files.length > 0 && (
        <div className="file-picker">
          <span className="field-label">Archivos que respaldan esta evaluación</span>
          {files.map(f => (
            <label key={f.id} className={form.evidence_ids.includes(f.id) ? "selected" : ""}>
              <input type="checkbox" checked={form.evidence_ids.includes(f.id)} onChange={() => toggleFile(f.id)} />
              <span>
                {f.original_filename} <small>{f.status}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      <input
        value={form.review_note}
        onChange={e => field("review_note", e.target.value)}
        placeholder="Observación de la evaluación"
        maxLength="3000"
      />
      <div className="workflow-actions">
        {existing && (
          <small className="muted-value">
            Última evaluación {fmtDate(existing.reviewed_at)} · {existing.reviewed_by_name || "—"}
          </small>
        )}
        <Button variant="secondary" onClick={save} disabled={saving}>
          {saving ? "…" : existing ? "Actualizar evaluación" : "Guardar evaluación"}
        </Button>
      </div>
    </div>
  );
}

function ControlAssetMatrix({ req, user, onChanged, onToast }) {
  const controls = req.controles || [];
  const assets = req.activos || [];
  const [open, setOpen] = useState(null);
  const canAssess = can(user, "controls:manage");

  async function setStatus(control, asset, status) {
    try {
      await assessControl(control.id, { asset_id: asset.id, status, note: "" });
      await onChanged();
    } catch (error) {
      onToast(error.message);
    }
  }

  if (!controls.length || !assets.length) {
    return (
      <div className="workflow-empty">
        Definí al menos un control esperado y asociá un activo para relevar su estado.
      </div>
    );
  }

  return (
    <div className="control-matrix">
      {controls.map(control => (
        <article key={control.id} className="control-card">
          <header>
            <strong>{control.description}</strong>
            <Badge tone="muted">{control.source === "nlp" ? "extraído" : "manual"}</Badge>
          </header>
          <table>
            <thead>
              <tr>
                <th>Activo</th>
                <th>Estado del control</th>
                <th>Evidencia</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {assets.map(asset => {
                const assessment = control.assessments?.[asset.id];
                const review = control.evidence_reviews?.[asset.id];
                const key = `${control.id}:${asset.id}`;
                const gap = (req.brechas_abiertas || []).find(
                  g => g.control_id === control.id && g.asset_id === asset.id,
                );
                return (
                  <React.Fragment key={asset.id}>
                    <tr>
                      <td>
                        <strong>{asset.asset_code}</strong>
                        <span className="muted-value"> {asset.name}</span>
                        {gap && <GapTypeBadge type={gap.gap_type} />}
                      </td>
                      <td>
                        {canAssess ? (
                          <select
                            value={assessment?.status || ""}
                            onChange={e => setStatus(control, asset, e.target.value)}
                          >
                            <option value="" disabled>
                              Sin relevar
                            </option>
                            {Object.entries(CONTROL_STATUS).map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{CONTROL_STATUS[assessment?.status] || "Sin relevar"}</span>
                        )}
                      </td>
                      <td>
                        {review ? (
                          <span className={`q-chip q-${Math.round(review.quality_value * 100)}`}>
                            {QUALITY[review.quality_level]?.label}
                          </span>
                        ) : (
                          <span className="muted-value">Sin evaluar</span>
                        )}
                      </td>
                      <td>
                        {can(user, "evidence:review") && (
                          <button className="text-button" onClick={() => setOpen(open === key ? null : key)}>
                            {open === key ? "Cerrar" : "Evaluar evidencia"}
                          </button>
                        )}
                      </td>
                    </tr>
                    {open === key && (
                      <tr className="expanded">
                        <td colSpan="4">
                          <EvidenceAssessmentForm
                            control={control}
                            asset={asset}
                            req={req}
                            onChanged={onChanged}
                            onToast={onToast}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </article>
      ))}
    </div>
  );
}

export function RequirementEvaluationPanel({ req, documentId, user, onChanged, onToast }) {
  const [approving, setApproving] = useState(false);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState(null);
  const rule = req.regla_aprobada;
  const severity = req.severidad?.normative_severity;
  const readyForRule = severity && (req.controles || []).length > 0;

  async function approve() {
    setApproving(true);
    try {
      const saved = await approveRule(documentId, req.id_requisito);
      onToast(`Regla v${saved.version} aprobada.`);
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setApproving(false);
    }
  }

  async function evaluateOne() {
    setRunning(true);
    try {
      const run = await runEvaluation(documentId, [req.id_requisito]);
      onToast(
        `Evaluado: ${run.total_items} unidad${run.total_items === 1 ? "" : "es"}, ${run.total_gaps} brecha${run.total_gaps === 1 ? "" : "s"}.`,
      );
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setRunning(false);
    }
  }

  async function loadHistory() {
    try {
      setHistory(await fetchManagementHistory(documentId, req.id_requisito));
    } catch (error) {
      onToast(error.message);
    }
  }

  const manage = can(user, "rules:manage");
  return (
    <div className="workflow-panel">
      {manage && <SeverityForm req={req} documentId={documentId} onChanged={onChanged} onToast={onToast} />}
      {manage ? <ControlsEditor req={req} documentId={documentId} onChanged={onChanged} onToast={onToast} /> : null}

      <section className="workflow-section">
        <div className="workflow-intro">
          <strong>Regla de evaluación</strong>
        </div>
        <div className="rule-line">
          {rule ? (
            <>
              <Badge tone="success">Aprobada · v{rule.version}</Badge>
              <small className="muted-value">{fmtDate(rule.approved_at)}</small>
            </>
          ) : (
            <Badge tone="warning">Sin regla aprobada</Badge>
          )}
          {manage && (
            <Button
              variant="secondary"
              onClick={approve}
              disabled={approving || !readyForRule}
              title={readyForRule ? "" : "Definí la severidad y al menos un control"}
            >
              {approving ? "…" : rule ? "Reaprobar con la configuración actual" : "Aprobar regla"}
            </Button>
          )}
          {can(user, "evaluations:run") && (
            <Button onClick={evaluateOne} disabled={running || !rule}>
              {running ? "Evaluando…" : "Evaluar este requisito"}
            </Button>
          )}
        </div>
      </section>

      <section className="workflow-section">
        <div className="workflow-intro">
          <strong>Estado del control y evidencia por activo</strong>
        </div>
        <ControlAssetMatrix req={req} user={user} onChanged={onChanged} onToast={onToast} />
      </section>

      {(req.brechas_abiertas || []).length > 0 && (
        <section className="workflow-section">
          <h3>Brechas abiertas de este requisito</h3>
          <ul className="mini-gaps">
            {req.brechas_abiertas.map(g => (
              <li key={g.id}>
                <GapTypeBadge type={g.gap_type} />
                <PriorityBadge priority={g.priority} />
                <StatusBadge map={GAP_STATUS} status={g.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="workflow-section">
        <div className="section-row">
          <h3>Historial de gestión</h3>
          {history === null && (
            <button className="text-button" onClick={loadHistory}>
              Ver historial
            </button>
          )}
        </div>
        {history &&
          (history.length ? (
            <ul className="timeline">
              {history.map((h, i) => (
                <li key={i}>
                  <span>{fmtDate(h.changed_at)}</span>
                  <strong>{h.status}</strong>
                  {h.note && <p>{h.note}</p>}
                  <small>{h.changed_by_name || "—"}</small>
                </li>
              ))}
            </ul>
          ) : (
            <div className="workflow-empty">Sin cambios registrados.</div>
          ))}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Evaluación del documento completo (corridas del motor)
// ---------------------------------------------------------------------------
export function DocumentEvaluationsView({ document, user, onToast, onOpenGap }) {
  const [runs, setRuns] = useState(null);
  const [detail, setDetail] = useState(null);
  const [running, setRunning] = useState(false);
  const [filter, setFilter] = useState("todos");

  async function load() {
    try {
      setRuns(await fetchEvaluations(document.id));
    } catch (error) {
      onToast(error.message);
    }
  }
  useEffect(() => {
    setDetail(null);
    load();
  }, [document.id]);

  async function run() {
    setRunning(true);
    try {
      const result = await runEvaluation(document.id);
      onToast(
        `Evaluación completa: ${result.total_gaps} brecha${result.total_gaps === 1 ? "" : "s"} detectada${result.total_gaps === 1 ? "" : "s"}.`,
      );
      setDetail(result);
      await load();
    } catch (error) {
      onToast(error.message);
    } finally {
      setRunning(false);
    }
  }

  async function open(runId) {
    try {
      setDetail(await fetchEvaluation(runId));
    } catch (error) {
      onToast(error.message);
    }
  }

  const items = useMemo(
    () => (detail?.items || []).filter(i => filter === "todos" || i.result === filter),
    [detail, filter],
  );

  return (
    <div className="requirements-area">
      <div className="toolbar">
        <div className="eval-intro">
          <strong>Evaluación de cumplimiento</strong>
        </div>
        {can(user, "evaluations:run") && (
          <Button onClick={run} disabled={running}>
            {running ? "Evaluando…" : "Ejecutar evaluación del documento"}
          </Button>
        )}
      </div>
      <div className="eval-layout">
        <aside className="table-card runs-list">
          <table>
            <colgroup>
              <col style={{ width: "46%" }} />
              <col style={{ width: "24%" }} />
              <col style={{ width: "30%" }} />
            </colgroup>
            <thead>
              <tr>
                <th>Corrida</th>
                <th>Ítems</th>
                <th>Brechas</th>
              </tr>
            </thead>
            <tbody>
              {(runs || []).map(r => (
                <tr key={r.id} className={detail?.id === r.id ? "active" : ""} onClick={() => open(r.id)}>
                  <td>
                    <strong>{fmtDate(r.completed_at || r.started_at)}</strong>
                    <span>{r.started_by_name || "—"}</span>
                  </td>
                  <td>{r.total_items}</td>
                  <td>{r.total_gaps}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {runs && !runs.length && <div className="no-results">Todavía no se ejecutó ninguna evaluación.</div>}
        </aside>
        <div className="table-card">
          {detail ? (
            <>
              <div className="run-summary">
                {Object.entries(RESULT_LABELS).map(([key, item]) => (
                  <button
                    key={key}
                    className={filter === key ? "active" : ""}
                    onClick={() => setFilter(filter === key ? "todos" : key)}
                  >
                    <span>{item.label}</span>
                    <strong>{detail.summary?.[key] || 0}</strong>
                  </button>
                ))}
                <div className="gap-type-summary">
                  {Object.entries(detail.summary?.gap_types || {}).map(([t, n]) => (
                    <span key={t}>
                      {GAP_TYPES[t] || t} <b>{n}</b>
                    </span>
                  ))}
                </div>
              </div>
              <table className="eval-items">
                <colgroup>
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "15%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "25%" }} />
                  <col style={{ width: "24%" }} />
                  <col style={{ width: "14%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Requisito</th>
                    <th>Control</th>
                    <th>Activo</th>
                    <th>Resultado</th>
                    <th>Brecha</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map(i => (
                    <tr key={i.id}>
                      <td>
                        <strong>{i.reference || i.requirement_id}</strong>
                      </td>
                      <td>{i.control_description || <span className="muted-value">—</span>}</td>
                      <td>{i.asset_code || <span className="muted-value">—</span>}</td>
                      <td>
                        <ResultBadge result={i.result} />
                      </td>
                      <td>
                        {i.primary_gap_type ? (
                          <span className="gap-cell" title={(i.gap_reasons || []).map(r => r.detail).join("\n")}>
                            <GapTypeBadge type={i.primary_gap_type} />
                            {i.gap_reasons?.length > 1 && (
                              <small className="muted-value">+{i.gap_reasons.length - 1}</small>
                            )}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {i.gap_id && (
                          <button className="text-button" onClick={() => onOpenGap(i.gap_id)}>
                            Ver brecha
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!items.length && <div className="no-results">Sin resultados para este filtro.</div>}
            </>
          ) : (
            <div className="no-results">Elegí una corrida o ejecutá una evaluación.</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Listado global de brechas (RF018 / RF028)
// ---------------------------------------------------------------------------
export function GapsView({ user, onToast, initialGapId = null, onGapOpened }) {
  const [gaps, setGaps] = useState(null);
  const [options, setOptions] = useState({ documents: [], owner_areas: [], assignees: [] });
  const [filters, setFilters] = useState({
    status: "todos",
    priority: "todos",
    gap_type: "todos",
    document_id: "todos",
    owner_area: "todos",
    assignee_id: "todos",
    q: "",
    include_resolved: false,
  });
  const [openId, setOpenId] = useState(initialGapId);

  async function load(current = filters) {
    try {
      const { include_resolved, ...rest } = current;
      setGaps(await fetchGaps({ ...rest, include_resolved: include_resolved ? "true" : undefined }));
    } catch (error) {
      onToast(error.message);
    }
  }
  useEffect(() => {
    load();
    fetchGapFilters()
      .then(setOptions)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (initialGapId) setOpenId(initialGapId);
  }, [initialGapId]);

  function setFilter(name, value) {
    const next = { ...filters, [name]: value };
    setFilters(next);
    load(next);
  }

  const counts = useMemo(() => {
    const out = { critical: 0, high: 0, medium: 0, low: 0, none: 0 };
    (gaps || []).forEach(g => {
      out[g.priority.effective || "none"] += 1;
    });
    return out;
  }, [gaps]);

  return (
    <main className="main gaps-page">
      <header className="page-header">
        <div>
          <h1>Brechas de cumplimiento</h1>
        </div>
      </header>
      <div className="inventory-summary">
        {["critical", "high", "medium", "low"].map(p => (
          <div key={p}>
            <span className={`inv-value ${p}`}>{counts[p]}</span>
            <span className="inv-label">{PRIORITY[p].label}</span>
          </div>
        ))}
        <div>
          <span className="inv-value">{counts.none}</span>
          <span className="inv-label">Sin priorizar</span>
        </div>
      </div>
      <div className="toolbar gaps-toolbar filter-bar">
        <input
          className="workflow-search"
          value={filters.q}
          onChange={e => setFilters({ ...filters, q: e.target.value })}
          onKeyDown={e => e.key === "Enter" && load()}
          placeholder="Buscar requisito, activo o control…"
        />
        <select value={filters.priority} onChange={e => setFilter("priority", e.target.value)}>
          <option value="todos">Toda prioridad</option>
          {Object.entries(PRIORITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={filters.gap_type} onChange={e => setFilter("gap_type", e.target.value)}>
          <option value="todos">Todo tipo</option>
          {Object.entries(GAP_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={filters.status} onChange={e => setFilter("status", e.target.value)}>
          <option value="todos">Abiertas y en tratamiento</option>
          {Object.entries(GAP_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={filters.document_id} onChange={e => setFilter("document_id", e.target.value)}>
          <option value="todos">Toda normativa</option>
          {options.documents.map(d => (
            <option key={d.id} value={d.id}>
              {d.filename} · {d.period_year}
            </option>
          ))}
        </select>
        <select value={filters.owner_area} onChange={e => setFilter("owner_area", e.target.value)}>
          <option value="todos">Toda área</option>
          {options.owner_areas.map(a => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select value={filters.assignee_id} onChange={e => setFilter("assignee_id", e.target.value)}>
          <option value="todos">Todo responsable</option>
          {options.assignees.map(u => (
            <option key={u.id} value={u.id}>
              {u.display_name}
            </option>
          ))}
        </select>
        <span className="result-count">{gaps?.length ?? "…"}</span>
      </div>
      <div className="table-card gaps-table stack-table">
        <table>
          <colgroup>
            <col style={{ width: "11%" }} />
            <col style={{ width: "28%" }} />
            <col style={{ width: "19%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "15%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Prioridad</th>
              <th>Brecha</th>
              <th>Requisito</th>
              <th>Activo</th>
              <th>Estado</th>
              <th>Responsable</th>
            </tr>
          </thead>
          <tbody>
            {(gaps || []).map(g => (
              <tr key={g.id} className="clickable" onClick={() => setOpenId(g.id)}>
                <td>
                  <div className="priority-cell">
                    <PriorityBadge priority={g.priority.effective} />
                    {g.priority.final && g.priority.final !== g.priority.predicted && (
                      <small title={`Sugerida: ${PRIORITY[g.priority.predicted]?.label}`}>
                        sugerida {PRIORITY[g.priority.predicted]?.label}
                      </small>
                    )}
                    {g.priority.predicted && !g.priority.final && <small>Sin confirmar</small>}
                  </div>
                </td>
                <td>
                  <strong>{GAP_TYPES[g.gap_type]}</strong>
                  <span title={g.control_description || ""}>{g.control_description || "Sin control definido"}</span>
                </td>
                <td>
                  <strong>{g.reference || g.requirement_id}</strong>
                  <span title={g.document_filename}>
                    {g.document_filename} · {g.period_year}
                  </span>
                </td>
                <td>
                  {g.asset_code ? (
                    <>
                      <strong>{g.asset_code}</strong>
                      <span>{g.asset_owner_area || g.asset_name}</span>
                    </>
                  ) : (
                    <span className="muted-value">—</span>
                  )}
                </td>
                <td>
                  <StatusBadge map={GAP_STATUS} status={g.status} />
                </td>
                <td>
                  <strong className={g.assignees ? "" : "assignee-none"}>{g.assignees || "Sin asignar"}</strong>
                  {g.next_due_date && <span className="due">vence {fmtDay(g.next_due_date)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {gaps && !gaps.length && <div className="no-results">No hay brechas para estos filtros.</div>}
      </div>
      {openId && (
        <GapDetail
          gapId={openId}
          user={user}
          onToast={onToast}
          onChanged={() => load()}
          onClose={() => {
            setOpenId(null);
            onGapOpened?.(null);
          }}
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------
// 4. Detalle de brecha (RF029): origen, evaluación, evidencia, priorización, tratamiento
// ---------------------------------------------------------------------------
function FeatureBars({ features }) {
  return (
    <div className="dimension-list">
      {Object.entries(features).map(([k, v]) => (
        <div className="dimension" key={k}>
          <span className="dim-label">{FEATURE_LABELS[k]}</span>
          <span className="dim-bar">
            <i style={{ width: `${Math.round(v * 100)}%` }} />
          </span>
          <span className="dim-value">{fmtDecimal(v)}</span>
        </div>
      ))}
    </div>
  );
}

function PriorityReview({ gap, user, onChanged, onToast }) {
  const current = gap.prioritizations?.find(p => p.is_current);
  const [priority, setPriority] = useState(current?.final_priority || current?.predicted_priority || "high");
  const [reason, setReason] = useState(current?.override_reason || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setPriority(current?.final_priority || current?.predicted_priority || "high");
    setReason(current?.override_reason || "");
  }, [current?.id]);

  if (!current)
    return (
      <div className="workflow-empty">
        La brecha no tiene priorización: falta el activo asociado o la severidad normativa del requisito.
      </div>
    );

  async function save() {
    setSaving(true);
    try {
      await reviewGapPriority(gap.id, { final_priority: priority, override_reason: reason });
      onToast("Prioridad registrada.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="priority-review">
      <div className="priority-grid">
        <div className="priority-box">
          <span className="field-label">Prioridad sugerida</span>
          <PriorityBadge priority={current.predicted_priority} />
          <small>confianza {fmtPct(current.confidence)}</small>
        </div>
        <div className="priority-box">
          <span className="field-label">Prioridad final</span>
          {can(user, "gaps:review") ? (
            <>
              <select value={priority} onChange={e => setPriority(e.target.value)}>
                {["critical", "high", "medium", "low"].map(k => (
                  <option key={k} value={k}>
                    {PRIORITY[k].label}
                  </option>
                ))}
              </select>
              <input
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder={
                  priority !== current.predicted_priority
                    ? "Justificación (obligatoria si difiere)"
                    : "Justificación (opcional)"
                }
                maxLength="3000"
              />
              <Button onClick={save} disabled={saving}>
                {saving ? "…" : current.final_priority ? "Actualizar decisión" : "Confirmar prioridad"}
              </Button>
            </>
          ) : (
            <PriorityBadge priority={current.final_priority} />
          )}
          {current.reviewed_at && (
            <small>
              {current.reviewed_by_name} · {fmtDate(current.reviewed_at)}
            </small>
          )}
        </div>
      </div>
      <section className="detail-section">
        <h3>Factores considerados</h3>
        <FeatureBars features={current.features} />
        {current.explanation?.top_factors?.length > 0 && (
          <div className="factors">
            <span className="field-label">Factores determinantes</span>
            <ul>
              {current.explanation.top_factors.map(f => (
                <li key={f.feature}>{cleanFactor(f.text)}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {gap.prioritizations.length > 1 && (
        <details className="history-details">
          <summary>Histórico de priorizaciones ({gap.prioritizations.length})</summary>
          <ul className="timeline">
            {gap.prioritizations.map(p => (
              <li key={p.id}>
                <span>{fmtDate(p.created_at)}</span>
                <strong>
                  Sugerida {PRIORITY[p.predicted_priority]?.label}
                  {p.final_priority ? ` → final ${PRIORITY[p.final_priority]?.label}` : ""}
                </strong>
                {p.override_reason && <small>{p.override_reason}</small>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function RemediationForm({ gap, onCreated, onToast }) {
  const [assignees, setAssignees] = useState([]);
  const [form, setForm] = useState({ title: "", description: "", assigned_to: "", due_date: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    fetchUsers()
      .then(list => setAssignees(list.filter(u => u.is_active)))
      .catch(() =>
        fetchAssignees()
          .then(setAssignees)
          .catch(() => {}),
      );
  }, []);
  const field = (k, v) => setForm(c => ({ ...c, [k]: v }));

  async function save() {
    if (!form.title.trim()) {
      onToast("Indicá un título para la acción.");
      return;
    }
    setSaving(true);
    try {
      await createRemediation(gap.id, {
        title: form.title,
        description: form.description,
        assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
        due_date: form.due_date || null,
      });
      setForm({ title: "", description: "", assigned_to: "", due_date: "" });
      onToast("Acción correctiva creada.");
      await onCreated();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="assessment-form">
      <div className="form-grid two">
        <label>
          Acción correctiva
          <input
            value={form.title}
            onChange={e => field("title", e.target.value)}
            maxLength="200"
            placeholder="Implementar monitoreo de accesos privilegiados en SRV-01"
          />
        </label>
        <label>
          Responsable
          <select value={form.assigned_to} onChange={e => field("assigned_to", e.target.value)}>
            <option value="">Sin asignar</option>
            {assignees.map(u => (
              <option key={u.id} value={u.id}>
                {u.display_name} · {u.role === "auditor" ? "Auditor" : "Operativo"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vencimiento
          <input type="date" value={form.due_date} onChange={e => field("due_date", e.target.value)} />
        </label>
      </div>
      <textarea
        rows="2"
        value={form.description}
        onChange={e => field("description", e.target.value)}
        maxLength="5000"
        placeholder="Qué se espera, criterio de aceptación, evidencia requerida…"
      />
      <div className="workflow-actions">
        <Button onClick={save} disabled={saving}>
          {saving ? "…" : "Crear acción"}
        </Button>
      </div>
    </div>
  );
}

export function GapDetail({ gapId, user, onToast, onChanged, onClose }) {
  const [gap, setGap] = useState(null);
  const [tab, setTab] = useState("evaluation");
  const [openAction, setOpenAction] = useState(null);

  async function load() {
    try {
      setGap(await fetchGap(gapId));
    } catch (error) {
      onToast(error.message);
      onClose();
    }
  }
  useEffect(() => {
    setTab("evaluation");
    load();
  }, [gapId]);

  async function changed() {
    await load();
    await onChanged?.();
  }

  if (!gap)
    return (
      <div className="drawer-backdrop">
        <aside className="drawer gap-drawer">
          <div className="boot">
            <div className="spinner" />
          </div>
        </aside>
      </div>
    );
  const ev = gap.evaluation || {};
  const snap = ev.input_snapshot || {};
  const evidence = ev.evidence_snapshot || {};
  const openActions = (gap.remediations || []).filter(a => a.status !== "completed").length;

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer gap-drawer">
        <header className="drawer-header">
          <div>
            <div className="title-line">
              <h2>{GAP_TYPES[gap.gap_type]}</h2>
              <StatusBadge map={GAP_STATUS} status={gap.status} />
            </div>
            <span>
              {gap.reference || gap.requirement_id} · {gap.document_filename} · {gap.asset_code || "sin activo"}
              {gap.control_description ? ` · ${gap.control_description}` : ""}
            </span>
          </div>
          <div className="drawer-priority">
            <span className="field-label">Prioridad</span>
            <PriorityBadge priority={gap.priority.effective} />
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </header>
        <nav className="drawer-tabs">
          <button className={tab === "evaluation" ? "active" : ""} onClick={() => setTab("evaluation")}>
            Origen y evaluación
          </button>
          <button className={tab === "priority" ? "active" : ""} onClick={() => setTab("priority")}>
            Priorización
          </button>
          <button className={tab === "treatment" ? "active" : ""} onClick={() => setTab("treatment")}>
            Tratamiento <span>{gap.remediations?.length || 0}</span>
          </button>
          <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
            Historial <span>{gap.history?.length || 0}</span>
          </button>
        </nav>
        <div className="drawer-body">
          {tab === "evaluation" && (
            <>
              <section className="detail-section">
                <h3>Origen</h3>
                <div className="trace-grid">
                  <div>
                    <span>Normativa</span>
                    <strong>{gap.document_filename}</strong>
                  </div>
                  <div>
                    <span>Requisito</span>
                    <strong>{gap.reference || gap.requirement_id}</strong>
                  </div>
                  <div>
                    <span>Control</span>
                    <strong>{gap.control_description || "—"}</strong>
                  </div>
                  <div>
                    <span>Activo</span>
                    <strong>{gap.asset_code ? `${gap.asset_code} · ${gap.asset_name}` : "—"}</strong>
                  </div>
                </div>
                {gap.requirement_text && <blockquote>{gap.requirement_text}</blockquote>}
              </section>
              <section className="detail-section">
                <h3>Evaluación</h3>
                <div className="trace-grid">
                  <div>
                    <span>Resultado</span>
                    <ResultBadge result={ev.result} />
                  </div>
                  <div>
                    <span>Regla</span>
                    <strong>
                      {snap.rule
                        ? `v${snap.rule.version} · ${SEVERITY[snap.rule.normative_severity]?.label}`
                        : "sin regla"}
                    </strong>
                  </div>
                  <div>
                    <span>Evaluada</span>
                    <strong>{fmtDate(ev.evaluated_at)}</strong>
                  </div>
                  <div>
                    <span>Estado del control</span>
                    <strong>{CONTROL_STATUS[snap.control_assessment?.status] || "Sin relevar"}</strong>
                  </div>
                </div>
                <ul className="reasons">
                  {(ev.gap_reasons || []).map((r, i) => (
                    <li key={i}>
                      <b>{r.label}</b>
                      <p>{r.detail}</p>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="detail-section">
                <h3>Evidencia considerada</h3>
                {evidence.assessment ? (
                  <div className="trace-grid">
                    <div>
                      <span>Calidad</span>
                      <strong>{QUALITY[evidence.assessment.quality_level]?.label}</strong>
                    </div>
                    <div>
                      <span>Vigente</span>
                      <strong>{evidence.assessment.is_current ? "Sí" : "No"}</strong>
                    </div>
                    <div>
                      <span>Alcance activo / control</span>
                      <strong>
                        {SCOPE_LABELS[evidence.assessment.asset_scope] || "—"} /{" "}
                        {SCOPE_LABELS[evidence.assessment.control_scope] || "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Trazable / atribuible</span>
                      <strong>
                        {evidence.assessment.traceable ? "Sí" : "No"} / {evidence.assessment.attributable ? "Sí" : "No"}
                      </strong>
                    </div>
                    <div>
                      <span>Archivos vinculados</span>
                      <strong>{evidence.assessment_files?.length || 0}</strong>
                    </div>
                  </div>
                ) : (
                  <div className="workflow-empty">
                    Sin evaluación de evidencia. Archivos presentados: {evidence.files?.length || 0}.
                  </div>
                )}
              </section>
            </>
          )}
          {tab === "priority" && <PriorityReview gap={gap} user={user} onChanged={changed} onToast={onToast} />}
          {tab === "treatment" && (
            <div className="workflow-panel">
              {can(user, "remediations:manage") && gap.status !== "resolved" && (
                <section className="workflow-section">
                  <div className="workflow-intro">
                    <strong>Crear acción correctiva</strong>
                    <span>Asigná un responsable y una fecha de vencimiento.</span>
                  </div>
                  <RemediationForm gap={gap} onCreated={changed} onToast={onToast} />
                </section>
              )}
              <section className="workflow-section">
                <div className="section-row">
                  <h3>Acciones</h3>
                  <span>
                    {openActions} abierta{openActions === 1 ? "" : "s"}
                  </span>
                </div>
                {!gap.remediations?.length && (
                  <div className="workflow-empty">Todavía no hay acciones de remediación.</div>
                )}
                <div className="card-list">
                  {(gap.remediations || []).map(a => (
                    <article key={a.id} className="info-card clickable" onClick={() => setOpenAction(a.id)}>
                      <div className="info-card-head">
                        <div>
                          <span>
                            {a.assigned_to_name || "Sin asignar"}
                            {a.due_date ? ` · vence ${fmtDay(a.due_date)}` : ""}
                          </span>
                          <strong>{a.title}</strong>
                        </div>
                        <StatusBadge map={ACTION_STATUS} status={a.status} />
                      </div>
                      {a.description && <p>{a.description}</p>}
                      <div className="context-meta">
                        <span>
                          {a.evidence_count} evidencia{a.evidence_count === 1 ? "" : "s"}
                        </span>
                        {a.verified_at && (
                          <span>
                            Verificada {fmtDate(a.verified_at)} · {a.verified_by_name}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
              {gap.status === "resolved" && (
                <div className="warning-strip success">
                  Brecha resuelta {fmtDate(gap.resolved_at)} (
                  {gap.resolution_reason === "remediated" ? "remediación verificada" : "reevaluada como cumplida"}).
                </div>
              )}
            </div>
          )}
          {tab === "history" && (
            <ul className="timeline">
              {(gap.history || []).map((h, i) => (
                <li key={i}>
                  <span>{fmtDate(h.created_at)}</span>
                  <strong>{actionLabel(h.action)}</strong>
                  <small>
                    {h.user_name || "Sistema"}
                    {h.detail?.predicted_priority
                      ? ` · sugerida ${PRIORITY[h.detail.predicted_priority]?.label || h.detail.predicted_priority}`
                      : ""}
                    {h.detail?.final_priority
                      ? ` → ${PRIORITY[h.detail.final_priority]?.label || h.detail.final_priority}`
                      : ""}
                    {h.detail?.status
                      ? ` · ${(ACTION_STATUS[h.detail.status] || GAP_STATUS[h.detail.status])?.label || h.detail.status}`
                      : ""}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>
        {openAction && (
          <RemediationDetail
            actionId={openAction}
            user={user}
            onToast={onToast}
            onChanged={changed}
            onClose={() => setOpenAction(null)}
          />
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Detalle de acción de remediación (operativo y auditor)
// ---------------------------------------------------------------------------
export function RemediationDetail({ actionId, user, onToast, onChanged, onClose }) {
  const [action, setAction] = useState(null);
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState("in_progress");
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState("");
  const [verifyNote, setVerifyNote] = useState("");
  const [resolveGap, setResolveGap] = useState(true);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  async function load() {
    try {
      const a = await fetchRemediation(actionId);
      setAction(a);
      setStatus(a.status === "pending" || a.status === "reopened" ? "in_progress" : "in_review");
    } catch (error) {
      onToast(error.message);
      onClose();
    }
  }
  useEffect(() => {
    load();
  }, [actionId]);
  async function changed() {
    await load();
    await onChanged?.();
  }

  async function progress() {
    setSaving(true);
    try {
      await updateRemediationProgress(actionId, { status, comment });
      setComment("");
      onToast("Avance registrado.");
      await changed();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function upload() {
    if (!file) return;
    setSaving(true);
    try {
      await uploadRemediationEvidence(actionId, file, description);
      setFile(null);
      setDescription("");
      if (inputRef.current) inputRef.current.value = "";
      onToast("Evidencia de remediación cargada.");
      await changed();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function verify(decision) {
    setSaving(true);
    try {
      const result = await verifyRemediation(actionId, { decision, note: verifyNote, resolve_gap: resolveGap });
      onToast(
        result.gap_resolved
          ? "Remediación aceptada y brecha cerrada."
          : `Remediación ${{ accept: "aceptada", observe: "observada", reopen: "reabierta" }[decision] || "verificada"}.`,
      );
      setVerifyNote("");
      await changed();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  if (!action) return null;
  const mine = action.assigned_to === user.id;
  const canWork =
    can(user, "remediations:work") && (user.role !== "operative" || mine) && action.status !== "completed";
  const canVerify = can(user, "remediations:manage") && action.status !== "completed";

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal remediation-modal">
        <div className="modal-head">
          <div>
            <span className="field-label">Acción de remediación</span>
            <div className="title-line">
              <h2>{action.title}</h2>
              <StatusBadge map={ACTION_STATUS} status={action.status} />
            </div>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </div>
        <div className="trace-grid compact">
          <div>
            <span>Brecha</span>
            <strong>
              {GAP_TYPES[action.gap.gap_type]} · {action.gap.reference || action.gap.requirement_id}
            </strong>
          </div>
          <div>
            <span>Activo</span>
            <strong>{action.gap.asset_code || "—"}</strong>
          </div>
          <div>
            <span>Responsable</span>
            <strong>{action.assigned_to_name || "Sin asignar"}</strong>
          </div>
          <div>
            <span>Vencimiento</span>
            <strong className={action.is_overdue ? "overdue" : ""}>
              {fmtDay(action.due_date)}
              {action.is_overdue ? " · vencida" : ""}
            </strong>
          </div>
        </div>
        {action.description && <p className="modal-copy">{action.description}</p>}

        {canWork && (
          <section className="workflow-section">
            <div className="workflow-intro">
              <strong>Registrar avance</strong>
              <span>Al finalizar, enviá la acción a revisión.</span>
            </div>
            <div className="evidence-review-form">
              <select value={status} onChange={e => setStatus(e.target.value)}>
                <option value="in_progress">En curso</option>
                <option value="in_review">Enviar a revisión</option>
                {user.role !== "operative" && (
                  <>
                    <option value="pending">Pendiente</option>
                    <option value="reopened">Reabrir</option>
                  </>
                )}
              </select>
              <input
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder="Comentario del avance"
                maxLength="5000"
              />
              <Button variant="secondary" onClick={progress} disabled={saving}>
                Guardar
              </Button>
            </div>
            <div className="evidence-upload inline">
              <FilePicker
                inputRef={inputRef}
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx"
                file={file}
                onChange={e => setFile(e.target.files?.[0] || null)}
              />
              <input
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Descripción de la evidencia"
                maxLength="2000"
              />
              <Button variant="secondary" onClick={upload} disabled={!file || saving}>
                Subir evidencia
              </Button>
            </div>
          </section>
        )}

        {canVerify && (
          <section className="workflow-section verify-box">
            <div className="workflow-intro">
              <strong>Verificación del auditor</strong>
              <span>Al aceptar la última acción pendiente podés dar por resuelta la brecha.</span>
            </div>
            <input
              value={verifyNote}
              onChange={e => setVerifyNote(e.target.value)}
              placeholder="Nota de verificación"
              maxLength="3000"
            />
            <label className="check-inline">
              <input type="checkbox" checked={resolveGap} onChange={e => setResolveGap(e.target.checked)} />
              Resolver la brecha al aceptar
            </label>
            <div className="workflow-actions">
              <Button variant="secondary" onClick={() => verify("reopen")} disabled={saving}>
                Reabrir
              </Button>
              <Button variant="secondary" onClick={() => verify("observe")} disabled={saving}>
                Observar
              </Button>
              <Button onClick={() => verify("accept")} disabled={saving}>
                Aceptar remediación
              </Button>
            </div>
          </section>
        )}

        <section className="workflow-section">
          <h3>Evidencia de remediación</h3>
          {!action.evidence?.length && <div className="workflow-empty">Sin archivos todavía.</div>}
          <div className="evidence-list">
            {(action.evidence || []).map(e => (
              <article key={e.id}>
                <div className="evidence-head">
                  <div>
                    <strong>{e.original_filename}</strong>
                    <span>
                      {fmtBytes(e.size_bytes)} · {e.uploaded_by_name} · {fmtDate(e.created_at)}
                    </span>
                  </div>
                </div>
                {e.description && <p>{e.description}</p>}
                <div className="evidence-actions">
                  <button
                    className="text-button"
                    onClick={() => downloadRemediationEvidence(e.id, e.original_filename)}
                  >
                    Descargar
                  </button>
                  <small className="muted-value">sha256 {e.sha256.slice(0, 16)}…</small>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className="workflow-section">
          <h3>Avances</h3>
          <ul className="timeline">
            {(action.updates || []).map(u => (
              <li key={u.id}>
                <span>{fmtDate(u.created_at)}</span>
                <strong>{ACTION_STATUS[u.status]?.label || u.status}</strong>
                {u.comment && <p>{u.comment}</p>}
                <small>{u.author_name || "—"}</small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Remediaciones (vista del operativo y del auditor)
// ---------------------------------------------------------------------------
export function RemediationsView({ user, onToast }) {
  const [actions, setActions] = useState(null);
  const [status, setStatus] = useState("todos");
  const [mine, setMine] = useState(user.role === "operative");
  const [openId, setOpenId] = useState(null);

  async function load() {
    try {
      setActions(await fetchRemediations({ status, mine: mine ? "true" : undefined }));
    } catch (error) {
      onToast(error.message);
    }
  }
  useEffect(() => {
    load();
  }, [status, mine]);

  const overdue = (actions || []).filter(a => a.is_overdue).length;
  return (
    <main className="main">
      <header className="page-header">
        <div>
          <h1>Remediaciones</h1>
        </div>
      </header>
      <div className="inventory-summary">
        <div>
          <span className="inv-value">{actions?.length ?? "…"}</span>
          <span className="inv-label">Acciones</span>
        </div>
        <div>
          <span className="inv-value high">{(actions || []).filter(a => a.status === "in_review").length}</span>
          <span className="inv-label">En revisión</span>
        </div>
        <div>
          <span className={`inv-value ${overdue ? "critical" : ""}`}>{overdue}</span>
          <span className="inv-label">Vencidas</span>
        </div>
        <div>
          <span className="inv-value">{(actions || []).filter(a => a.status === "completed").length}</span>
          <span className="inv-label">Verificadas</span>
        </div>
      </div>
      <div className="toolbar">
        <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="todos">Todo estado</option>
          {Object.entries(ACTION_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        {user.role !== "operative" && (
          <label className="check-inline">
            <input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} />
            Solo asignadas a mí
          </label>
        )}
        <span className="result-count">{actions?.length ?? "…"}</span>
      </div>
      <div className="table-card stack-table">
        <table>
          <colgroup>
            <col style={{ width: "28%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "12%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Acción</th>
              <th>Brecha</th>
              <th>Prioridad</th>
              <th>Responsable</th>
              <th>Vence</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {(actions || []).map(a => (
              <tr key={a.id} className="clickable" onClick={() => setOpenId(a.id)}>
                <td>
                  <strong>{a.title}</strong>
                  <span>
                    {a.evidence_count} evidencia{a.evidence_count === 1 ? "" : "s"}
                  </span>
                </td>
                <td>
                  <strong>{GAP_TYPES[a.gap.gap_type]}</strong>
                  <span>
                    {a.gap.reference || a.gap.requirement_id} · {a.gap.asset_code || "—"}
                  </span>
                </td>
                <td>
                  <PriorityBadge priority={a.gap.priority} />
                </td>
                <td>{a.assigned_to_name || <span className="assignee-none">Sin asignar</span>}</td>
                <td className={a.is_overdue ? "overdue" : ""}>{fmtDay(a.due_date)}</td>
                <td>
                  <StatusBadge map={ACTION_STATUS} status={a.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {actions && !actions.length && <div className="no-results">No hay acciones de remediación para mostrar.</div>}
      </div>
      {openId && (
        <RemediationDetail
          actionId={openId}
          user={user}
          onToast={onToast}
          onChanged={load}
          onClose={() => setOpenId(null)}
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------
// 7. Dashboard (RF017 / RF039)
// ---------------------------------------------------------------------------
export function DashboardView({ user, onToast, onOpenGap }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetchDashboard()
      .then(setData)
      .catch(error => onToast(error.message));
  }, []);
  if (!data)
    return (
      <main className="main">
        <div className="boot">
          <div className="spinner" />
        </div>
      </main>
    );
  const r = data.requirements,
    g = data.gaps,
    m = data.remediations;
  return (
    <main className="main dashboard">
      <header className="page-header">
        <div>
          <h1>Tablero de cumplimiento</h1>
        </div>
      </header>
      <div className="kpi-grid">
        <section className="kpi-card">
          <h3>Requisitos</h3>
          <div className="kpi-row">
            <div>
              <strong>{r.total}</strong>
              <span>Total</span>
            </div>
            <div>
              <strong>{r.pending}</strong>
              <span>Pendientes</span>
            </div>
            <div>
              <strong>{r.in_review}</strong>
              <span>En revisión</span>
            </div>
            <div>
              <strong>{r.managed}</strong>
              <span>Gestionados</span>
            </div>
            <div>
              <strong>{r.requires_action}</strong>
              <span>Requieren acción</span>
            </div>
          </div>
        </section>
        <section className="kpi-card">
          <h3>Brechas abiertas</h3>
          <div className="kpi-row">
            <div>
              <strong>{g.open_gaps}</strong>
              <span>Abiertas</span>
            </div>
            <div>
              <strong className="critical">{g.critical_gaps}</strong>
              <span>Críticas</span>
            </div>
            <div>
              <strong className="high">{g.high_gaps}</strong>
              <span>Altas</span>
            </div>
            <div>
              <strong>{g.medium_gaps}</strong>
              <span>Medias</span>
            </div>
            <div>
              <strong>{g.low_gaps}</strong>
              <span>Bajas</span>
            </div>
            <div>
              <strong>{g.in_treatment}</strong>
              <span>En tratamiento</span>
            </div>
            <div>
              <strong>{g.pending_human_review}</strong>
              <span>Sin confirmar</span>
            </div>
            <div>
              <strong>{g.resolved}</strong>
              <span>Resueltas</span>
            </div>
          </div>
        </section>
        <section className="kpi-card">
          <h3>Remediación</h3>
          <div className="kpi-row">
            <div>
              <strong>{m.open_actions}</strong>
              <span>Abiertas</span>
            </div>
            <div>
              <strong>{m.in_review_actions}</strong>
              <span>En revisión</span>
            </div>
            <div>
              <strong className={m.overdue_actions ? "critical" : ""}>{m.overdue_actions}</strong>
              <span>Vencidas</span>
            </div>
            <div>
              <strong>{m.completed_actions}</strong>
              <span>Verificadas</span>
            </div>
          </div>
        </section>
        <section className="kpi-card">
          <h3>Brechas por tipo</h3>
          <div className="type-bars">
            {Object.entries(GAP_TYPES).map(([t, l]) => {
              const n = data.gaps_by_type[t] || 0;
              const max = Math.max(1, ...Object.values(data.gaps_by_type));
              return (
                <div key={t} className="type-bar">
                  <span>{l}</span>
                  <i style={{ width: `${(n / max) * 100}%` }} />
                  <b>{n}</b>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <section className="table-card stack-table">
        <div className="section-row padded">
          <h3>Brechas con mayor prioridad</h3>
          {data.last_evaluation && (
            <span>
              Última evaluación: {data.last_evaluation.document_filename} · {fmtDate(data.last_evaluation.completed_at)}
            </span>
          )}
        </div>
        <table>
          <thead>
            <tr>
              <th>Prioridad</th>
              <th>Brecha</th>
              <th>Requisito</th>
              <th>Activo</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {data.top_gaps.map(t => (
              <tr key={t.id} className="clickable" onClick={() => onOpenGap(t.id)}>
                <td>
                  <PriorityBadge priority={t.priority} />
                </td>
                <td>
                  <strong>{GAP_TYPES[t.gap_type]}</strong>
                  <span>{t.document_filename}</span>
                </td>
                <td>{t.requirement_id}</td>
                <td>{t.asset_code ? `${t.asset_code} · ${t.asset_name}` : "—"}</td>
                <td>
                  <StatusBadge map={GAP_STATUS} status={t.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.top_gaps.length && <div className="no-results">Sin brechas abiertas.</div>}
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// 8. Auditoría consultable (RF030)
// ---------------------------------------------------------------------------
export function AuditLogView({ onToast }) {
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ action: "todos", entity_type: "todos", q: "", offset: 0 });
  async function load(current = filters) {
    try {
      setData(await fetchAuditLog({ ...current, limit: 100 }));
    } catch (error) {
      onToast(error.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  const set = (k, v) => {
    const next = { ...filters, [k]: v, offset: 0 };
    setFilters(next);
    load(next);
  };
  const page = delta => {
    const next = { ...filters, offset: Math.max(0, filters.offset + delta) };
    setFilters(next);
    load(next);
  };

  return (
    <main className="main">
      <header className="page-header">
        <div>
          <h1>Auditoría</h1>
        </div>
      </header>
      <div className="toolbar filter-bar">
        <input
          className="workflow-search"
          value={filters.q}
          onChange={e => setFilters({ ...filters, q: e.target.value })}
          onKeyDown={e => e.key === "Enter" && load({ ...filters, offset: 0 })}
          placeholder="Buscar en la auditoría…"
        />
        <select value={filters.action} onChange={e => set("action", e.target.value)}>
          <option value="todos">Toda acción</option>
          {(data?.available_actions || []).map(a => (
            <option key={a} value={a}>
              {actionLabel(a)}
            </option>
          ))}
        </select>
        <select value={filters.entity_type} onChange={e => set("entity_type", e.target.value)}>
          <option value="todos">Todo recurso</option>
          {(data?.available_entity_types || []).map(a => (
            <option key={a} value={a}>
              {entityLabel(a)}
            </option>
          ))}
        </select>
        <span className="result-count">
          {data ? `${filters.offset + 1}–${Math.min(filters.offset + 100, data.total)} de ${data.total}` : "…"}
        </span>
        <button className="text-button" disabled={!data || filters.offset === 0} onClick={() => page(-100)}>
          ← Anteriores
        </button>
        <button
          className="text-button"
          disabled={!data || filters.offset + 100 >= data.total}
          onClick={() => page(100)}
        >
          Siguientes →
        </button>
      </div>
      <div className="table-card audit-table stack-table">
        <table>
          <colgroup>
            <col style={{ width: "18%" }} />
            <col style={{ width: "30%" }} />
            <col style={{ width: "30%" }} />
            <col style={{ width: "22%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Usuario</th>
              <th>Acción</th>
              <th>Recurso</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map(i => (
              <tr key={i.id}>
                <td>{fmtDate(i.created_at)}</td>
                <td>
                  {i.user_name ? (
                    <>
                      <strong>{i.user_name}</strong>
                      <span>{i.username}</span>
                    </>
                  ) : (
                    <span className="muted-value">Sistema</span>
                  )}
                </td>
                <td>
                  <strong>{actionLabel(i.action)}</strong>
                </td>
                <td>{entityLabel(i.entity_type)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.items.length && <div className="no-results">Sin eventos para estos filtros.</div>}
      </div>
    </main>
  );
}
