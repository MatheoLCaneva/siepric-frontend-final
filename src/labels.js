// Etiquetas legibles para los eventos que registra la auditoría.

export const ACTION_LABELS = {
  login: "Ingreso",
  sso_login: "Ingreso",
  logout: "Cierre de sesión",
  document_processing_started: "Procesamiento iniciado",
  document_processed: "Documento procesado",
  document_processing_attempt_failed: "Intento de procesamiento fallido",
  document_processing_failed: "Procesamiento fallido",
  document_reprocess_started: "Reprocesamiento iniciado",
  document_period_updated: "Ejercicio modificado",
  document_archived: "Documento archivado",
  document_deleted: "Documento eliminado",
  requirement_content_updated: "Requisito corregido",
  requirements_reordered: "Requisitos reordenados",
  requirement_management_updated: "Gestión actualizada",
  requirement_assignments_updated: "Responsables asignados",
  requirement_response_updated: "Respuesta registrada",
  requirement_severity_set: "Severidad definida",
  requirement_controls_updated: "Controles actualizados",
  requirement_assets_updated: "Activos vinculados",
  requirement_evidence_uploaded: "Evidencia cargada",
  requirement_evidence_reviewed: "Evidencia revisada",
  evidence_assessed: "Evidencia evaluada",
  control_assessed: "Control relevado",
  assets_csv_imported: "Inventario importado",
  evaluation_rule_approved: "Regla aprobada",
  evaluation_started: "Evaluación iniciada",
  evaluation_completed: "Evaluación completada",
  gap_created: "Brecha detectada",
  gap_prioritized: "Brecha priorizada",
  gap_priority_confirmed: "Prioridad confirmada",
  gap_priority_overridden: "Prioridad modificada",
  gap_resolved: "Brecha resuelta",
  remediation_created: "Acción correctiva creada",
  remediation_updated: "Avance registrado",
  remediation_progress: "Avance registrado",
  remediation_evidence_uploaded: "Evidencia de remediación cargada",
  remediation_verified: "Remediación verificada",
  user_created: "Usuario creado",
  user_invited: "Usuario invitado",
  user_invitation_resent: "Invitación reenviada",
  user_updated: "Usuario modificado",
  user_deleted: "Cuenta eliminada",
  user_membership_removed: "Usuario desvinculado",
};

export const ENTITY_LABELS = {
  session: "Sesión",
  document: "Documento",
  requirement: "Requisito",
  evidence: "Evidencia",
  asset_inventory: "Inventario de activos",
  evaluation_run: "Evaluación",
  gap: "Brecha",
  remediation: "Remediación",
  user: "Usuario",
  tenant: "Organización",
  control: "Control",
};

function humanize(code) {
  const text = String(code || "")
    .replaceAll("_", " ")
    .trim();
  return text ? text[0].toUpperCase() + text.slice(1) : "—";
}

export function actionLabel(code) {
  return ACTION_LABELS[code] || humanize(code);
}

export function entityLabel(code) {
  return ENTITY_LABELS[code] || humanize(code);
}
