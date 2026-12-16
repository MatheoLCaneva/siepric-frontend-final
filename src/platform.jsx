import React, { useEffect, useMemo, useState } from "react";

import {
  createPlatformOrganization,
  fetchPlatformOrganizations,
  invitePlatformOrganizationAdmin,
  resendPlatformAdminInvitation,
  updatePlatformOrganization,
} from "./api";
import { CloseIcon, LogoutIcon } from "./icons";
import BrandLogo from "./Brand";

function fmtDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function PlatformButton({ children, variant = "primary", ...props }) {
  return (
    <button className={`button ${variant}`} {...props}>
      {children}
    </button>
  );
}

function PlatformBadge({ children, tone = "neutral" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function AccessBadge({ admin }) {
  if (!admin.is_active) return <PlatformBadge tone="muted">Desactivado</PlatformBadge>;
  if (admin.access_status === "invited") {
    return <PlatformBadge tone="info">Invitación pendiente</PlatformBadge>;
  }
  if (admin.access_status === "local") {
    return <PlatformBadge tone="muted">Acceso local</PlatformBadge>;
  }
  return <PlatformBadge tone="success">Activo</PlatformBadge>;
}

function ModalShell({ title, eyebrow, children, saving, onClose, onSubmit }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form className="modal platform-modal" onSubmit={onSubmit}>
        <div className="modal-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </div>
        {children}
      </form>
    </div>
  );
}

function CreateOrganizationModal({ onCreate, onClose }) {
  const [form, setForm] = useState({
    name: "",
    slug: "",
    admin_email: "",
    admin_display_name: "",
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function change(name, value) {
    setForm(current => {
      const next = { ...current, [name]: value };
      if (name === "name" && !slugTouched) next.slug = slugify(value);
      return next;
    });
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onCreate({ ...form, slug: slugify(form.slug) });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Nueva organización" saving={saving} onClose={onClose} onSubmit={submit}>
      <p className="modal-copy">Se crea la organización y le enviamos la invitación a su primer administrador.</p>
      {error && <div className="form-error">{error}</div>}
      <label>
        Nombre de la organización
        <input
          value={form.name}
          onChange={event => change("name", event.target.value)}
          placeholder="Banco de prueba"
          minLength="2"
          maxLength="140"
          required
        />
      </label>
      <label>
        Identificador interno
        <input
          value={form.slug}
          onChange={event => {
            setSlugTouched(true);
            change("slug", event.target.value);
          }}
          placeholder="banco-de-prueba"
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          minLength="2"
          maxLength="80"
          required
        />
      </label>
      <div className="platform-form-separator">Primer administrador de la entidad</div>
      <label>
        Nombre y apellido
        <input
          value={form.admin_display_name}
          onChange={event => change("admin_display_name", event.target.value)}
          placeholder="Responsable de cumplimiento"
          minLength="2"
          maxLength="120"
          required
        />
      </label>
      <label>
        Correo electrónico
        <input
          type="email"
          value={form.admin_email}
          onChange={event => change("admin_email", event.target.value)}
          placeholder="admin@entidad.com"
          maxLength="254"
          autoComplete="off"
          required
        />
      </label>
      <div className="modal-actions">
        <PlatformButton type="button" variant="secondary" onClick={onClose} disabled={saving}>
          Cancelar
        </PlatformButton>
        <PlatformButton type="submit" disabled={saving}>
          {saving ? "Creando…" : "Crear e invitar"}
        </PlatformButton>
      </div>
    </ModalShell>
  );
}

function InviteAdminModal({ organization, onInvite, onClose }) {
  const [form, setForm] = useState({ email: "", display_name: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onInvite(organization.id, form);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <ModalShell
      title="Invitar administrador"
      eyebrow={organization.name}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <p className="modal-copy">La persona va a recibir un correo con una contraseña temporal.</p>
      {error && <div className="form-error">{error}</div>}
      <label>
        Nombre y apellido
        <input
          value={form.display_name}
          onChange={event => setForm(current => ({ ...current, display_name: event.target.value }))}
          minLength="2"
          maxLength="120"
          required
        />
      </label>
      <label>
        Correo electrónico
        <input
          type="email"
          value={form.email}
          onChange={event => setForm(current => ({ ...current, email: event.target.value }))}
          maxLength="254"
          autoComplete="off"
          required
        />
      </label>
      <div className="modal-actions">
        <PlatformButton type="button" variant="secondary" onClick={onClose} disabled={saving}>
          Cancelar
        </PlatformButton>
        <PlatformButton type="submit" disabled={saving}>
          {saving ? "Enviando…" : "Enviar invitación"}
        </PlatformButton>
      </div>
    </ModalShell>
  );
}

function PlatformSidebar({ user, onLogout }) {
  return (
    <aside className="sidebar platform-sidebar">
      <div className="brand">
        <BrandLogo negative />
        <span className="brand-context">Administración</span>
      </div>
      <div className="sidebar-section-label">Plataforma</div>
      <button className="sidebar-nav active" type="button">
        Organizaciones
      </button>
      <div className="sidebar-spacer" />
      <div className="account">
        <div className="avatar">{user.display_name.slice(0, 1).toUpperCase()}</div>
        <div className="account-copy">
          <strong>{user.display_name}</strong>
          <span>Administrador SIEPRIC-F</span>
        </div>
        <button title="Cerrar sesión" onClick={onLogout}>
          <LogoutIcon />
        </button>
      </div>
    </aside>
  );
}

function OrganizationAdmins({ organization, busy, onResend }) {
  const administrators = organization.administrators || [];
  if (!administrators.length) return <span className="empty-value">Sin administrador</span>;
  return (
    <div className="organization-admins">
      {administrators.map(admin => (
        <div className="organization-admin" key={admin.id}>
          <div>
            <strong>{admin.display_name}</strong>
            <span>{admin.email}</span>
          </div>
          <AccessBadge admin={admin} />
          {admin.is_active && admin.access_status === "invited" ? (
            <button
              type="button"
              className="text-button"
              disabled={busy === `resend-${admin.id}`}
              onClick={() => onResend(organization, admin)}
            >
              Reenviar
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
        </div>
      ))}
    </div>
  );
}

export default function PlatformAdminApp({ user, onLogout }) {
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOrganization, setInviteOrganization] = useState(null);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    fetchPlatformOrganizations()
      .then(setOrganizations)
      .catch(err => showToast(err.message))
      .finally(() => setLoading(false));
  }, []);

  const metrics = useMemo(
    () => ({
      total: organizations.length,
      active: organizations.filter(item => item.is_active).length,
      users: organizations.reduce((total, item) => total + item.user_count, 0),
      pending: organizations.reduce(
        (total, item) => total + item.administrators.filter(admin => admin.access_status === "invited").length,
        0,
      ),
    }),
    [organizations],
  );

  function showToast(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 4000);
  }

  async function create(payload) {
    const organization = await createPlatformOrganization(payload);
    setOrganizations(current => [organization, ...current]);
    setCreateOpen(false);
    showToast(`Organización creada. Invitación enviada a ${payload.admin_email}.`);
  }

  async function invite(tenantId, payload) {
    const organization = await invitePlatformOrganizationAdmin(tenantId, payload);
    setOrganizations(current => current.map(item => (item.id === tenantId ? organization : item)));
    setInviteOrganization(null);
    showToast(`Invitación enviada a ${payload.email}.`);
  }

  async function toggle(organization) {
    const next = !organization.is_active;
    const action = next ? "activar" : "desactivar";
    if (!window.confirm(`¿Querés ${action} ${organization.name}?`)) return;
    setBusy(`toggle-${organization.id}`);
    try {
      const updated = await updatePlatformOrganization(organization.id, { is_active: next });
      setOrganizations(current => current.map(item => (item.id === updated.id ? updated : item)));
      showToast(`Organización ${next ? "activada" : "desactivada"}.`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusy("");
    }
  }

  async function resend(organization, admin) {
    setBusy(`resend-${admin.id}`);
    try {
      await resendPlatformAdminInvitation(organization.id, admin.id);
      showToast(`Invitación reenviada a ${admin.email}.`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="app-shell platform-shell">
      <PlatformSidebar user={user} onLogout={onLogout} />
      <main className="main platform-main">
        <header className="page-header">
          <div>
            <h1>Organizaciones</h1>
          </div>
          <PlatformButton type="button" onClick={() => setCreateOpen(true)}>
            Nueva organización
          </PlatformButton>
        </header>
        <div className="metrics platform-metrics">
          <div className="metric">
            <span>Organizaciones</span>
            <strong>{metrics.total}</strong>
          </div>
          <div className="metric">
            <span>Activas</span>
            <strong>{metrics.active}</strong>
          </div>
          <div className="metric">
            <span>Usuarios habilitados</span>
            <strong>{metrics.users}</strong>
          </div>
          <div className="metric">
            <span>Invitaciones pendientes</span>
            <strong>{metrics.pending}</strong>
          </div>
        </div>
        <div className="table-card platform-organizations-table">
          <table>
            <thead>
              <tr>
                <th>Organización</th>
                <th>Administradores</th>
                <th>Usuarios</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {organizations.map(organization => (
                <tr key={organization.id}>
                  <td>
                    <div className="organization-cell">
                      <strong>{organization.name}</strong>
                      <span>{organization.slug}</span>
                      <small>Creada {fmtDate(organization.created_at)}</small>
                    </div>
                  </td>
                  <td>
                    <OrganizationAdmins organization={organization} busy={busy} onResend={resend} />
                  </td>
                  <td>
                    <strong className="platform-number">{organization.user_count}</strong>
                  </td>
                  <td>
                    {organization.is_active ? (
                      <PlatformBadge tone="success">Activa</PlatformBadge>
                    ) : (
                      <PlatformBadge tone="muted">Desactivada</PlatformBadge>
                    )}
                  </td>
                  <td>
                    <div className="platform-row-actions">
                      <button
                        type="button"
                        className="text-button"
                        disabled={!organization.is_active}
                        onClick={() => setInviteOrganization(organization)}
                      >
                        Invitar admin
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy === `toggle-${organization.id}`}
                        onClick={() => toggle(organization)}
                      >
                        {organization.is_active ? "Desactivar" : "Activar"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <div className="no-results">Cargando organizaciones…</div>}
          {!loading && !organizations.length && (
            <div className="no-results">Todavía no hay organizaciones. Creá la primera desde este panel.</div>
          )}
        </div>
      </main>
      {createOpen && <CreateOrganizationModal onCreate={create} onClose={() => setCreateOpen(false)} />}
      {inviteOrganization && (
        <InviteAdminModal
          organization={inviteOrganization}
          onInvite={invite}
          onClose={() => setInviteOrganization(null)}
        />
      )}
      {toast && (
        <div className="toast">
          <span>{toast}</span>
          <button onClick={() => setToast("")}>×</button>
        </div>
      )}
    </div>
  );
}
