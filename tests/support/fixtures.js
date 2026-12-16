// Respuestas con la misma forma que devuelve siepric-backend.

const AUDITOR_PERMISSIONS = [
  "documents:read",
  "documents:process",
  "documents:delete",
  "requirements:read",
  "requirements:manage",
  "requirements:edit",
  "requirements:assign",
  "requirements:work",
  "evidence:read",
  "evidence:upload",
  "evidence:review",
  "assets:read",
  "assets:manage",
  "assets:associate",
  "users:manage",
  "controls:manage",
  "rules:manage",
  "evaluations:read",
  "evaluations:run",
  "gaps:read",
  "gaps:review",
  "remediations:read",
  "remediations:manage",
  "remediations:work",
  "audit:read",
  "dashboard:read",
];

const OPERATIVE_PERMISSIONS = [
  "documents:read",
  "requirements:read",
  "requirements:work",
  "evidence:read",
  "evidence:upload",
  "assets:read",
  "gaps:read-assigned",
  "remediations:read-assigned",
  "remediations:work",
  "dashboard:read",
];

export const auditor = {
  account_type: "tenant",
  id: 1,
  username: "auditora@banco.com.ar",
  display_name: "Ana Auditora",
  tenant_id: "t-1",
  tenant_name: "Banco de Prueba",
  tenant_slug: "banco",
  role: "auditor",
  is_active: true,
  permissions: AUDITOR_PERMISSIONS,
};

export const operative = {
  ...auditor,
  id: 2,
  username: "operativo@banco.com.ar",
  display_name: "Lucía Operativa",
  role: "operative",
  permissions: OPERATIVE_PERMISSIONS,
};

export const platformAdmin = {
  account_type: "platform",
  id: 9,
  username: "admin@siepric.com.ar",
  email: "admin@siepric.com.ar",
  display_name: "Admin Plataforma",
  role: "platform_admin",
  is_active: true,
  permissions: [],
};

export const ASSET = {
  id: "asset-1",
  asset_code: "SRV-001",
  name: "Servidor de pagos",
  asset_type: "servidor",
  owner_area: "Tecnología",
  environment: "produccion",
  description: "Core de pagos",
  exposure_level: 5,
  business_criticality: 5,
  data_sensitivity: 5,
  confidentiality: 5,
  integrity: 4,
  availability: 5,
  control_coverage: 40,
  business_impact: 93.33,
  implemented_controls: "MFA",
  context_score: 96,
  context_level: "critical",
  link_reason: "Procesa tarjetas",
};

export const ASSET_2 = {
  ...ASSET,
  id: "asset-2",
  asset_code: "APP-002",
  name: "Home banking",
  asset_type: "aplicacion",
  owner_area: "Canales",
  environment: "qa",
  exposure_level: 3,
  context_score: 60,
  context_level: "low",
  description: "",
  implemented_controls: "",
};

