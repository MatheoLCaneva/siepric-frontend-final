import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import PlatformAdminApp from "../../src/platform";
import { organization, platformAdmin } from "../support/fixtures";
import { installFakeApi, reply } from "../support/fakeApi";

async function setup() {
  const api = installFakeApi({ me: platformAdmin });
  const onLogout = vi.fn();
  const user = userEvent.setup();
  render(<PlatformAdminApp user={platformAdmin} onLogout={onLogout} />);
  await screen.findByText("banco-de-prueba");
  return { api, onLogout, user };
}

const row = name => screen.getByText(name, { selector: "strong" }).closest("tr");

describe("portal de plataforma", () => {
  it("resume organizaciones, administradores e invitaciones", async () => {
    const { onLogout, user } = await setup();
    const metric = label => screen.getByText(label, { selector: ".metric span" }).nextSibling;
    expect(metric("Organizaciones")).toHaveTextContent("2");
    expect(screen.getByRole("img", { name: "SIEPRIC-F" })).toHaveAttribute(
      "src",
      expect.stringContaining("siepric-logo-negativo"),
    );
    expect(screen.getByText("Administrador SIEPRIC-F")).toBeInTheDocument();
    expect(metric("Activas")).toHaveTextContent("1");
    expect(metric("Usuarios habilitados")).toHaveTextContent("8");
    expect(metric("Invitaciones pendientes")).toHaveTextContent("1");

    const banco = row("Banco de Prueba");
    for (const label of ["Activo", "Invitación pendiente", "Acceso local", "Desactivado"]) {
      expect(within(banco).getByText(label)).toBeInTheDocument();
    }
    expect(within(row("Banco Inactivo")).getByText("Sin administrador")).toBeInTheDocument();
    expect(within(row("Banco Inactivo")).getByRole("button", { name: "Invitar admin" })).toBeDisabled();

    await user.click(screen.getByTitle("Cerrar sesión"));
    expect(onLogout).toHaveBeenCalled();
  });

  it("crea una organización con identificador derivado del nombre", async () => {
    const { api, user } = await setup();
    await user.click(screen.getByRole("button", { name: "Nueva organización" }));
    const form = screen.getByRole("heading", { name: "Nueva organización", level: 2 }).closest("form");

    await user.type(within(form).getByPlaceholderText("Banco de prueba"), "Banco Ñandú S.A.");
    expect(within(form).getByPlaceholderText("banco-de-prueba")).toHaveValue("banco-nandu-s-a");
    await user.type(within(form).getByPlaceholderText("Responsable de cumplimiento"), "Ana Admin");
    await user.type(within(form).getByPlaceholderText("admin@entidad.com"), "ana@nandu.com.ar");

    api.on("POST", /organizations$/, reply(409, { detail: "El email ya existe en Cognito." }));
    await user.click(within(form).getByRole("button", { name: "Crear e invitar" }));
    expect(await within(form).findByText("El email ya existe en Cognito.")).toBeInTheDocument();

    await user.clear(within(form).getByPlaceholderText("banco-de-prueba"));
    await user.type(within(form).getByPlaceholderText("banco-de-prueba"), "nandu-final");
    await user.type(within(form).getByPlaceholderText("Banco de prueba"), " Holding");
    expect(within(form).getByPlaceholderText("banco-de-prueba")).toHaveValue("nandu-final");
    api.on("POST", /organizations$/, ({ body }) =>
      reply(201, {
        id: "org-9",
        name: body.name,
        slug: body.slug,
        is_active: true,
        user_count: 1,
        administrators: [],
        created_at: null,
      }),
    );
    await user.click(within(form).getByRole("button", { name: "Crear e invitar" }));

    expect(await screen.findByText("Organización creada. Invitación enviada a ana@nandu.com.ar.")).toBeInTheDocument();
    expect(api.last("POST", /organizations$/).body.slug).toBe("nandu-final");
    expect(within(row("Banco Ñandú S.A. Holding")).getByText("Creada —")).toBeInTheDocument();
  });

  it("invita y reenvía invitaciones de administradores", async () => {
    const { api, user } = await setup();
    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Invitar admin" }));
    const form = screen.getByRole("heading", { name: "Invitar administrador", level: 2 }).closest("form");
    expect(within(form).getByText("Banco de Prueba")).toBeInTheDocument();

    const [name, email] = within(form).getAllByRole("textbox");
    await user.type(name, "Segundo Admin");
    await user.type(email, "segundo@banco.com.ar");
    api.on("POST", /admin-invitations$/, reply(503, { detail: "Cognito no pudo enviar la invitación." }));
    await user.click(within(form).getByRole("button", { name: "Enviar invitación" }));
    expect(await within(form).findByText("Cognito no pudo enviar la invitación.")).toBeInTheDocument();
    api.on("POST", /admin-invitations$/, reply(201, organization()));
    await user.click(within(form).getByRole("button", { name: "Enviar invitación" }));
    expect(await screen.findByText("Invitación enviada a segundo@banco.com.ar.")).toBeInTheDocument();

    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Reenviar" }));
    expect(await screen.findByText("Invitación reenviada a nuevo@banco.com.ar.")).toBeInTheDocument();
    expect(api.last("POST", /resend$/).path).toBe("/api/platform/organizations/org-1/admins/12/invitation/resend");
    api.on("POST", /resend$/, reply(409, { detail: "La identidad ya no existe en Cognito" }));
    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Reenviar" }));
    expect(await screen.findByText("La identidad ya no existe en Cognito")).toBeInTheDocument();
  });

  it("activa y desactiva organizaciones con confirmación", async () => {
    const { api, user } = await setup();
    const names = { "org-1": "Banco de Prueba", "org-2": "Banco Inactivo" };
    api.on("PATCH", /organizations\//, ({ path, body }) => {
      const id = path.split("/").pop();
      return organization({ id, name: names[id], ...body });
    });
    window.confirm.mockReturnValueOnce(false);
    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Desactivar" }));
    expect(api.count("PATCH", /organizations\//)).toBe(0);

    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Desactivar" }));
    expect(await screen.findByText("Organización desactivada.")).toBeInTheDocument();
    await user.click(within(row("Banco Inactivo")).getByRole("button", { name: "Activar" }));
    expect(await screen.findByText("Organización activada.")).toBeInTheDocument();

    api.on("PATCH", /organizations\//, reply(404, { detail: "Organización no encontrada" }));
    await user.click(within(row("Banco Inactivo")).getAllByRole("button").at(-1));
    expect(await screen.findByText("Organización no encontrada")).toBeInTheDocument();
    await user.click(within(screen.getByText("Organización no encontrada").closest(".toast")).getByRole("button"));
  });

  it("cierra los formularios con Cancelar, la cruz o el fondo", async () => {
    const { user } = await setup();
    await user.click(screen.getByRole("button", { name: "Nueva organización" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Nueva organización" }));
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    await user.click(within(row("Banco de Prueba")).getByRole("button", { name: "Invitar admin" }));
    await user.pointer({ keys: "[MouseLeft>]", target: document.querySelector(".modal-backdrop") });
    await waitFor(() => expect(document.querySelector(".modal-backdrop")).toBeNull());
  });

  it("informa errores de carga y la ausencia de organizaciones", async () => {
    const api = installFakeApi({ me: platformAdmin });
    api.on("GET", /organizations$/, reply(500, { detail: "No se pudieron cargar" }));
    const { unmount } = render(<PlatformAdminApp user={platformAdmin} onLogout={vi.fn()} />);
    expect(await screen.findByText("No se pudieron cargar")).toBeInTheDocument();
    unmount();
    api.on("GET", /organizations$/, []);
    render(<PlatformAdminApp user={platformAdmin} onLogout={vi.fn()} />);
    expect(await screen.findByText(/Todavía no hay organizaciones/)).toBeInTheDocument();
  });
});
