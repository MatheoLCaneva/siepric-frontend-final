import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  downloadAssetTemplate,
  downloadEvidence,
  fetchAssets,
  fetchAssignees,
  importAssets,
  reviewEvidence,
  updateMyRequirementResponse,
  updateRequirement,
  updateRequirementAssets,
  fetchAssetRequirements,
  updateRequirementAssignments,
  uploadEvidence,
} from "./api";
import { CloseIcon } from "./icons";
import FilePicker from "./FilePicker";

const RISK_LABELS = {
  low: "Bajo",
  medium: "Medio",
  high: "Alto",
  critical: "Crítico",
};

const MGMT_LABELS = {
  pendiente: "Pendiente",
  en_revision: "En revisión",
  gestionado: "Gestionado",
  requiere_accion: "Requiere acción",
  no_aplica: "No aplica",
};

const EVIDENCE_STATUS = {
  submitted: "Presentada",
  accepted: "Aceptada",
  observed: "Observada",
  rejected: "Rechazada",
};

function can(user, permission) {
  return Boolean(user?.permissions?.includes(permission));
}

function textValue(value) {
  if (typeof value === "string") return value;
  return value?.text ? String(value.text) : "";
}

function lineValues(items) {
  return (Array.isArray(items) ? items : []).map(textValue).filter(Boolean).join("\n");
}

function splitLines(value) {
  return value
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);
}