export function requirement(overrides = {}) {
  return {
    id_requisito: "REQ-1",
    texto_original: "1.1.1 La entidad debe implementar autenticación multifactor para el acceso remoto.",
    identidad_normativa: { referencia: "1.1.1" },
    fuente: { pagina_pdf: 3, seccion: "Gestión de accesos", perfil_documental: "pci_dss", referencia: "1.1.1" },
    confianza: { clause: 0.92 },
    obligaciones: [
      {
        sujeto: [{ text: "La entidad" }],
        accion: [{ text: "implementar" }],
        objeto: [{ text: "autenticación multifactor" }],
        condicion: [],
        periodicidad: [],
      },
    ],
    controles_esperados: [{ text: "MFA" }],
    evidencias_requeridas: ["Configuración del IdP"],
    metodos_verificacion: [],
    gestion: {
      status: "requiere_accion",
      note: "Falta VPN",
      updated_at: "2026-10-01T10:00:00Z",
      updated_by_name: "Ana Auditora",
    },
    asignaciones: [
      {
        user_id: 2,
        display_name: "Lucía Operativa",
        username: "operativo@banco.com.ar",
        instructions: "Subir la configuración",
        due_date: "2026-12-31",
        response: "En curso",
        response_updated_at: "2026-10-02T10:00:00Z",
      },
    ],
    evidencias: [
      {
        id: "ev-1",
        original_filename: "mfa.pdf",
        size_bytes: 2048,
        uploaded_by_name: "Lucía Operativa",
        created_at: "2026-10-03T10:00:00Z",
        status: "submitted",
        description: "Captura",
        review_note: "",
      },
    ],
    activos: [ASSET],
    controles: [
      {
        id: "ctrl-1",
        description: "Autenticación multifactor",
        source: "nlp",
        assessments: { "asset-1": { status: "partial" } },
        evidence_reviews: {
          "asset-1": {
            quality_level: "minor_observations",
            quality_value: 0.33,
            asset_scope: "yes",
            control_scope: "yes",
            is_current: true,
            period_coverage: "yes",
            traceable: true,
            attributable: true,
            review_note: "",
            evidence_ids: ["ev-1"],
            reviewed_at: "2026-10-04T10:00:00Z",
            reviewed_by_name: "Ana Auditora",
          },
        },
      },
    ],
    brechas_abiertas: [
      { id: "gap-1", gap_type: "B2", priority: "high", status: "open", control_id: "ctrl-1", asset_id: "asset-1" },
    ],
    regla_aprobada: { id: "rule-1", version: 1, status: "approved", approved_at: "2026-10-04T11:00:00Z" },
    severidad: {
      normative_severity: "high",
      severity_reason: "Exigencia regulatoria",
      severity_set_at: "2026-10-04T09:00:00Z",
      evidence_validity_days: 365,
    },
    revision: { is_modified: true, updated_at: "2026-10-04T09:00:00Z", sort_order: 0 },
    procedimientos_verificacion: [
      {
        referencia: "1.1.1.a",
        texto_original: "Examinar la configuración.",
        fuente: { pagina_pdf: 3 },
        metodos_verificacion: ["Examinar"],
        evidencias: ["Configuración"],
      },
    ],
    contenido_relacionado: [
      {
        tipo: "guidance",
        texto_original: "El MFA reduce el riesgo.",
        asociacion_inferida: true,
        referencia_asociada: "1.1.1",
        confianza_asociacion: 0.8,
        metodo_asociacion: "referencia",
        senales_asociacion: ["misma sección"],
        cantidad_fragmentos: 2,
        fuente: { pagina_pdf: 4 },
      },
      { tipo: "otro_tipo", texto_original: "Nota", asociacion_inferida: false },
    ],
    ...overrides,
  };
}

export function bareRequirement(id, reference, overrides = {}) {
  return requirement({
    id_requisito: id,
    identidad_normativa: { referencia: reference },
    obligaciones: [],
    texto_original: `${reference} Se debe mantener un inventario actualizado de los activos de información críticos de la entidad.`,
    gestion: undefined,
    asignaciones: [],
    evidencias: [],
    activos: [],
    controles: [],
    brechas_abiertas: [],
    regla_aprobada: null,
    severidad: {},
    revision: { is_modified: false },
    procedimientos_verificacion: [],
    contenido_relacionado: [],
    fuente: {},
    ...overrides,
  });
}

export function documentDetail(overrides = {}) {
  return {
    id: "doc-1",
    filename: "pci-dss-v4.pdf",
    status: "completed",
    profile: "pci_dss",
    period_year: 2026,
    created_at: "2026-10-01T09:00:00Z",
    completed_at: "2026-10-01T09:05:00Z",
    total_requirements: 2,
    minimum_confidence: 0.65,
    error_message: null,
    management: { pending: 1, in_review: 0, managed: 0, requires_action: 1, not_applicable: 0 },
    extraction: {
      requisitos: [requirement(), bareRequirement("REQ-2", "1.2.1")],
      contenido_documental_general: [
        {
          tipo: "definition",
          texto_original: "Definiciones del estándar.",
          fuente: { pagina_pdf: 1 },
          motivo_contenido_documental_general: "glosario",
        },
        { tipo: "note", texto_original: "Nota general.", fuente: {} },
      ],
      contenido_contextual_pendiente_revision: [{ texto_original: "Bloque" }],
    },
    ...overrides,
  };
}

export function documentSummary(doc = documentDetail()) {
  const { extraction, ...summary } = doc;
  return summary;
}

