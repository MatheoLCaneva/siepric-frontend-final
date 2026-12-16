import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  archiveDocument,
  deleteDocument,
  deleteUser,
  fetchDocument,
  fetchDocuments,
  fetchMe,
  fetchProcessingJob,
  fetchUsers,
  inviteUser,
  logout,
  openPdf,
  processDocument,
  reprocessDocument,
  updateDocumentPeriod,
  resendUserInvitation,
  startSsoLogin,
  updateRequirementOrder,
  updateRequirementManagement,
  updateUser,
} from "./api";
import "@fontsource-variable/inter";
import "./styles.css";
import BrandLogo from "./Brand";
import PlatformAdminApp from "./platform";
import {
  AssetsView,
  RequirementAssetsPanel,
  RequirementAssignmentsPanel,
  RequirementEditPanel,
  RequirementEvidencePanel,
} from "./compliance";
import {
  AuditLogView,
  DashboardView,
  DocumentEvaluationsView,
  GapsView,
  PriorityBadge,
  RemediationsView,
  RequirementEvaluationPanel,
} from "./gaps";

const PROFILE_LABELS = {
  bcra_a7724: "BCRA A 7724",
  pci_dss: "PCI DSS",
  pci_pin: "PCI PIN",
  swift: "SWIFT",
  generic: "Genérico",
};

const ROLE_LABELS = {
  auditor: "Auditor",
  operative: "Usuario operativo",
};

const STATUS = {
  pendiente: { label: "Pendiente", tone: "neutral" },
  en_revision: { label: "En revisión", tone: "info" },
  gestionado: { label: "Gestionado", tone: "success" },
  requiere_accion: { label: "Requiere acción", tone: "danger" },
  no_aplica: { label: "No aplica", tone: "muted" },
};

const CONTEXT_LABELS = {
  guidance: "Guía",
  purpose: "Propósito",
  good_practice: "Buenas prácticas",
  definition: "Definición",
  example: "Ejemplo",
  further_information: "Información adicional",
  implementation_guidance: "Guía de implementación",
  control_context: "Contexto del control",
  applicability_note: "Nota de aplicabilidad",
  customized_approach_objective: "Objetivo del enfoque personalizado",
  note: "Nota",
};

function fmtDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function fmtPct(value) {
  return typeof value === "number" ? `${(value * 100).toFixed(1)}%` : "—";
}

function textValue(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object" && value.text != null) return String(value.text);
  return "";
}

function values(value) {
  return Array.isArray(value) ? value.map(textValue).filter(Boolean) : [];
}

const UNIDENTIFIED = /^no identificad[oa]s?$/i;

function meaningfulValue(value) {
  return values(value).find(item => !UNIDENTIFIED.test(item.trim())) || "";
}

function requirementTitle(req) {
  const obligation = req?.obligaciones?.[0] || {};
  const action = meaningfulValue(obligation.accion);
  const object = meaningfulValue(obligation.objeto);
  if (action && object) {
    const title = `${action} ${object}`.replace(/\s+/g, " ").trim();
    return title[0].toUpperCase() + title.slice(1);
  }
  const text = String(req?.texto_original || "")
    .replace(/^\s*[\d.]+\s*/, "")
    .trim();
  const words = text.split(/\s+/).slice(0, 10).join(" ");
  return words.length < text.length ? `${words}…` : words;
}

function requirementRef(req) {
  return req?.identidad_normativa?.referencia || req?.fuente?.referencia || "Sin referencia";
}