function fmtDay(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`));
}

function fmtDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function fmtBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Button({ children, variant = "primary", className = "", ...props }) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}

function AssetDetail({ asset, onClose, onToast }) {
  const [requisitos, setRequisitos] = useState(null);

  useEffect(() => {
    let vigente = true;
    fetchAssetRequirements(asset.id)
      .then(data => {
        if (vigente) setRequisitos(data);
      })
      .catch(error => {
        if (vigente) {
          setRequisitos([]);
          onToast?.(error.message);
        }
      });
    return () => {
      vigente = false;
    };
  }, [asset.id]);

  const dimensiones = [
    ["Exposición", asset.exposure_level],
    ["Criticidad de negocio", asset.business_criticality],
    ["Sensibilidad de datos", asset.data_sensitivity],
  ];

  const abiertos = (requisitos || []).filter(r => r.status !== "gestionado" && r.status !== "no_aplica").length;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer asset-drawer" onClick={e => e.stopPropagation()}>
        <header className="drawer-header">
          <div>
            <h2>{asset.asset_code}</h2>
            <span>{asset.name}</span>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </header>

        <div className="drawer-body">
          <dl className="asset-facts">
            <div>
              <dt>Tipo</dt>
              <dd>{asset.asset_type}</dd>
            </div>
            <div>
              <dt>Área responsable</dt>
              <dd>{asset.owner_area}</dd>
            </div>
            <div>
              <dt>Ambiente</dt>
              <dd>{asset.environment}</dd>
            </div>
            <div>
              <dt>Cobertura declarada</dt>
              <dd className="muted-value">{Number(asset.control_coverage).toFixed(0)} %</dd>
            </div>
          </dl>

          {asset.description && <p className="asset-description">{asset.description}</p>}

          <section className="asset-section">
            <div className="asset-section-head">
              <h4>Contexto</h4>
              <RiskBadge level={asset.context_level} score={asset.context_score} />
            </div>
            <div className="dimension-list">
              {dimensiones.map(([label, valor]) => (
                <div className="dimension" key={label}>
                  <span className="dim-label">{label}</span>
                  <span className="dim-bar">
                    <i style={{ width: `${(valor / 5) * 100}%` }} />
                  </span>
                  <span className="dim-value">{valor}/5</span>
                </div>
              ))}
              <div className="dimension">
                <span className="dim-label">Impacto en el proceso</span>
                <span className="dim-bar">
                  <i style={{ width: `${asset.business_impact ?? 0}%` }} />
                </span>
                <span className="dim-value">
                  {(Number(asset.business_impact ?? 0) / 20).toLocaleString("es-AR", { maximumFractionDigits: 1 })}/5
                </span>
              </div>
            </div>
            <p className="dim-note">
              Confidencialidad {asset.confidentiality}/5 · Integridad {asset.integrity}/5 · Disponibilidad{" "}
              {asset.availability}/5
            </p>
          </section>

          {asset.implemented_controls && (
            <section className="asset-section">
              <h4>Controles declarados</h4>
              <p className="asset-controls">{asset.implemented_controls}</p>
            </section>
          )}

          <section className="asset-section">
            <div className="asset-section-head">
              <h4>Requisitos que lo alcanzan</h4>
              {requisitos !== null && (
                <span className="result-count">
                  {abiertos} abiertos de {requisitos.length}
                </span>
              )}
            </div>
            {requisitos === null && <p className="muted-value">Cargando…</p>}
            {requisitos?.length === 0 && (
              <p className="muted-value">
                Todavía no se asoció este activo a ningún requisito. La vinculación se hace desde el detalle del
                requisito.
              </p>
            )}
            {requisitos?.length > 0 && (
              <ul className="asset-requirements">
                {requisitos.map(r => (
                  <li key={`${r.document_id}-${r.requirement_id}`}>
                    <div className="req-line">
                      <strong>{r.requirement_id}</strong>
                      <span className={`mgmt-chip ${r.status}`}>{MGMT_LABELS[r.status] || r.status}</span>
                    </div>
                    <p>{r.texto}</p>
                    <span className="req-meta">
                      {r.document_filename} · ejercicio {r.period_year}
                      {r.evidence_count > 0 && ` · ${r.evidence_count} evidencia${r.evidence_count === 1 ? "" : "s"}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

function RiskBadge({ level, score }) {
  return (
    <span className={`risk-badge ${level || "low"}`}>
      {RISK_LABELS[level] || level || "—"} · {Number(score || 0).toFixed(0)}
    </span>
  );
}

function EvidenceStatus({ status }) {
  return <span className={`evidence-status ${status}`}>{EVIDENCE_STATUS[status] || status}</span>;
}

export function RequirementEditPanel({ req, documentId, onChanged, onToast }) {
  const [form, setForm] = useState({
    reference: "",
    section: "",
    text: "",
    expectedControls: "",
    requiredEvidence: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      reference: req.identidad_normativa?.referencia || req.fuente?.referencia || "",
      section: req.fuente?.seccion || "",
      text: req.texto_original || "",
      expectedControls: lineValues(req.controles_esperados),
      requiredEvidence: lineValues(req.evidencias_requeridas),
    });
  }, [req.id_requisito, req.revision?.updated_at]);

  function field(name, value) {
    setForm(current => ({ ...current, [name]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await updateRequirement(documentId, req.id_requisito, {
        reference: form.reference,
        section: form.section,
        text: form.text,
        expected_controls: splitLines(form.expectedControls),
        required_evidence: splitLines(form.requiredEvidence),
      });
      onToast("Requisito actualizado.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="workflow-form" onSubmit={save}>
      <div className="workflow-intro">
        <strong>Corrección del auditor</strong>
      </div>
      {req.revision?.is_modified && <div className="modified-note">Este requisito tiene ajustes manuales.</div>}
      <div className="form-grid two">
        <label>
          Referencia
          <input value={form.reference} onChange={event => field("reference", event.target.value)} maxLength="200" />
        </label>
        <label>
          Sección
          <input value={form.section} onChange={event => field("section", event.target.value)} maxLength="500" />
        </label>
      </div>
      <label>
        Texto del requisito
        <textarea
          rows="7"
          value={form.text}
          onChange={event => field("text", event.target.value)}
          required
          maxLength="20000"
        />
      </label>
      <div className="form-grid two">
        <label>
          Controles esperados <small>Uno por línea</small>
          <textarea
            rows="5"
            value={form.expectedControls}
            onChange={event => field("expectedControls", event.target.value)}
          />
        </label>
        <label>
          Evidencias requeridas <small>Una por línea</small>
          <textarea
            rows="5"
            value={form.requiredEvidence}
            onChange={event => field("requiredEvidence", event.target.value)}
          />
        </label>
      </div>
      <div className="workflow-actions">
        <Button type="submit" disabled={saving}>
          {saving ? "Guardando…" : "Guardar corrección"}
        </Button>
      </div>
    </form>
  );
}

function AssignmentList({ assignments }) {
  if (!assignments.length) {
    return <div className="workflow-empty">Todavía no hay responsables asignados.</div>;
  }
  return (
    <div className="assignment-list">
      {assignments.map(item => (
        <article key={item.user_id}>
          <div className="assignment-head">
            <div>
              <strong>{item.display_name}</strong>
              <span>{item.username}</span>
            </div>
            <span>{item.due_date ? `Vence ${fmtDay(item.due_date)}` : "Sin fecha de vencimiento"}</span>
          </div>
          {item.instructions && (
            <p>
              <b>Consigna:</b> {item.instructions}
            </p>
          )}
          <div className="response-box">
            <span>Respuesta del responsable</span>
            <p>{item.response || "Todavía no respondió la observación."}</p>
            {item.response_updated_at && <small>Actualizada {fmtDate(item.response_updated_at)}</small>}
          </div>
        </article>
      ))}
    </div>
  );
}

export function RequirementAssignmentsPanel({ req, documentId, user, onChanged, onToast }) {
  const assignments = req.asignaciones || [];
  const [assignees, setAssignees] = useState([]);
  const [selected, setSelected] = useState([]);
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [response, setResponse] = useState("");
  const [saving, setSaving] = useState(false);
  const canAssign = can(user, "requirements:assign");
  const ownAssignment = assignments.find(item => item.user_id === user.id);

  useEffect(() => {
    setSelected(assignments.map(item => item.user_id));
    setInstructions(assignments[0]?.instructions || "");
    setDueDate(assignments[0]?.due_date || "");
    setResponse(ownAssignment?.response || "");
  }, [req.id_requisito, req.revision?.updated_at, JSON.stringify(assignments)]);

  useEffect(() => {
    if (!canAssign) return;
    fetchAssignees()
      .then(setAssignees)
      .catch(error => onToast(error.message));
  }, [canAssign]);

  function toggle(userId) {
    setSelected(current => (current.includes(userId) ? current.filter(id => id !== userId) : [...current, userId]));
  }

  async function saveAssignments() {
    setSaving(true);
    try {
      await updateRequirementAssignments(documentId, req.id_requisito, {
        user_ids: selected,
        instructions,
        due_date: dueDate || null,
      });
      onToast("Responsables actualizados.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveResponse() {
    setSaving(true);
    try {
      await updateMyRequirementResponse(documentId, req.id_requisito, response);
      onToast("Respuesta guardada.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="workflow-panel">
      {canAssign && (
        <section className="workflow-section">
          <div className="workflow-intro">
            <strong>Asignar responsables operativos</strong>
          </div>
          <div className="assignee-picker">
            {assignees.map(item => (
              <label key={item.id} className={selected.includes(item.id) ? "selected" : ""}>
                <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
                <span>
                  <strong>{item.display_name}</strong>
                  <small>{item.username}</small>
                </span>
              </label>
            ))}
            {!assignees.length && (
              <div className="workflow-empty">No hay usuarios operativos activos. Invitalos desde Usuarios.</div>
            )}
          </div>
          <div className="form-grid two">
            <label>
              Consigna u observación
              <textarea
                rows="3"
                value={instructions}
                onChange={event => setInstructions(event.target.value)}
                maxLength="3000"
              />
            </label>
            <label>
              Fecha objetivo
              <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} />
            </label>
          </div>
          <div className="workflow-actions">
            <Button onClick={saveAssignments} disabled={saving}>
              {saving ? "Guardando…" : "Guardar asignación"}
            </Button>
          </div>
        </section>
      )}

      {user.role === "operative" && ownAssignment && (
        <section className="workflow-section operative-response">
          <div className="workflow-intro">
            <strong>Consigna del auditor</strong>
            <span>{ownAssignment.instructions || "No hay una consigna adicional."}</span>
          </div>
          <label>
            Tu respuesta
            <textarea
              rows="6"
              value={response}
              onChange={event => setResponse(event.target.value)}
              maxLength="5000"
              placeholder="Describí el avance, la corrección realizada o la aclaración necesaria…"
            />
          </label>
          <div className="workflow-actions">
            <Button onClick={saveResponse} disabled={saving}>
              {saving ? "Guardando…" : "Guardar respuesta"}
            </Button>
          </div>
        </section>
      )}

      {(canAssign || user.role !== "operative") && (
        <section className="workflow-section">
          <h3>Seguimiento de responsables</h3>
          <AssignmentList assignments={assignments} />
        </section>
      )}
    </div>
  );
}

function EvidenceReviewForm({ item, onReviewed, onToast }) {
  const [status, setStatus] = useState(item.status === "submitted" ? "accepted" : item.status);
  const [note, setNote] = useState(item.review_note || "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await reviewEvidence(item.id, { status, review_note: note });
      onToast("Revisión de evidencia guardada.");
      await onReviewed();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="evidence-review-form">
      <select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="accepted">Aceptar</option>
        <option value="observed">Observar</option>
        <option value="rejected">Rechazar</option>
      </select>
      <input
        value={note}
        onChange={event => setNote(event.target.value)}
        placeholder="Observación de revisión"
        maxLength="3000"
      />
      <Button variant="secondary" onClick={save} disabled={saving}>
        {saving ? "…" : "Guardar"}
      </Button>
    </div>
  );
}

export function RequirementEvidencePanel({ req, documentId, user, onChanged, onToast }) {
  const evidence = req.evidencias || [];
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  async function upload() {
    if (!file) return;
    setSaving(true);
    try {
      await uploadEvidence(documentId, req.id_requisito, file, description);
      setFile(null);
      setDescription("");
      if (inputRef.current) inputRef.current.value = "";
      onToast("Evidencia cargada.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="workflow-panel">
      {can(user, "evidence:upload") && (
        <section className="workflow-section evidence-upload">
          <div className="workflow-intro">
            <strong>Adjuntar evidencia</strong>
            <span>PDF, PNG, JPG, WebP, TXT, CSV, DOCX o XLSX. Máximo 25 MB.</span>
          </div>
          <FilePicker
            inputRef={inputRef}
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx"
            file={file}
            onChange={event => setFile(event.target.files?.[0] || null)}
          />
          <textarea
            rows="2"
            value={description}
            onChange={event => setDescription(event.target.value)}
            placeholder="Descripción breve de la evidencia"
            maxLength="2000"
          />
          <div className="workflow-actions">
            <Button onClick={upload} disabled={!file || saving}>
              {saving ? "Cargando…" : "Cargar evidencia"}
            </Button>
          </div>
        </section>
      )}

      <section className="workflow-section">
        <h3>Evidencias presentadas</h3>
        {!evidence.length && <div className="workflow-empty">Todavía no se adjuntaron evidencias.</div>}
        <div className="evidence-list">
          {evidence.map(item => (
            <article key={item.id}>
              <div className="evidence-head">
                <div>
                  <strong>{item.original_filename}</strong>
                  <span>
                    {fmtBytes(item.size_bytes)} · {item.uploaded_by_name || "Usuario"} · {fmtDate(item.created_at)}
                  </span>
                </div>
                <EvidenceStatus status={item.status} />
              </div>
              {item.description && <p>{item.description}</p>}
              {item.review_note && (
                <div className="review-note">
                  <b>Observación:</b> {item.review_note}
                </div>
              )}
              <div className="evidence-actions">
                <button className="text-button" onClick={() => downloadEvidence(item.id, item.original_filename)}>
                  Descargar y verificar
                </button>
              </div>
              {can(user, "evidence:review") && (
                <EvidenceReviewForm item={item} onReviewed={onChanged} onToast={onToast} />
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function LinkedAssets({ assets }) {
  if (!assets.length) return <div className="workflow-empty">No hay activos asociados.</div>;
  return (
    <div className="linked-assets">
      {assets.map(asset => (
        <article key={asset.id}>
          <div>
            <strong>
              {asset.asset_code} · {asset.name}
            </strong>
            <span>
              {asset.asset_type} · {asset.owner_area}
            </span>
          </div>
          <RiskBadge level={asset.context_level} score={asset.context_score} />
        </article>
      ))}
    </div>
  );
}

export function RequirementAssetsPanel({ req, documentId, user, onChanged, onToast }) {
  const linked = req.activos || [];
  const [assets, setAssets] = useState([]);
  const [selected, setSelected] = useState(linked.map(item => item.id));
  const [reason, setReason] = useState(linked[0]?.link_reason || "");
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const editable = can(user, "assets:associate");

  useEffect(() => {
    setSelected(linked.map(item => item.id));
    setReason(linked[0]?.link_reason || "");
  }, [req.id_requisito, JSON.stringify(linked.map(item => item.id))]);

  useEffect(() => {
    if (!editable) return;
    fetchAssets()
      .then(setAssets)
      .catch(error => onToast(error.message));
  }, [editable]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return assets;
    return assets.filter(asset =>
      [asset.asset_code, asset.name, asset.asset_type, asset.owner_area].join(" ").toLowerCase().includes(normalized),
    );
  }, [assets, query]);

  function toggle(assetId) {
    setSelected(current => (current.includes(assetId) ? current.filter(id => id !== assetId) : [...current, assetId]));
  }

  async function save() {
    setSaving(true);
    try {
      await updateRequirementAssets(documentId, req.id_requisito, {
        asset_ids: selected,
        reason,
      });
      onToast("Activos asociados al requisito.");
      await onChanged();
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="workflow-panel">
      <section className="workflow-section">
        <h3>Activos alcanzados por el requisito</h3>
        <LinkedAssets assets={linked} />
      </section>
      {editable && (
        <section className="workflow-section">
          <div className="workflow-intro">
            <strong>Editar asociación</strong>
            <span>Seleccioná los activos sobre los que aplica este requisito.</span>
          </div>
          <input
            className="workflow-search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar por código, nombre, tipo o área…"
          />
          <div className="asset-picker">
            {filtered.map(asset => (
              <label key={asset.id} className={selected.includes(asset.id) ? "selected" : ""}>
                <input type="checkbox" checked={selected.includes(asset.id)} onChange={() => toggle(asset.id)} />
                <span>
                  <strong>
                    {asset.asset_code} · {asset.name}
                  </strong>
                  <small>
                    {asset.asset_type} · {asset.owner_area}
                  </small>
                </span>
                <RiskBadge level={asset.context_level} score={asset.context_score} />
              </label>
            ))}
            {!assets.length && (
              <div className="workflow-empty">Primero importá el inventario desde la sección Activos.</div>
            )}
          </div>
          <label>
            Motivo de asociación
            <textarea rows="2" value={reason} onChange={event => setReason(event.target.value)} maxLength="2000" />
          </label>
          <div className="workflow-actions">
            <Button onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar asociación"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

export function AssetsView({ user, onToast }) {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState("");
  const [environment, setEnvironment] = useState("todos");
  const [assetType, setAssetType] = useState("todos");
  const [ownerArea, setOwnerArea] = useState("todos");
  const [level, setLevel] = useState("todos");
  const [openAsset, setOpenAsset] = useState(null);
  const inputRef = useRef(null);

  async function load() {
    try {
      setAssets(await fetchAssets());
    } catch (error) {
      onToast(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function selectedFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      const result = await importAssets(file);
      await load();
      onToast(`Inventario actualizado: ${result.created} nuevos y ${result.updated} modificados.`);
    } catch (error) {
      onToast(error.message);
    } finally {
      setImporting(false);
    }
  }

  // Opciones de filtro derivadas del propio inventario.
  const facetas = useMemo(() => {
    const unicos = key => [...new Set(assets.map(a => a[key]).filter(Boolean))].sort();
    return { ambientes: unicos("environment"), tipos: unicos("asset_type"), areas: unicos("owner_area") };
  }, [assets]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return assets.filter(asset => {
      if (environment !== "todos" && asset.environment !== environment) return false;
      if (assetType !== "todos" && asset.asset_type !== assetType) return false;
      if (ownerArea !== "todos" && asset.owner_area !== ownerArea) return false;
      if (level !== "todos" && asset.context_level !== level) return false;
      if (!normalized) return true;
      return [asset.asset_code, asset.name, asset.asset_type, asset.owner_area, asset.environment]
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [assets, query, environment, assetType, ownerArea, level]);

  // Resumen del subconjunto visible, no del inventario completo: así el
  // encabezado acompaña al filtro en lugar de contradecirlo.
  const resumen = useMemo(() => {
    const conteo = { critical: 0, high: 0, medium: 0, low: 0 };
    let expuestos = 0;
    filtered.forEach(a => {
      conteo[a.context_level] = (conteo[a.context_level] || 0) + 1;
      if (a.exposure_level >= 4) expuestos += 1;
    });
    return { conteo, expuestos, total: filtered.length };
  }, [filtered]);

  return (
    <main className="main assets-page">
      <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={selectedFile} />
      <header className="page-header">
        <div>
          <h1>Activos de la entidad</h1>
        </div>
        <div className="header-actions">
          <Button variant="secondary" onClick={downloadAssetTemplate}>
            Descargar plantilla CSV
          </Button>
          {can(user, "assets:manage") && (
            <Button onClick={() => inputRef.current?.click()} disabled={importing}>
              {importing ? "Importando…" : "Importar CSV"}
            </Button>
          )}
        </div>
      </header>

      <details className="csv-help">
        <summary>Campos esperados en el CSV</summary>
        <p>
          <code>
            codigo_activo, nombre, tipo_activo, area_responsable, ambiente, nivel_exposicion, criticidad_negocio,
            sensibilidad_datos, confidencialidad, integridad, disponibilidad, cobertura_controles,
            controles_implementados, descripcion
          </code>
        </p>
        <span>
          Las escalas usan valores de 1 a 5 y la cobertura de controles, un porcentaje de 0 a 100. Los activos
          existentes se actualizan por su código. Si una fila tiene errores, no se importa ninguna.
        </span>
      </details>

      <div className="inventory-summary">
        <div>
          <span className="inv-value">{resumen.total}</span>
          <span className="inv-label">Activos</span>
        </div>
        <div>
          <span className="inv-value critical">{resumen.conteo.critical}</span>
          <span className="inv-label">Contexto crítico</span>
        </div>
        <div>
          <span className="inv-value high">{resumen.conteo.high}</span>
          <span className="inv-label">Contexto alto</span>
        </div>
        <div>
          <span className="inv-value">{resumen.expuestos}</span>
          <span className="inv-label">Exposición ≥ 4</span>
        </div>
      </div>

      <div className="toolbar assets-toolbar">
        <input
          className="workflow-search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Buscar activo, área, tipo o ambiente…"
        />
        <select value={environment} onChange={e => setEnvironment(e.target.value)}>
          <option value="todos">Todo ambiente</option>
          {facetas.ambientes.map(v => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={assetType} onChange={e => setAssetType(e.target.value)}>
          <option value="todos">Todo tipo</option>
          {facetas.tipos.map(v => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={ownerArea} onChange={e => setOwnerArea(e.target.value)}>
          <option value="todos">Toda área</option>
          {facetas.areas.map(v => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={level} onChange={e => setLevel(e.target.value)}>
          <option value="todos">Todo contexto</option>
          {["critical", "high", "medium", "low"].map(v => (
            <option key={v} value={v}>
              {RISK_LABELS[v]}
            </option>
          ))}
        </select>
        <span className="result-count">
          {filtered.length} de {assets.length}
        </span>
      </div>
      <div className="table-card assets-table">
        <table>
          <thead>
            <tr>
              <th>Activo</th>
              <th>Tipo / área</th>
              <th>Ambiente</th>
              <th>Exposición</th>
              <th>Criticidad</th>
              <th>Sensibilidad</th>
              <th>Impacto</th>
              <th>Cobertura</th>
              <th>Contexto</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(asset => (
              <tr key={asset.id} className="clickable" onClick={() => setOpenAsset(asset)}>
                <td>
                  <strong>{asset.asset_code}</strong>
                  <span>{asset.name}</span>
                </td>
                <td>
                  <strong>{asset.asset_type}</strong>
                  <span>{asset.owner_area}</span>
                </td>
                <td>{asset.environment}</td>
                <td>{asset.exposure_level}/5</td>
                <td>{asset.business_criticality}/5</td>
                <td>{asset.data_sensitivity}/5</td>
                <td>{Number(asset.business_impact ?? 0).toFixed(0)}</td>
                <td className="coverage-cell">{Number(asset.control_coverage).toFixed(0)} %</td>
                <td>
                  <RiskBadge level={asset.context_level} score={asset.context_score} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <div className="no-results">Cargando activos…</div>}
        {!loading && !filtered.length && <div className="no-results">No hay activos para mostrar.</div>}
      </div>
      {openAsset && <AssetDetail asset={openAsset} onClose={() => setOpenAsset(null)} onToast={onToast} />}
    </main>
  );
}