export function gapDetail(overrides = {}) {
  return {
    id: "gap-1",
    document_id: "doc-1",
    document_filename: "pci-dss-v4.pdf",
    period_year: 2026,
    requirement_id: "REQ-1",
    reference: "1.1.1",
    requirement_text: "La entidad debe implementar MFA.",
    normative_severity: "high",
    control_id: "ctrl-1",
    control_description: "Autenticación multifactor",
    asset_id: "asset-1",
    asset_code: "SRV-001",
    asset_name: "Servidor de pagos",
    asset_owner_area: "Tecnología",
    gap_type: "B2",
    status: "open",
    result: "non_compliant",
    resolved_at: null,
    resolution_reason: null,
    priority: {
      predicted: "high",
      final: null,
      effective: "high",
      confidence: 0.81,
      model_version: "1.2.0",
      algorithm: "XGBoost",
    },
    remediation_count: 1,
    next_due_date: "2026-12-31",
    assignees: "Lucía Operativa",
    evaluation: {
      result: "non_compliant",
      g: 1,
      rule_engine_version: "1.0.0",
      evaluated_at: "2026-10-05T10:00:00Z",
      gap_reasons: [{ code: "B2", label: "Control parcial", detail: "El control no cubre la VPN." }],
      input_snapshot: { rule: { version: 1, normative_severity: "high" }, control_assessment: { status: "partial" } },
      evidence_snapshot: {
        q: 0.33,
        files: [],
        assessment_files: [{ id: "ev-1" }],
        assessment: {
          quality_level: "minor_observations",
          is_current: true,
          asset_scope: "yes",
          control_scope: "yes",
          traceable: true,
          attributable: false,
        },
      },
    },
    prioritizations: [
      {
        id: "p-2",
        is_current: true,
        model_version: "1.2.0",
        algorithm: "XGBoost",
        predicted_priority: "high",
        confidence: 0.81,
        probabilities: { critical: 0.1, high: 0.81, medium: 0.07, low: 0.02 },
        baseline_score: 0.78,
        baseline_level: "high",
        final_priority: null,
        override_reason: null,
        reviewed_at: null,
        reviewed_by_name: null,
        created_at: "2026-10-05T10:00:00Z",
        features: { E: 1, C: 1, D: 1, O: 0.93, N: 0.75, Q: 0.33 },
        explanation: { top_factors: [{ feature: "E", text: "exposición muy alta (1.00)" }] },
      },
      {
        id: "p-1",
        is_current: false,
        model_version: "1.2.0",
        predicted_priority: "medium",
        final_priority: "high",
        override_reason: "Criterio del auditor",
        created_at: "2026-10-01T10:00:00Z",
      },
    ],
    remediations: [
      {
        id: "act-1",
        title: "Extender MFA a la VPN",
        description: "Incluir proveedores",
        status: "in_progress",
        assigned_to: 2,
        assigned_to_name: "Lucía Operativa",
        due_date: "2026-12-31",
        evidence_count: 1,
        verified_at: null,
      },
      {
        id: "act-0",
        title: "Relevar cuentas",
        description: "",
        status: "completed",
        assigned_to: null,
        assigned_to_name: null,
        due_date: null,
        evidence_count: 0,
        verified_at: "2026-10-06T10:00:00Z",
        verified_by_name: "Ana Auditora",
      },
    ],
    history: [
      {
        created_at: "2026-10-05T10:00:00Z",
        action: "gap_priority_overridden",
        user_name: "Ana Auditora",
        detail: { predicted_priority: "medium", final_priority: "high" },
      },
      {
        created_at: "2026-10-06T10:00:00Z",
        action: "remediation_progress",
        user_name: null,
        detail: { status: "in_progress" },
      },
    ],
    ...overrides,
  };
}

export function gapRow(overrides = {}) {
  const { evaluation, prioritizations, remediations, history, ...row } = gapDetail();
  return { ...row, ...overrides };
}

export function remediationAction(overrides = {}) {
  return {
    id: "act-1",
    title: "Extender MFA a la VPN",
    description: "Incluir proveedores",
    status: "in_progress",
    assigned_to: 2,
    assigned_to_name: "Lucía Operativa",
    due_date: "2026-01-31",
    is_overdue: true,
    evidence_count: 1,
    gap: {
      gap_type: "B2",
      requirement_id: "worker-defined_approach-1.1.1",
      reference: "1.1.1",
      asset_code: "SRV-001",
      priority: "high",
    },
    evidence: [
      {
        id: "rev-1",
        original_filename: "vpn.csv",
        size_bytes: 3 * 1024 * 1024,
        uploaded_by_name: "Lucía Operativa",
        created_at: "2026-10-07T10:00:00Z",
        description: "Cuentas VPN",
        sha256: "a".repeat(64),
      },
    ],
    updates: [
      {
        id: "u-1",
        status: "in_progress",
        comment: "Iniciado",
        author_name: "Lucía Operativa",
        created_at: "2026-10-06T10:00:00Z",
      },
      { id: "u-2", status: "otro", comment: "", author_name: null, created_at: "2026-10-06T11:00:00Z" },
    ],
    ...overrides,
  };
}