function contextLabel(type) {
  return CONTEXT_LABELS[type] || (type ? type.replaceAll("_", " ") : "Contexto");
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

function StatusBadge({ status = "pendiente" }) {
  const item = STATUS[status] || STATUS.pendiente;
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

function Icon({ name }) {
  const paths = {
    upload: (
      <>
        <path d="M12 16V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M5 20h14" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    logout: (
      <>
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <path d="m16 17 5-5-5-5" />
        <path d="M21 12H9" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </>
    ),
    close: (
      <>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="m19 6-1 14H6L5 6" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
      </>
    ),
    assets: (
      <>
        <rect x="3" y="4" width="18" height="6" rx="1" />
        <rect x="3" y="14" width="18" height="6" rx="1" />
        <path d="M7 7h.01M7 17h.01" />
      </>
    ),
    chevron: <path d="m9 18 6-6-6-6" />,
    dashboard: (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </>
    ),
    gaps: (
      <>
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.3 3.9 1.8 18.1A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0z" />
      </>
    ),
    remediation: (
      <>
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />
      </>
    ),
    audit: (
      <>
        <path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    refresh: (
      <>
        <path d="M21 12a9 9 0 1 1-2.6-6.4" />
        <path d="M21 3v6h-6" />
      </>
    ),
    archive: (
      <>
        <rect x="3" y="4" width="18" height="4" rx="1" />
        <path d="M5 8v12h14V8" />
        <path d="M10 12h4" />
      </>
    ),
  };
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function PillList({ items, empty = "No identificado" }) {
  const list = values(items);
  if (!list.length) return <span className="empty-value">{empty}</span>;
  return (
    <div className="pill-list">
      {list.map((item, i) => (
        <span className="data-pill" key={`${item}-${i}`}>
          {item}
        </span>
      ))}
    </div>
  );
}

function Toast({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="toast">
      <span>{message}</span>
      <button onClick={onClose}>×</button>
    </div>
  );
}

function LoginScreen() {
  const [loadingPortal, setLoadingPortal] = useState("");
  // El plano de administracion no se anuncia: se entra por /admin.
  const isAdminEntry = window.location.pathname.startsWith("/admin");
  const errorCode = new URLSearchParams(window.location.search).get("auth_error");
  const errorMessages = {
    cognito_rechazo: "El proveedor de identidad canceló o rechazó el ingreso.",
    oauth_vencido: "El intento de ingreso venció. Volvé a iniciarlo.",
    sin_membresia: "La identidad es válida, pero todavía no fue habilitada para una entidad.",
    platform_forbidden: "Esta identidad no está habilitada como administradora de la plataforma.",
    token_invalido: "No pudimos validar la respuesta de identidad. Intentá nuevamente.",
  };

  function beginLogin(portal) {
    setLoadingPortal(portal);
    window.history.replaceState({}, "", window.location.pathname);
    startSsoLogin("/", portal);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo variant="descriptor" />
        </div>
        <div className="login-copy">
          <h1>{isAdminEntry ? "Administración" : "Iniciar sesión"}</h1>
        </div>
        <div className="login-form">
          {errorCode && (
            <div className="form-error">{errorMessages[errorCode] || "No pudimos completar el ingreso."}</div>
          )}
          <Button
            type="button"
            onClick={() => beginLogin(isAdminEntry ? "platform" : "tenant")}
            disabled={Boolean(loadingPortal)}
          >
            {loadingPortal ? "Redirigiendo…" : "Continuar"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Años ofrecidos al cargar o corregir: una ventana alrededor del actual, más
// cualquier ejercicio que ya exista en los documentos del tenant.
function yearOptions(documents = []) {
  const actual = new Date().getFullYear();
  const años = new Set([actual, actual - 1, actual + 1]);
  documents.forEach(doc => doc.period_year && años.add(doc.period_year));
  return [...años].sort((a, b) => b - a);
}

function Sidebar({
  user,
  documents,
  selectedId,
  section,
  onSelect,
  onUpload,
  onAssets,
  onUsers,
  onNavigate,
  onLogout,
  uploadYear,
  onUploadYear,
}) {
  // Los documentos ya vienen ordenados por ejercicio y fecha desde la API.
  const porAño = useMemo(() => {
    const grupos = new Map();
    documents.forEach(doc => {
      const año = doc.period_year || new Date(doc.created_at).getFullYear();
      if (!grupos.has(año)) grupos.set(año, []);
      grupos.get(año).push(doc);
    });
    return [...grupos.entries()].sort((a, b) => b[0] - a[0]);
  }, [documents]);

  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandLogo />
      </div>
      {can(user, "dashboard:read") && (
        <button
          className={`sidebar-nav top ${section === "dashboard" ? "active" : ""}`}
          onClick={() => onNavigate("dashboard")}
        >
          <Icon name="dashboard" />
          Tablero
        </button>
      )}
      {can(user, "documents:process") && (
        <div className="upload-block">
          <Button className="upload-main" onClick={onUpload}>
            <Icon name="upload" />
            Procesar documento
          </Button>
          <label className="upload-year">
            Ejercicio
            <select value={uploadYear} onChange={e => onUploadYear(Number(e.target.value))}>
              {yearOptions(documents).map(año => (
                <option key={año} value={año}>
                  {año}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="sidebar-section-label">Documentos</div>
      <nav className="document-list">
        {porAño.map(([año, docs]) => (
          <div className="year-group" key={año}>
            <div className="year-heading">
              <span>{año}</span>
              <span className="year-count">{docs.length}</span>
            </div>
            {docs.map(doc => (
              <button
                key={doc.id}
                className={`document-item ${selectedId === doc.id && section === "documents" ? "active" : ""} ${doc.status === "processing" ? "is-processing" : ""}`}
                onClick={() => onSelect(doc.id)}
              >
                <div className="doc-icon">
                  <Icon name="file" />
                </div>
                <div className="doc-item-copy">
                  <strong title={doc.filename}>{doc.filename}</strong>
                  <span>
                    {doc.status === "processing" ? (
                      <span className="doc-status">
                        <span className="spinner tiny" />
                        Procesando
                      </span>
                    ) : doc.status === "failed" ? (
                      "No se pudo procesar"
                    ) : (
                      `${PROFILE_LABELS[doc.profile] || doc.profile || "Documento"} · ${doc.total_requirements || 0} req.`
                    )}
                  </span>
                </div>
                <Icon name="chevron" />
              </button>
            ))}
          </div>
        ))}
        {!documents.length && <div className="sidebar-empty">Todavía no hay documentos.</div>}
      </nav>
      <div className="sidebar-spacer" />
      {(can(user, "gaps:read") || can(user, "gaps:read-assigned")) && (
        <button className={`sidebar-nav ${section === "gaps" ? "active" : ""}`} onClick={() => onNavigate("gaps")}>
          <Icon name="gaps" />
          Brechas
        </button>
      )}
      {(can(user, "remediations:read") || can(user, "remediations:read-assigned")) && (
        <button
          className={`sidebar-nav ${section === "remediations" ? "active" : ""}`}
          onClick={() => onNavigate("remediations")}
        >
          <Icon name="remediation" />
          Remediaciones
        </button>
      )}
      {can(user, "assets:read") && (
        <button className={`sidebar-nav ${section === "assets" ? "active" : ""}`} onClick={onAssets}>
          <Icon name="assets" />
          Activos
        </button>
      )}
      {can(user, "audit:read") && (
        <button className={`sidebar-nav ${section === "audit" ? "active" : ""}`} onClick={() => onNavigate("audit")}>
          <Icon name="audit" />
          Auditoría
        </button>
      )}
      {can(user, "users:manage") && (
        <button className={`sidebar-nav ${section === "users" ? "active" : ""}`} onClick={onUsers}>
          <Icon name="users" />
          Usuarios
        </button>
      )}
      <div className="account">
        <div className="avatar">{user.display_name.slice(0, 1).toUpperCase()}</div>
        <div className="account-copy">
          <strong>{user.display_name}</strong>
          <span>{ROLE_LABELS[user.role]}</span>
        </div>
        <button title="Cerrar sesión" onClick={onLogout}>
          <Icon name="logout" />
        </button>
      </div>
    </aside>
  );
}

function Metrics({ document }) {
  const m = document.management || {};
  const gaps = (document.extraction?.requisitos || []).reduce((n, req) => n + (req.brechas_abiertas || []).length, 0);
  const metrics = [
    ["Requisitos", document.total_requirements || 0],
    ["Gestionados", m.managed || 0],
    ["En revisión", m.in_review || 0],
    ["Requieren acción", m.requires_action || 0],
    ["Brechas abiertas", gaps],
  ];
  return (
    <div className="metrics">
      {metrics.map(([label, value]) => (
        <div className="metric" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function EmptyDocuments({ canUpload, onUpload }) {
  return (
    <div className="empty-main">
      <div className="empty-symbol">
        <Icon name="file" />
      </div>
      <h2>Todavía no hay documentos</h2>
      <p>Subí un PDF regulatorio y vamos a extraer sus requisitos.</p>
      {canUpload && <Button onClick={onUpload}>Procesar un documento</Button>}
    </div>
  );
}

function GeneralContent({ document }) {
  const items = document?.extraction?.contenido_documental_general || [];
  const grouped = items.reduce((acc, item) => {
    const key = item.tipo || "otro";
    (acc[key] ||= []).push(item);
    return acc;
  }, {});
  if (!items.length) return <div className="content-empty">No se identificó contenido documental general.</div>;
  return (
    <div className="general-content">
      {Object.entries(grouped).map(([type, group]) => (
        <section className="general-group" key={type}>
          <div className="group-heading">
            <strong>{contextLabel(type)}</strong>
            <Badge>{group.length}</Badge>
          </div>
          {group.map((item, i) => (
            <article key={i}>
              <p>{item.texto_original}</p>
              <div className="trace-line">
                {item.fuente?.pagina_pdf != null && <span>Página {item.fuente.pagina_pdf}</span>}
                <button onClick={() => openPdf(document.id, item.fuente?.pagina_pdf)}>Ver PDF ↗</button>
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

function ReviewQueue({ document, onOpen }) {
  const reqs = document?.extraction?.requisitos || [];
  const items = useMemo(
    () =>
      reqs
        .map(req => ({ req, pendientes: (req.evidencias || []).filter(e => e.status === "submitted") }))
        .filter(item => item.pendientes.length > 0),
    [reqs],
  );

  if (!items.length) return <div className="content-empty">No hay evidencia esperando revisión.</div>;

  return (
    <div className="review-queue">
      {items.map(({ req, pendientes }) => (
        <article className="review-card" key={req.id_requisito} onClick={() => onOpen(req)}>
          <div className="review-head">
            <strong className="reference">{requirementRef(req)}</strong>
            <Badge tone="warning">{pendientes.length} sin revisar</Badge>
          </div>
          <p className="review-copy">{meaningfulValue(req.obligaciones?.[0]?.accion) || req.texto_original}</p>
          <ul className="review-files">
            {pendientes.map(item => (
              <li key={item.id}>
                <span className="review-file">{item.original_filename}</span>
                <span className="review-meta">
                  {item.uploaded_by_name || "—"} · {fmtDate(item.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

function AssigneeCell({ assignments }) {
  const items = assignments || [];
  if (!items.length) return <span className="assignee-none">Sin asignar</span>;
  const [first, ...rest] = items;
  return (
    <div className="assignee-cell">
      <span className="assignee-name">{first.display_name || first.username}</span>
      {rest.length > 0 && (
        <span className="assignee-more" title={rest.map(a => a.display_name || a.username).join(", ")}>
          +{rest.length}
        </span>
      )}
    </div>
  );
}

function EvidenceCell({ evidence }) {
  const items = evidence || [];
  if (!items.length) return <span className="small-count">—</span>;
  const pendientes = items.filter(item => item.status === "submitted").length;
  return (
    <div className="evidence-cell">
      <span className="small-count">{items.length}</span>
      {pendientes > 0 && (
        <Badge tone="warning" title={`${pendientes} evidencia${pendientes === 1 ? "" : "s"} sin revisar`}>
          {pendientes} nueva{pendientes === 1 ? "" : "s"}
        </Badge>
      )}
    </div>
  );
}

const SEVERITY_LABELS = { low: "Baja", medium: "Media", high: "Alta", critical: "Crítica" };
const SEVERITY_TONES = { low: "neutral", medium: "info", high: "warning", critical: "danger" };

function SeverityCell({ req }) {
  const sev = req.severidad?.normative_severity;
  if (!sev) return <span className="muted-value">—</span>;
  return (
    <div className="severity-cell">
      <Badge tone={SEVERITY_TONES[sev]}>{SEVERITY_LABELS[sev]}</Badge>
      {!req.regla_aprobada && <small title="Sin regla aprobada">sin regla</small>}
    </div>
  );
}

function GapCell({ gaps }) {
  const items = gaps || [];
  if (!items.length) return <span className="small-count">—</span>;
  const top = ["critical", "high", "medium", "low"].find(p => items.some(g => g.priority === p));
  return (
    <div className="evidence-cell">
      <span className="small-count">{items.length}</span>
      <PriorityBadge priority={top} />
    </div>
  );
}

function RequirementsTable({ document, user, onOpen, onReorder }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("todos");
  const [assignment, setAssignment] = useState("todos");
  const reqs = document?.extraction?.requisitos || [];

  // Responsables que aparecen asignados en este documento, para el filtro.
  const assignees = useMemo(() => {
    const map = new Map();
    reqs.forEach(req =>
      (req.asignaciones || []).forEach(a => {
        if (!map.has(a.user_id)) map.set(a.user_id, a.display_name || a.username);
      }),
    );
    return [...map.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  }, [reqs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reqs.filter(req => {
      const reqStatus = req.gestion?.status || "pendiente";
      if (status !== "todos" && reqStatus !== status) return false;

      const asignados = req.asignaciones || [];
      if (assignment === "asignados" && !asignados.length) return false;
      if (assignment === "sin_asignar" && asignados.length) return false;
      if (assignment === "con_evidencia" && !(req.evidencias || []).length) return false;
      if (assignment.startsWith("user:")) {
        const userId = Number(assignment.slice(5));
        if (!asignados.some(a => a.user_id === userId)) return false;
      }

      if (!q) return true;
      return [
        requirementRef(req),
        req.texto_original,
        meaningfulValue(req.obligaciones?.[0]?.accion),
        req.fuente?.seccion,
        ...asignados.map(a => a.display_name || a.username),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [reqs, query, status, assignment]);

  function moveRequirement(event, requirementId, direction) {
    event.stopPropagation();
    const currentIndex = reqs.findIndex(item => item.id_requisito === requirementId);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= reqs.length) return;
    const ordered = reqs.map(item => item.id_requisito);
    [ordered[currentIndex], ordered[nextIndex]] = [ordered[nextIndex], ordered[currentIndex]];
    onReorder(ordered);
  }

  return (
    <div className="requirements-area">
      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input placeholder="Buscar referencia o contenido…" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="todos">Todos los estados</option>
          {Object.entries(STATUS).map(([key, item]) => (
            <option key={key} value={key}>
              {item.label}
            </option>
          ))}
        </select>
        <select value={assignment} onChange={e => setAssignment(e.target.value)}>
          <option value="todos">Toda la asignación</option>
          <option value="asignados">Asignados</option>
          <option value="sin_asignar">Sin asignar</option>
          <option value="con_evidencia">Con evidencia</option>
          {assignees.length > 0 && (
            <optgroup label="Responsable">
              {assignees.map(([id, name]) => (
                <option key={id} value={`user:${id}`}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <span className="result-count">
          {filtered.length} de {reqs.length}
        </span>
      </div>
      <div className="table-card">
        <table>
          <colgroup>
            <col style={{ width: "14%" }} />
            <col style={{ width: "26%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "5%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Referencia</th>
              <th>Requisito</th>
              <th>Responsable</th>
              <th>Evidencia</th>
              <th>Severidad</th>
              <th>Brechas</th>
              <th>Gestión</th>
              <th>Pág.</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(req => (
              <tr key={req.id_requisito} onClick={() => onOpen(req)}>
                <td>
                  <div className="reference-cell">
                    {can(user, "requirements:edit") && (
                      <span className="order-buttons">
                        <button
                          title="Subir requisito"
                          disabled={reqs[0]?.id_requisito === req.id_requisito}
                          onClick={event => moveRequirement(event, req.id_requisito, -1)}
                        >
                          ↑
                        </button>
                        <button
                          title="Bajar requisito"
                          disabled={reqs[reqs.length - 1]?.id_requisito === req.id_requisito}
                          onClick={event => moveRequirement(event, req.id_requisito, 1)}
                        >
                          ↓
                        </button>
                      </span>
                    )}
                    <span className="reference-stack">
                      <strong className="reference">{requirementRef(req)}</strong>
                      {req.revision?.is_modified && (
                        <span className="manual-mark" title="Ajustado manualmente">
                          editado
                        </span>
                      )}
                    </span>
                  </div>
                </td>
                <td>
                  <div className="requirement-copy">
                    <strong title={requirementTitle(req)}>{requirementTitle(req)}</strong>
                    <span>{req.texto_original}</span>
                  </div>
                </td>
                <td>
                  <AssigneeCell assignments={req.asignaciones} />
                </td>
                <td>
                  <EvidenceCell evidence={req.evidencias} />
                </td>
                <td>
                  <SeverityCell req={req} />
                </td>
                <td>
                  <GapCell gaps={req.brechas_abiertas} />
                </td>
                <td>
                  <StatusBadge status={req.gestion?.status} />
                </td>
                <td>{req.fuente?.pagina_pdf ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <div className="no-results">No hay requisitos que coincidan con el filtro.</div>}
      </div>
    </div>
  );
}

function AuditFields({ req }) {
  return (
    <div className="audit-fields">
      <div>
        <span>Controles esperados</span>
        <PillList items={req.controles_esperados} />
      </div>
      <div>
        <span>Evidencias requeridas</span>
        <PillList items={req.evidencias_requeridas} />
      </div>
      <div>
        <span>Métodos de verificación</span>
        <PillList items={req.metodos_verificacion} />
      </div>
    </div>
  );
}

function RequirementDetail({ req, document, user, onSaved, onToast, onClose }) {
  const [tab, setTab] = useState("requirement");
  const [status, setStatus] = useState(req.gestion?.status || "pendiente");
  const [note, setNote] = useState(req.gestion?.note || "");
  const [saving, setSaving] = useState(false);
  const source = req.fuente || {};
  const editable = can(user, "requirements:manage");
  const procedures = req.procedimientos_verificacion || [];
  const related = req.contenido_relacionado || [];
  const obligations = req.obligaciones || [];

  useEffect(() => {
    setStatus(req.gestion?.status || "pendiente");
    setNote(req.gestion?.note || "");
  }, [req.id_requisito, req.gestion?.updated_at]);

  async function save() {
    setSaving(true);
    try {
      const gestion = await updateRequirementManagement(document.id, req.id_requisito, { status, note });
      await onSaved(gestion);
      onToast("Gestión del requisito actualizada.");
    } catch (error) {
      onToast(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer">
        <header className="drawer-header">
          <div>
            <h2>{requirementRef(req)}</h2>
            <span>{source.seccion || PROFILE_LABELS[document.profile] || document.filename}</span>
          </div>
          <button className="icon-button" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="management-card">
          <div className="management-top">
            <div>
              <span className="field-label">Estado de gestión</span>
              {editable ? (
                <select value={status} onChange={e => setStatus(e.target.value)}>
                  {Object.entries(STATUS).map(([key, item]) => (
                    <option key={key} value={key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              ) : (
                <StatusBadge status={status} />
              )}
            </div>
            {req.gestion?.updated_at && (
              <small>
                Último cambio: {fmtDate(req.gestion.updated_at)}
                {req.gestion.updated_by_name ? ` · ${req.gestion.updated_by_name}` : ""}
              </small>
            )}
          </div>
          {editable ? (
            <>
              <label className="note-field">
                Observación
                <textarea
                  rows="2"
                  placeholder="Comentario breve sobre la gestión del requisito…"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                />
              </label>
              <div className="management-actions">
                <Button onClick={save} disabled={saving}>
                  {saving ? "Guardando…" : "Guardar gestión"}
                </Button>
              </div>
            </>
          ) : note ? (
            <div className="readonly-note">
              <span>Observación</span>
              <p>{note}</p>
            </div>
          ) : null}
        </div>
        <nav className="drawer-tabs">
          <button className={tab === "requirement" ? "active" : ""} onClick={() => setTab("requirement")}>
            Requisito
          </button>
          <button className={tab === "work" ? "active" : ""} onClick={() => setTab("work")}>
            Responsables <span>{req.asignaciones?.length || 0}</span>
          </button>
          <button className={tab === "evidence" ? "active" : ""} onClick={() => setTab("evidence")}>
            Evidencias <span>{req.evidencias?.length || 0}</span>
          </button>
          <button className={tab === "assets" ? "active" : ""} onClick={() => setTab("assets")}>
            Activos <span>{req.activos?.length || 0}</span>
          </button>
          <button className={tab === "evaluation" ? "active" : ""} onClick={() => setTab("evaluation")}>
            Controles y evaluación{" "}
            <span className={req.brechas_abiertas?.length || 0 ? "alert" : ""}>
              {req.brechas_abiertas?.length || 0}
            </span>
          </button>
          <button className={tab === "testing" ? "active" : ""} onClick={() => setTab("testing")}>
            Testing <span>{procedures.length}</span>
          </button>
          <button className={tab === "context" ? "active" : ""} onClick={() => setTab("context")}>
            Contexto <span>{related.length}</span>
          </button>
          {can(user, "requirements:edit") && (
            <button className={tab === "edit" ? "active" : ""} onClick={() => setTab("edit")}>
              Editar
            </button>
          )}
        </nav>
        <div className="drawer-body">
          {tab === "requirement" && (
            <>
              <section className="detail-section">
                <h3>Texto normativo</h3>
                <blockquote>{req.texto_original}</blockquote>
              </section>
              <section className="detail-section">
                <div className="section-row">
                  <h3>Obligaciones</h3>
                  <span>
                    {obligations.length} obligación{obligations.length === 1 ? "" : "es"}
                  </span>
                </div>
                {obligations.length ? (
                  obligations.map((obl, i) => (
                    <div className="obligation" key={i}>
                      <div>
                        <span>Sujeto</span>
                        <PillList items={obl.sujeto} />
                      </div>
                      <div>
                        <span>Acción</span>
                        <PillList items={obl.accion} />
                      </div>
                      <div className="wide">
                        <span>Objeto</span>
                        <PillList items={obl.objeto} />
                      </div>
                      <div>
                        <span>Condición</span>
                        <PillList items={obl.condicion} />
                      </div>
                      <div>
                        <span>Periodicidad</span>
                        <PillList items={obl.periodicidad} />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="content-empty">No se identificaron obligaciones.</div>
                )}
              </section>
              <section className="detail-section">
                <h3>Campos de auditoría</h3>
                <AuditFields req={req} />
              </section>
              <section className="detail-section">
                <h3>Trazabilidad</h3>
                <div className="trace-grid">
                  <div>
                    <span>Página</span>
                    <strong>{source.pagina_pdf ?? "—"}</strong>
                  </div>
                  <div>
                    <span>Perfil</span>
                    <strong>{PROFILE_LABELS[source.perfil_documental] || source.perfil_documental || "—"}</strong>
                  </div>
                  <div>
                    <span>Referencia</span>
                    <strong>{source.referencia || requirementRef(req)}</strong>
                  </div>
                </div>
                <Button variant="secondary" onClick={() => openPdf(document.id, source.pagina_pdf)}>
                  Abrir origen en PDF ↗
                </Button>
              </section>
            </>
          )}
          {tab === "work" && (
            <RequirementAssignmentsPanel
              req={req}
              documentId={document.id}
              user={user}
              onChanged={onSaved}
              onToast={onToast}
            />
          )}
          {tab === "evidence" && (
            <RequirementEvidencePanel
              req={req}
              documentId={document.id}
              user={user}
              onChanged={onSaved}
              onToast={onToast}
            />
          )}
          {tab === "assets" && (
            <RequirementAssetsPanel
              req={req}
              documentId={document.id}
              user={user}
              onChanged={onSaved}
              onToast={onToast}
            />
          )}
          {tab === "evaluation" && (
            <RequirementEvaluationPanel
              req={req}
              documentId={document.id}
              user={user}
              onChanged={onSaved}
              onToast={onToast}
            />
          )}
          {tab === "testing" && (
            <section className="detail-section">
              {procedures.length ? (
                <div className="card-list">
                  {procedures.map((proc, i) => (
                    <article className="info-card" key={`${proc.referencia}-${i}`}>
                      <div className="info-card-head">
                        <div>
                          <span>Procedimiento {i + 1}</span>
                          <strong>{proc.referencia || "Sin referencia"}</strong>
                        </div>
                        <Badge tone="info">Pág. {proc.fuente?.pagina_pdf ?? "—"}</Badge>
                      </div>
                      <p>{proc.texto_original}</p>
                      <div className="two-fields">
                        <div>
                          <span>Métodos</span>
                          <PillList items={proc.metodos_verificacion} />
                        </div>
                        <div>
                          <span>Evidencias</span>
                          <PillList items={proc.evidencias} />
                        </div>
                      </div>
                      <button className="text-link" onClick={() => openPdf(document.id, proc.fuente?.pagina_pdf)}>
                        Ver origen en PDF ↗
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="content-empty">No hay procedimientos de prueba vinculados.</div>
              )}
            </section>
          )}
          {tab === "context" && (
            <section className="detail-section">
              {related.length ? (
                <div className="card-list">
                  {related.map((item, i) => (
                    <article className="info-card context" key={i}>
                      <div className="info-card-head">
                        <div>
                          <span>Contenido contextual</span>
                          <strong>{contextLabel(item.tipo)}</strong>
                        </div>
                      </div>
                      <p>{item.texto_original}</p>
                      <div className="context-meta">
                        <span>
                          Ref. asociada: <strong>{item.referencia_asociada || requirementRef(req)}</strong>
                        </span>
                      </div>
                      <button className="text-link" onClick={() => openPdf(document.id, item.fuente?.pagina_pdf)}>
                        Ver origen en PDF ↗
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="content-empty">No hay contenido contextual vinculado.</div>
              )}
            </section>
          )}
          {tab === "edit" && can(user, "requirements:edit") && (
            <RequirementEditPanel req={req} documentId={document.id} onChanged={onSaved} onToast={onToast} />
          )}
        </div>
      </aside>
    </div>
  );
}

function PeriodPicker({ document, user, onSaved, onToast }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const año = document.period_year || new Date(document.created_at).getFullYear();
  const editable = can(user, "documents:process");

  async function guardar(nuevo) {
    if (Number(nuevo) === año) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await updateDocumentPeriod(document.id, Number(nuevo));
      setEditing(false);
      onSaved?.();
      onToast?.(`El documento pasó al ejercicio ${nuevo}.`);
    } catch (err) {
      onToast?.(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!editable) return <Badge tone="muted">Ejercicio {año}</Badge>;
  if (!editing)
    return (
      <button className="period-badge" onClick={() => setEditing(true)} title="Cambiar el ejercicio">
        Ejercicio {año}
      </button>
    );
  return (
    <select
      className="period-select"
      autoFocus
      disabled={saving}
      defaultValue={año}
      onBlur={() => setEditing(false)}
      onChange={e => guardar(e.target.value)}
    >
      {yearOptions([document]).map(y => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}

function DocumentView({ document, user, onUpload, onDelete, onArchive, onReprocess, onRefresh, onToast, onOpenGap }) {
  const [view, setView] = useState("requirements");
  const [openReq, setOpenReq] = useState(null);
  useEffect(() => {
    setView("requirements");
    setOpenReq(null);
  }, [document.id]);
  useEffect(() => {
    setOpenReq(current => {
      if (!current) return current;
      return document.extraction?.requisitos?.find(item => item.id_requisito === current.id_requisito) || null;
    });
  }, [document]);
  const generalCount = document.extraction?.contenido_documental_general?.length || 0;
  const pendingReview = (document?.extraction?.requisitos || []).reduce(
    (total, req) => total + (req.evidencias || []).filter(e => e.status === "submitted").length,
    0,
  );

  async function requirementSaved(gestion) {
    if (gestion?.status) setOpenReq(prev => (prev ? { ...prev, gestion } : prev));
    await onRefresh();
  }

  async function reorder(requirementIds) {
    try {
      await updateRequirementOrder(document.id, requirementIds);
      await onRefresh();
      onToast("Orden de requisitos actualizado.");
    } catch (error) {
      onToast(error.message);
    }
  }

  if (document.status === "processing") {
    return (
      <main className="main">
        <header className="page-header">
          <div>
            <div className="title-line">
              <h1 title={document.filename}>{document.filename}</h1>
              <Badge tone="info">Procesando</Badge>
            </div>
          </div>
        </header>
        <div className="processing-panel">
          <div className="spinner" />
          <p>Estamos extrayendo los requisitos. Podés seguir usando el resto de la aplicación mientras tanto.</p>
        </div>
      </main>
    );
  }
  if (document.status === "failed") {
    return (
      <main className="main">
        <header className="page-header">
          <div>
            <div className="title-line">
              <h1 title={document.filename}>{document.filename}</h1>
              <Badge tone="danger">Con errores</Badge>
            </div>
          </div>
          <div className="header-actions">
            {can(user, "documents:process") && (
              <Button variant="secondary" onClick={onUpload}>
                <Icon name="upload" />
                Procesar otro
              </Button>
            )}
            {can(user, "documents:delete") && (
              <button className="icon-button danger" title="Eliminar documento" onClick={onDelete}>
                <Icon name="trash" />
              </button>
            )}
          </div>
        </header>
        <div className="warning-strip">
          {document.error_message || "No pudimos procesar este documento."} Podés reprocesarlo o eliminarlo y volver a
          subirlo.
        </div>
        {can(user, "documents:process") && (
          <div className="header-actions">
            <Button variant="secondary" onClick={onReprocess}>
              <Icon name="refresh" />
              Reprocesar
            </Button>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="main">
      <header className="page-header">
        <div>
          <div className="title-line">
            <h1 title={document.filename}>{document.filename}</h1>
            <Badge tone="info">{PROFILE_LABELS[document.profile] || document.profile || "Documento"}</Badge>
            <PeriodPicker document={document} user={user} onSaved={onRefresh} onToast={onToast} />
          </div>
          <p>Procesado {fmtDate(document.completed_at)}</p>
        </div>
        <div className="header-actions">
          {can(user, "documents:process") && (
            <Button variant="secondary" onClick={onUpload}>
              <Icon name="upload" />
              Procesar otro
            </Button>
          )}
          {can(user, "documents:process") && (
            <button className="icon-button" title="Reprocesar documento" onClick={onReprocess}>
              <Icon name="refresh" />
            </button>
          )}
          {can(user, "documents:delete") && (
            <button className="icon-button" title="Archivar documento" onClick={onArchive}>
              <Icon name="archive" />
            </button>
          )}
          {can(user, "documents:delete") && (
            <button className="icon-button danger" title="Eliminar documento" onClick={onDelete}>
              <Icon name="trash" />
            </button>
          )}
        </div>
      </header>
      {document.error_message && (
        <div className="warning-strip">
          El último reprocesamiento falló: {document.error_message} El resultado anterior sigue vigente.
        </div>
      )}
      <Metrics document={document} />
      <div className="content-tabs">
        <button className={view === "requirements" ? "active" : ""} onClick={() => setView("requirements")}>
          Requisitos <span>{document.total_requirements || 0}</span>
        </button>
        {can(user, "evidence:review") && (
          <button className={view === "review" ? "active" : ""} onClick={() => setView("review")}>
            Pendientes de revisión <span className={pendingReview ? "alert" : ""}>{pendingReview}</span>
          </button>
        )}
        <button className={view === "general" ? "active" : ""} onClick={() => setView("general")}>
          Contenido general <span>{generalCount}</span>
        </button>
        {can(user, "evaluations:read") && (
          <button className={view === "evaluation" ? "active" : ""} onClick={() => setView("evaluation")}>
            Evaluación
          </button>
        )}
      </div>
      {view === "requirements" && (
        <RequirementsTable document={document} user={user} onOpen={setOpenReq} onReorder={reorder} />
      )}
      {view === "review" && <ReviewQueue document={document} onOpen={setOpenReq} />}
      {view === "general" && <GeneralContent document={document} />}
      {view === "evaluation" && (
        <DocumentEvaluationsView document={document} user={user} onToast={onToast} onOpenGap={onOpenGap} />
      )}
      {openReq && (
        <RequirementDetail
          req={openReq}
          document={document}
          user={user}
          onSaved={requirementSaved}
          onToast={onToast}
          onClose={() => setOpenReq(null)}
        />
      )}
    </main>
  );
}

function InviteUserModal({ onInvite, onClose }) {
  const [form, setForm] = useState({
    email: "",
    display_name: "",
    role: "operative",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function field(name, value) {
    setForm(current => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onInvite(form);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>Invitar usuario</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} disabled={saving}>
            <Icon name="close" />
          </button>
        </div>
        <p className="modal-copy">Le va a llegar un correo para activar el acceso.</p>
        {error && <div className="form-error">{error}</div>}
        <label>
          Correo electrónico
          <input
            type="email"
            value={form.email}
            onChange={event => field("email", event.target.value)}
            placeholder="persona@entidad.com"
            autoComplete="off"
            maxLength="254"
            required
          />
        </label>
        <label>
          Nombre visible
          <input
            value={form.display_name}
            onChange={event => field("display_name", event.target.value)}
            placeholder="Nombre y apellido"
            minLength="2"
            maxLength="120"
            required
          />
        </label>
        <label>
          Rol inicial
          <select value={form.role} onChange={event => field("role", event.target.value)}>
            <option value="auditor">Auditor</option>
            <option value="operative">Usuario operativo / Responsable</option>
          </select>
        </label>
        <div className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Enviando…" : "Enviar invitación"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function UserAccessBadge({ user }) {
  if (!user.is_active) return <Badge tone="muted">Desactivado</Badge>;
  if (user.access_status === "invited") {
    return <Badge tone="info">Invitación pendiente</Badge>;
  }
  return <Badge tone="success">Activo</Badge>;
}

function UsersView({ currentUser, onToast }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busyUser, setBusyUser] = useState(null);

  useEffect(() => {
    fetchUsers()
      .then(setUsers)
      .catch(err => onToast(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function patch(id, payload) {
    setBusyUser(id);
    try {
      const updated = await updateUser(id, payload);
      setUsers(prev => prev.map(u => (u.id === id ? updated : u)));
      onToast("Usuario actualizado.");
    } catch (err) {
      onToast(err.message);
    } finally {
      setBusyUser(null);
    }
  }

  async function remove(user) {
    const confirmed = window.confirm(
      `¿Eliminar la cuenta de ${user.display_name}?\n\n` +
        "Pierde el acceso de inmediato y sus datos personales se reemplazan por un seudónimo. " +
        "Sus asignaciones, revisiones y registros de actividad se conservan. Esta acción no se puede deshacer.",
    );
    if (!confirmed) return;
    setBusyUser(user.id);
    try {
      const result = await deleteUser(user.id);
      setUsers(prev => prev.filter(u => u.id !== user.id));
      const done =
        result.mode === "membership_removed"
          ? `${user.display_name} fue desvinculado de esta entidad.`
          : "Cuenta eliminada.";
      onToast(
        result.provider_synced
          ? done
          : `${done} No se pudo completar la baja en el proveedor de identidad; quedó registrado en la auditoría.`,
      );
    } catch (err) {
      onToast(err.message);
    } finally {
      setBusyUser(null);
    }
  }

  async function invite(payload) {
    const created = await inviteUser(payload);
    setUsers(prev => [...prev, created].sort((a, b) => a.id - b.id));
    setInviteOpen(false);
    onToast(`Invitación enviada a ${created.username}.`);
  }

  async function resend(user) {
    setBusyUser(user.id);
    try {
      await resendUserInvitation(user.id);
      onToast(`Invitación reenviada a ${user.username}.`);
    } catch (err) {
      onToast(err.message);
    } finally {
      setBusyUser(null);
    }
  }

  return (
    <main className="main">
      <header className="page-header">
        <div>
          <h1>Usuarios</h1>
        </div>
        <Button onClick={() => setInviteOpen(true)}>Invitar usuario</Button>
      </header>
      <div className="table-card users-table">
        <table>
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {users.map(user => (
              <tr key={user.id}>
                <td>
                  <div className="user-cell">
                    <div className="avatar small-avatar">{user.display_name[0]}</div>
                    <div>
                      <strong>{user.display_name}</strong>
                      <span>{user.username}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <select
                    value={user.role}
                    disabled={user.id === currentUser.id || busyUser === user.id}
                    onChange={event => patch(user.id, { role: event.target.value })}
                  >
                    <option value="auditor">Auditor</option>
                    <option value="operative">Usuario operativo</option>
                  </select>
                </td>
                <td>
                  <UserAccessBadge user={user} />
                </td>
                <td>
                  {user.id === currentUser.id ? (
                    <span className="self-label">Sesión actual</span>
                  ) : (
                    <div className="user-actions">
                      {user.is_active && user.access_status === "invited" && (
                        <button className="text-button" disabled={busyUser === user.id} onClick={() => resend(user)}>
                          Reenviar
                        </button>
                      )}
                      <button
                        className="text-button"
                        disabled={busyUser === user.id}
                        onClick={() => patch(user.id, { is_active: !user.is_active })}
                      >
                        {user.is_active ? "Desactivar" : "Activar"}
                      </button>
                      <button
                        className="text-button danger-text"
                        disabled={busyUser === user.id}
                        onClick={() => remove(user)}
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <div className="no-results">Cargando usuarios…</div>}
      </div>
      {inviteOpen && <InviteUserModal onInvite={invite} onClose={() => setInviteOpen(false)} />}
    </main>
  );
}

export function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [document, setDocument] = useState(null);
  const [section, setSection] = useState("documents");
  const [openGapId, setOpenGapId] = useState(null);
  const [processing, setProcessing] = useState(null);
  const [uploadYear, setUploadYear] = useState(new Date().getFullYear());
  const [toast, setToast] = useState("");
  const fileRef = useRef(null);
  const selectedIdRef = useRef(null);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    async function boot() {
      try {
        setUser(await fetchMe());
      } catch {
        /* un 401 deja la pantalla de ingreso */
      }
      setBooting(false);
    }
    boot();
  }, []);

  useEffect(() => {
    if (!user || user.account_type === "platform") return;
    loadDocuments();
  }, [user]);

  async function loadDocuments(preferredId) {
    try {
      const list = await fetchDocuments();
      setDocuments(list);
      // Si hay documentos procesando (p. ej. tras un reload), retomamos el
      // seguimiento del job desde el servidor en vez de perderlo.
      list
        .filter(
          doc =>
            doc.status === "processing" && doc.latest_job?.id && ["queued", "running"].includes(doc.latest_job.status),
        )
        .forEach(doc => {
          if (!activePolls.current.has(doc.latest_job.id)) {
            activePolls.current.add(doc.latest_job.id);
            pollJob(doc.latest_job.id, doc.id);
          }
        });
      const id = preferredId || selectedId || list[0]?.id || null;
      setSelectedId(id);
      if (id && section === "documents") setDocument(await fetchDocument(id));
      else if (!id) setDocument(null);
    } catch (err) {
      if (err.status === 401) handleSessionExpired();
      else showToast(err.message);
    }
  }

  async function selectDocument(id) {
    setSection("documents");
    setSelectedId(id);
    try {
      setDocument(await fetchDocument(id));
    } catch (err) {
      showToast(err.message);
    }
  }

  async function refreshSelected() {
    if (!selectedId) return;
    const [detail, list] = await Promise.all([fetchDocument(selectedId), fetchDocuments()]);
    setDocument(detail);
    setDocuments(list);
  }

  function chooseFile() {
    fileRef.current?.click();
  }

  const pollRef = useRef(null);
  const activePolls = useRef(new Set());
  useEffect(
    () => () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    },
    [],
  );

  async function pollJob(jobId, documentId, attempt = 0) {
    let job;
    try {
      job = await fetchProcessingJob(jobId);
    } catch (err) {
      if (err.status === 401) {
        handleSessionExpired();
        setProcessing(null);
        return;
      }
      if (attempt >= 5) {
        showToast(err.message);
        setProcessing(null);
        return;
      }
      pollRef.current = setTimeout(() => pollJob(jobId, documentId, attempt + 1), 3000);
      return;
    }

    if (job.status === "queued" || job.status === "running") {
      // Pasados ~10 min bajamos la frecuencia en lugar de prometer un
      // aviso que no existe; el estado se refresca igual al recargar.
      const delay = attempt > 200 ? 30000 : 3000;
      pollRef.current = setTimeout(() => pollJob(jobId, documentId, attempt + 1), delay);
      return;
    }

    activePolls.current.delete(jobId);
    setProcessing(null);
    try {
      const [list, detail] = await Promise.all([fetchDocuments(), fetchDocument(documentId)]);
      setDocuments(list);
      // No interrumpimos si el usuario ya se movió a otra pantalla.
      if (selectedIdRef.current === documentId) setDocument(detail);
      if (job.status === "completed")
        showToast(`"${detail.filename}" quedó listo: ${detail.total_requirements} requisitos.`);
      else showToast(job.error_message || `No pudimos procesar "${detail.filename}".`);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function fileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProcessing(file.name);
    try {
      const job = await processDocument(file, 0.65, uploadYear);
      activePolls.current.add(job.id);
      await loadDocuments(job.document_id);
      showToast(`"${file.name}" se está procesando en segundo plano.`);
      pollJob(job.id, job.document_id);
    } catch (err) {
      showToast(err.message);
      setProcessing(null);
    }
  }

  async function afterDocumentGone(message) {
    const list = await fetchDocuments();
    setDocuments(list);
    const next = list[0]?.id || null;
    setSelectedId(next);
    setDocument(next ? await fetchDocument(next) : null);
    showToast(message);
  }

  async function removeSelected() {
    if (!document || !window.confirm(`¿Eliminar ${document.filename}?`)) return;
    try {
      await deleteDocument(document.id);
      await afterDocumentGone("Documento eliminado.");
    } catch (err) {
      // Si ya participó en evaluaciones, el backend lo protege; ofrecemos archivar.
      if (err.status === 409 && window.confirm(`${err.message}\n\n¿Archivarlo ahora?`)) return archiveSelected(true);
      showToast(err.message);
    }
  }

  async function archiveSelected(skipConfirm = false) {
    if (!document) return;
    if (
      !skipConfirm &&
      !window.confirm(
        `¿Archivar ${document.filename}? Deja de verse en la lista y se conservan sus evaluaciones y brechas.`,
      )
    )
      return;
    try {
      await archiveDocument(document.id);
      await afterDocumentGone("Documento archivado.");
    } catch (err) {
      showToast(err.message);
    }
  }

  async function reprocessSelected() {
    if (
      !document ||
      !window.confirm(
        `¿Reprocesar ${document.filename}? El resultado anterior se conserva y los requisitos ya corregidos no se pierden.`,
      )
    )
      return;
    try {
      const job = await reprocessDocument(document.id);
      activePolls.current.add(job.id);
      showToast("Reprocesamiento iniciado.");
      pollJob(job.id, document.id);
      await refreshSelected();
    } catch (err) {
      showToast(err.message);
    }
  }

  function openGap(gapId) {
    setOpenGapId(gapId);
    setSection("gaps");
  }

  async function handleLogout() {
    let result = null;
    try {
      result = await logout();
    } catch {
      /* la sesión local se descarta igualmente */
    }
    setUser(null);
    setDocuments([]);
    setDocument(null);
    setSelectedId(null);
    setSection("documents");
    if (result?.logout_url) window.location.assign(result.logout_url);
  }

  function handleSessionExpired() {
    setUser(null);
    showToast("La sesión venció. Ingresá nuevamente.");
  }
  function showToast(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3600);
  }

  if (booting)
    return (
      <div className="boot">
        <div className="spinner" />
        <span>Cargando…</span>
      </div>
    );
  if (!user) return <LoginScreen />;
  if (user.account_type === "platform") {
    return <PlatformAdminApp user={user} onLogout={handleLogout} />;
  }

  return (
    <div className="app-shell">
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={fileSelected} />
      <Sidebar
        user={user}
        documents={documents}
        selectedId={selectedId}
        section={section}
        onSelect={selectDocument}
        onUpload={chooseFile}
        uploadYear={uploadYear}
        onUploadYear={setUploadYear}
        onAssets={() => setSection("assets")}
        onUsers={() => setSection("users")}
        onNavigate={setSection}
        onLogout={handleLogout}
      />
      {section === "users" ? (
        <UsersView currentUser={user} onToast={showToast} />
      ) : section === "assets" ? (
        <AssetsView user={user} onToast={showToast} />
      ) : section === "dashboard" ? (
        <DashboardView user={user} onToast={showToast} onOpenGap={openGap} />
      ) : section === "gaps" ? (
        <GapsView user={user} onToast={showToast} initialGapId={openGapId} onGapOpened={setOpenGapId} />
      ) : section === "remediations" ? (
        <RemediationsView user={user} onToast={showToast} />
      ) : section === "audit" ? (
        <AuditLogView onToast={showToast} />
      ) : document ? (
        <DocumentView
          document={document}
          user={user}
          onUpload={chooseFile}
          onDelete={removeSelected}
          onArchive={() => archiveSelected()}
          onReprocess={reprocessSelected}
          onRefresh={refreshSelected}
          onToast={showToast}
          onOpenGap={openGap}
        />
      ) : (
        <main className="main">
          <EmptyDocuments canUpload={can(user, "documents:process")} onUpload={chooseFile} />
        </main>
      )}
      <Toast message={toast} onClose={() => setToast("")} />
    </div>
  );
}

const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);