export const DASHBOARD = {
  requirements: { total: 10, pending: 4, in_review: 2, managed: 3, requires_action: 1 },
  gaps: {
    open_gaps: 5,
    critical_gaps: 1,
    high_gaps: 2,
    medium_gaps: 1,
    low_gaps: 1,
    in_treatment: 2,
    pending_human_review: 3,
    resolved: 4,
  },
  remediations: { open_actions: 3, in_review_actions: 1, overdue_actions: 1, completed_actions: 2 },
  gaps_by_type: { B2: 3, B7: 2 },
  top_gaps: [
    {
      id: "gap-1",
      priority: "high",
      confidence: 0.81,
      gap_type: "B2",
      document_filename: "pci-dss-v4.pdf",
      requirement_id: "REQ-1",
      asset_code: "SRV-001",
      asset_name: "Servidor",
      status: "open",
    },
    {
      id: "gap-2",
      priority: null,
      gap_type: "B7",
      document_filename: "pci-dss-v4.pdf",
      requirement_id: "REQ-2",
      asset_code: null,
      status: "in_treatment",
    },
  ],
  last_evaluation: { document_filename: "pci-dss-v4.pdf", completed_at: "2026-10-05T10:00:00Z" },
  models: { prioritization: { available: true, model_version: "1.2.0" } },
};

export const EVALUATION_RUN = {
  id: "run-1",
  document_id: "doc-1",
  status: "completed",
  rule_engine_version: "1.0.0",
  total_items: 3,
  total_gaps: 2,
  started_by_name: "Ana Auditora",
  started_at: "2026-10-05T10:00:00Z",
  completed_at: "2026-10-05T10:00:05Z",
  summary: { compliant: 1, non_compliant: 1, evidence_insufficient: 0, not_evaluable: 1, gap_types: { B2: 1, B7: 1 } },
  items: [
    {
      id: "i-1",
      reference: "1.1.1",
      requirement_id: "REQ-1",
      control_description: "MFA",
      asset_code: "SRV-001",
      result: "non_compliant",
      primary_gap_type: "B2",
      gap_reasons: [{ detail: "parcial" }, { detail: "otra" }],
      gap_id: "gap-1",
    },
    {
      id: "i-2",
      requirement_id: "REQ-2",
      control_description: null,
      asset_code: null,
      result: "not_evaluable",
      primary_gap_type: "B7",
      gap_reasons: [{ detail: "sin regla" }],
    },
    { id: "i-3", reference: "1.3", result: "compliant", primary_gap_type: null },
  ],
};

export function auditPage(total = 150) {
  return {
    total,
    available_actions: ["login", "evaluation_completed"],
    available_entity_types: ["session", "document"],
    items: [
      {
        id: 1,
        created_at: "2026-10-05T10:00:00Z",
        user_name: "Ana Auditora",
        username: "auditora",
        action: "login",
        entity_type: "session",
        entity_id: null,
        detail: {},
      },
      {
        id: 2,
        created_at: "2026-10-05T10:01:00Z",
        user_name: null,
        action: "evaluation_completed",
        entity_type: "document",
        entity_id: "doc-1",
        detail: { total_items: 3, nested: { a: 1 } },
      },
    ],
  };
}

export function organization(overrides = {}) {
  return {
    id: "org-1",
    name: "Banco de Prueba",
    slug: "banco-de-prueba",
    is_active: true,
    created_at: "2026-09-01T10:00:00Z",
    user_count: 4,
    active_admin_count: 1,
    administrators: [
      { id: 11, email: "admin@banco.com.ar", display_name: "Admin Banco", is_active: true, access_status: "active" },
      { id: 12, email: "nuevo@banco.com.ar", display_name: "Admin Nuevo", is_active: true, access_status: "invited" },
      { id: 13, email: "local@banco.com.ar", display_name: "Admin Local", is_active: true, access_status: "local" },
      { id: 14, email: "baja@banco.com.ar", display_name: "Admin Baja", is_active: false, access_status: "active" },
    ],
    ...overrides,
  };
}
