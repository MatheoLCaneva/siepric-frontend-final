import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../src/main";
import {
  auditor,
  bareRequirement,
  documentDetail,
  documentSummary,
  operative,
  platformAdmin,
} from "../support/fixtures";
import { installFakeApi, reply } from "../support/fakeApi";

function stubLocation(path = "/", search = "") {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, pathname: path, search, assign });
  return assign;
}

async function renderApp(options) {
  const api = installFakeApi(options);
  const user = userEvent.setup();
  render(<App />);
  return { api, user };
}

async function openDocument() {
  const context = await renderApp();
  await screen.findByRole("heading", { name: "pci-dss-v4.pdf" });
  return context;
}

describe("ingreso", () => {
  it("muestra el ingreso con el motivo del rechazo y redirige al SSO", async () => {
    const assign = stubLocation("/", "?auth_error=sin_membresia");
    const { user } = await renderApp({ me: null });

    expect(await screen.findByText(/todavía no fue habilitada/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("button", { name: "Redirigiendo…" })).toBeDisabled();
    expect(assign).toHaveBeenCalledWith("/api/auth/sso/login?return_to=%2F&portal=tenant");
  });

  it("usa el portal de plataforma cuando se entra por /admin", async () => {
    const assign = stubLocation("/admin", "?auth_error=codigo_desconocido");
    const { user } = await renderApp({ me: null });

    expect(await screen.findByRole("heading", { name: "Administración" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "SIEPRIC-F" })).toHaveAttribute(
      "src",
      expect.stringContaining("siepric-logo-descriptor"),
    );
    expect(screen.getByText("No pudimos completar el ingreso.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(assign).toHaveBeenCalledWith(expect.stringContaining("portal=platform"));
  });

  it("abre el portal de plataforma para administradores", async () => {
    await renderApp({ me: platformAdmin });
    expect(await screen.findByRole("heading", { name: "Organizaciones" })).toBeInTheDocument();
  });

  it("vuelve al ingreso si la sesión venció", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/documents$/, reply(401, { detail: "Sesión inválida" }));
    render(<App />);
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeInTheDocument();
  });

  it("cierra la sesión y redirige al logout de Cognito", async () => {
    const assign = stubLocation();
    const { api, user } = await openDocument();
    api.on("POST", /logout$/, { logout_url: "https://auth.siepric.com.ar/logout" });

    await user.click(screen.getByTitle("Cerrar sesión"));

    expect(await screen.findByRole("button", { name: "Continuar" })).toBeInTheDocument();
    expect(assign).toHaveBeenCalledWith("https://auth.siepric.com.ar/logout");
  });

  it("descarta la sesión local aunque el logout falle", async () => {
    const { api, user } = await openDocument();
    api.on("POST", /logout$/, reply(500, { detail: "caído" }));
    await user.click(screen.getByTitle("Cerrar sesión"));
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeInTheDocument();
  });
});

describe("documento y requisitos", () => {
  it("presenta métricas, filtros y orden de los requisitos", async () => {
    const { api, user } = await openDocument();

    expect(screen.getByText("Brechas abiertas").nextSibling).toHaveTextContent("1");
    expect(screen.queryByText(/bloque contextual pendiente/)).not.toBeInTheDocument();
    expect(screen.getByText("2 de 2")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Buscar referencia o contenido…"), "inventario");
    expect(screen.getByText("1 de 2")).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText("Buscar referencia o contenido…"));

    const [statusFilter, assignmentFilter] = screen.getAllByRole("combobox").slice(-2);
    await user.selectOptions(statusFilter, "requiere_accion");
    expect(screen.getByText("1 de 2")).toBeInTheDocument();
    await user.selectOptions(statusFilter, "todos");
    for (const [value, visible] of [
      ["asignados", 1],
      ["sin_asignar", 1],
      ["con_evidencia", 1],
      ["user:2", 1],
      ["todos", 2],
    ]) {
      await user.selectOptions(assignmentFilter, value);
      expect(screen.getByText(`${visible} de 2`)).toBeInTheDocument();
    }
    await user.selectOptions(statusFilter, "no_aplica");
    expect(screen.getByText("No hay requisitos que coincidan con el filtro.")).toBeInTheDocument();
    await user.selectOptions(statusFilter, "todos");

    await user.click(screen.getAllByTitle("Bajar requisito")[0]);
    await waitFor(() => expect(api.last("PUT", /order$/).body).toEqual({ requirement_ids: ["REQ-2", "REQ-1"] }));
    expect(await screen.findByText("Orden de requisitos actualizado.")).toBeInTheDocument();

    api.on("PUT", /order$/, reply(422, { detail: "Orden inválido" }));
    await user.click(screen.getAllByTitle("Subir requisito")[1]);
    expect(await screen.findByText("Orden inválido")).toBeInTheDocument();
  });

  it("abre el detalle del requisito y guarda su gestión", async () => {
    const { api, user } = await openDocument();
    await user.click(screen.getByText("Implementar autenticación multifactor"));

    const drawer = screen.getByRole("heading", { name: "1.1.1", level: 2 }).closest("aside");
    expect(within(drawer).getByText("1 obligación")).toBeInTheDocument();
    expect(within(drawer).queryByText("Confianza")).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: "Abrir origen en PDF ↗" }));
    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith("blob:siepric/archivo#page=3", "_blank", "noopener,noreferrer"),
    );

    await user.selectOptions(within(drawer).getAllByRole("combobox")[0], "gestionado");
    await user.clear(within(drawer).getByPlaceholderText(/Comentario breve/));
    await user.type(within(drawer).getByPlaceholderText(/Comentario breve/), "Verificado");
    await user.click(within(drawer).getByRole("button", { name: "Guardar gestión" }));
    await waitFor(() =>
      expect(api.last("PATCH", /management$/).body).toEqual({ status: "gestionado", note: "Verificado" }),
    );
    expect(await screen.findByText("Gestión del requisito actualizada.")).toBeInTheDocument();

    api.on("PATCH", /management$/, reply(404, { detail: "Requisito no encontrado" }));
    await user.click(within(drawer).getByRole("button", { name: "Guardar gestión" }));
    expect(await screen.findByText("Requisito no encontrado")).toBeInTheDocument();

    for (const [tab, text] of [
      [/^Responsables/, "Asignar responsables operativos"],
      [/^Evidencias/, "Adjuntar evidencia"],
      [/^Activos/, "Activos alcanzados por el requisito"],
      [/^Controles y evaluación/, "Regla de evaluación"],
      [/^Testing/, "Examinar la configuración."],
      [/^Contexto/, "El MFA reduce el riesgo."],
      [/^Editar/, "Corrección del auditor"],
    ]) {
      await user.click(within(drawer).getByRole("button", { name: tab }));
      expect(await within(drawer).findByText(text)).toBeInTheDocument();
    }
    await user.click(within(drawer).getByRole("button", { name: /^Testing/ }));
    await user.click(within(drawer).getByRole("button", { name: "Ver origen en PDF ↗" }));
    await user.click(within(drawer).getByRole("button", { name: /^Contexto/ }));
    expect(within(drawer).queryByText(/Asociación (explícita|inferida)/)).not.toBeInTheDocument();
    expect(within(drawer).queryByText("Trazabilidad de asociación")).not.toBeInTheDocument();
    expect(within(drawer).getByText("otro tipo")).toBeInTheDocument();
    await user.click(within(drawer).getAllByRole("button", { name: "Ver origen en PDF ↗" })[0]);

    await user.click(within(drawer).getAllByRole("button")[0]);
    expect(screen.queryByRole("heading", { name: "1.1.1", level: 2 })).not.toBeInTheDocument();
  });

  it("muestra requisitos sin estructura y cierra el detalle al hacer clic afuera", async () => {
    const { user } = await openDocument();
    await user.click(screen.getByText(/1\.2\.1 Se debe mantener/, { selector: "span" }));
    const drawer = screen.getByRole("heading", { name: "1.2.1", level: 2 }).closest("aside");
    expect(within(drawer).getByText("No se identificaron obligaciones.")).toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: /^Testing/ }));
    expect(within(drawer).getByText("No hay procedimientos de prueba vinculados.")).toBeInTheDocument();
    await user.click(within(drawer).getByRole("button", { name: /^Contexto/ }));
    expect(within(drawer).getByText("No hay contenido contextual vinculado.")).toBeInTheDocument();

    const backdrop = drawer.parentElement;
    await user.pointer({ keys: "[MouseLeft>]", target: backdrop });
    expect(screen.queryByRole("heading", { name: "1.2.1", level: 2 })).not.toBeInTheDocument();
  });

  it("navega las pestañas de revisión, contenido general y evaluación", async () => {
    const { user } = await openDocument();

    await user.click(screen.getByRole("button", { name: /Pendientes de revisión/ }));
    expect(screen.getByText("1 sin revisar")).toBeInTheDocument();
    await user.click(screen.getByText("mfa.pdf"));
    expect(screen.getByRole("heading", { name: "1.1.1", level: 2 })).toBeInTheDocument();
    await user.click(
      screen.getByRole("heading", { name: "1.1.1", level: 2 }).closest("header").querySelector("button"),
    );

    await user.click(screen.getByRole("button", { name: /Contenido general/ }));
    expect(screen.getByText("Definiciones del estándar.")).toBeInTheDocument();
    expect(screen.queryByText("glosario")).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Ver PDF ↗" })[0]);

    await user.click(screen.getByRole("button", { name: /^Evaluación/ }));
    expect(await screen.findByText("Evaluación de cumplimiento")).toBeInTheDocument();
  });

  it("informa estados vacíos de revisión y contenido general", async () => {
    const api = installFakeApi();
    api.on(
      "GET",
      /^\/api\/documents\/[^/]+$/,
      documentDetail({
        extraction: { requisitos: [bareRequirement("REQ-9", "9.9")] },
        management: undefined,
        total_requirements: 1,
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("heading", { name: "pci-dss-v4.pdf" });
    await user.click(screen.getByRole("button", { name: /Pendientes de revisión/ }));
    expect(screen.getByText("No hay evidencia esperando revisión.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Contenido general/ }));
    expect(screen.getByText("No se identificó contenido documental general.")).toBeInTheDocument();
  });

  it("cambia el ejercicio del documento", async () => {
    const { api, user } = await openDocument();
    const periodSelect = () => document.querySelector(".period-select");
    await user.click(screen.getByTitle("Cambiar el ejercicio"));
    await user.selectOptions(periodSelect(), "2025");
    await waitFor(() => expect(api.last("PATCH", /period$/).body).toEqual({ period_year: 2025 }));
    expect(await screen.findByText("El documento pasó al ejercicio 2025.")).toBeInTheDocument();

    await user.click(screen.getByTitle("Cambiar el ejercicio"));
    await user.selectOptions(periodSelect(), "2026");
    expect(api.count("PATCH", /period$/)).toBe(1);

    api.on("PATCH", /period$/, reply(422, { detail: "Ejercicio inválido" }));
    await user.click(screen.getByTitle("Cambiar el ejercicio"));
    await user.selectOptions(periodSelect(), "2027");
    expect(await screen.findByText("Ejercicio inválido")).toBeInTheDocument();
    act(() => periodSelect().blur());
    expect(periodSelect()).toBeNull();
  });
});

describe("procesamiento de documentos", () => {
  it("sube un PDF y sigue el procesamiento hasta completarse", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { api, user } = await openDocument();
    let polls = 0;
    api.on("GET", /processing-jobs/, () =>
      ++polls < 2 ? { id: "job-1", status: "running" } : { id: "job-1", status: "completed" },
    );

    await user.selectOptions(screen.getByLabelText("Ejercicio"), String(new Date().getFullYear() - 1));
    const input = document.querySelector('input[type="file"][accept^="application/pdf"]');
    await user.upload(input, new File(["%PDF"], "norma-nueva.pdf", { type: "application/pdf" }));

    expect(await screen.findByText('"norma-nueva.pdf" se está procesando en segundo plano.')).toBeInTheDocument();
    expect(api.last("POST", /process$/).body.get("period_year")).toBe(String(new Date().getFullYear() - 1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(await screen.findByText('"pci-dss-v4.pdf" quedó listo: 2 requisitos.')).toBeInTheDocument();
  });

  it("reintenta el seguimiento ante errores transitorios y reporta el fallo final", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { api, user } = await openDocument();
    let polls = 0;
    api.on("GET", /processing-jobs/, () =>
      ++polls === 1
        ? reply(503, { detail: "temporal" })
        : { id: "job-1", status: "failed", error_message: "PDF dañado" },
    );

    await user.upload(
      document.querySelector('input[type="file"]'),
      new File(["x"], "roto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(await screen.findByText("PDF dañado")).toBeInTheDocument();
  });

  it("informa errores de carga y de seguimiento", async () => {
    const { api, user } = await openDocument();
    api.on("POST", /process$/, reply(415, { detail: "Solo se aceptan archivos PDF" }));
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Solo se aceptan archivos PDF")).toBeInTheDocument();

    api.on("POST", /process$/, reply(202, { id: "job-9", document_id: "doc-1" }));
    api.on("GET", /processing-jobs/, reply(401, { detail: "vencida" }));
    await user.upload(input, new File(["x"], "b.pdf", { type: "application/pdf" }));
    expect(await screen.findByRole("button", { name: "Continuar" })).toBeInTheDocument();
  });

  it("retoma el seguimiento de documentos que quedaron procesando", async () => {
    const api = installFakeApi();
    const processing = documentDetail({ status: "processing", latest_job: { id: "job-7", status: "running" } });
    api.on("GET", /^\/api\/documents$/, [documentSummary(processing)]);
    api.on("GET", /^\/api\/documents\/[^/]+$/, processing);
    api.on("GET", /processing-jobs/, { id: "job-7", status: "failed" });
    render(<App />);

    expect(await screen.findByText(/Estamos extrayendo los requisitos/)).toBeInTheDocument();
    expect(await screen.findByText('No pudimos procesar "pci-dss-v4.pdf".')).toBeInTheDocument();
    expect(api.count("GET", /processing-jobs\/job-7/)).toBe(1);
  });

  it("ofrece reprocesar o eliminar un documento con errores", async () => {
    const api = installFakeApi();
    const failed = documentDetail({ status: "failed", error_message: null });
    api.on("GET", /^\/api\/documents$/, [documentSummary(failed)]);
    api.on("GET", /^\/api\/documents\/[^/]+$/, failed);
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/No pudimos procesar este documento/)).toBeInTheDocument();
    expect(screen.getByText("No se pudo procesar")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Reprocesar/ }));
    await waitFor(() => expect(api.count("POST", /reprocess$/)).toBe(1));
    expect(await screen.findByText('"pci-dss-v4.pdf" quedó listo: 2 requisitos.')).toBeInTheDocument();
  });

  it("muestra el aviso del último reproceso fallido", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/documents\/[^/]+$/, documentDetail({ error_message: "Timeout del worker." }));
    render(<App />);
    expect(await screen.findByText(/El último reprocesamiento falló: Timeout del worker\./)).toBeInTheDocument();
  });

  it("reprocesa, archiva y elimina con confirmación", async () => {
    const { api, user } = await openDocument();

    window.confirm.mockReturnValueOnce(false);
    await user.click(screen.getByTitle(/Reprocesar documento/));
    expect(api.count("POST", /reprocess$/)).toBe(0);
    await user.click(screen.getByTitle(/Reprocesar documento/));
    expect(await screen.findByText('"pci-dss-v4.pdf" quedó listo: 2 requisitos.')).toBeInTheDocument();
    api.on("POST", /reprocess$/, reply(409, { detail: "Ya hay un procesamiento en curso" }));
    await user.click(screen.getByTitle(/Reprocesar documento/));
    expect(await screen.findByText("Ya hay un procesamiento en curso")).toBeInTheDocument();

    window.confirm.mockReturnValueOnce(false);
    await user.click(screen.getByTitle(/Archivar documento/));
    expect(api.count("POST", /archive$/)).toBe(0);
    await user.click(screen.getByTitle(/Archivar documento/));
    expect(await screen.findByText("Documento archivado.")).toBeInTheDocument();
    api.on("POST", /archive$/, reply(404, { detail: "Documento no encontrado" }));
    await user.click(screen.getByTitle(/Archivar documento/));
    expect(await screen.findByText("Documento no encontrado")).toBeInTheDocument();

    await user.click(screen.getByTitle("Eliminar documento"));
    expect(await screen.findByText("Documento eliminado.")).toBeInTheDocument();
  });

  it("propone archivar cuando el documento ya fue evaluado", async () => {
    const { api, user } = await openDocument();
    api.on("DELETE", /documents\//, reply(409, { detail: "Tiene evaluaciones" }));

    await user.click(screen.getByTitle("Eliminar documento"));
    expect(await screen.findByText("Documento archivado.")).toBeInTheDocument();
    expect(window.confirm).toHaveBeenLastCalledWith("Tiene evaluaciones\n\n¿Archivarlo ahora?");

    window.confirm.mockReturnValueOnce(true).mockReturnValueOnce(false);
    await user.click(screen.getByTitle("Eliminar documento"));
    expect(await screen.findByText("Tiene evaluaciones")).toBeInTheDocument();
  });

  it("muestra el estado vacío cuando no hay documentos", async () => {
    const api = installFakeApi();
    api.on("GET", /^\/api\/documents$/, []);
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("Todavía no hay documentos")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay documentos.")).toBeInTheDocument();
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    await user.click(screen.getByRole("button", { name: "Procesar un documento" }));
    expect(click).toHaveBeenCalled();
  });
});

describe("navegación y usuarios", () => {
  it("recorre las secciones del menú lateral", async () => {
    const { user } = await openDocument();
    const nav = [
      ["Tablero", "Tablero de cumplimiento"],
      ["Brechas", "Brechas de cumplimiento"],
      ["Remediaciones", "Remediaciones"],
      ["Activos", "Activos de la entidad"],
      ["Auditoría", "Auditoría"],
      ["Usuarios", "Usuarios"],
    ];
    for (const [button, heading] of nav) {
      await user.click(screen.getByRole("button", { name: button }));
      expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeInTheDocument();
    }
    await user.click(screen.getByText("pci-dss-v4.pdf", { selector: "strong" }));
    expect(await screen.findByRole("heading", { name: "pci-dss-v4.pdf" })).toBeInTheDocument();
  });

  it("abre una brecha desde el tablero", async () => {
    const { user } = await openDocument();
    await user.click(screen.getByRole("button", { name: "Tablero" }));
    await user.click(await screen.findByText("REQ-1"));
    expect(await screen.findByRole("button", { name: "Origen y evaluación" })).toBeInTheDocument();
  });

  it("limita el menú del usuario operativo", async () => {
    await renderApp({ me: operative });
    await screen.findByRole("heading", { name: "pci-dss-v4.pdf" });
    expect(screen.queryByRole("button", { name: "Usuarios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Procesar documento/ })).not.toBeInTheDocument();
    expect(screen.getByText("Ejercicio 2026")).toBeInTheDocument();
  });

  it("administra usuarios e invitaciones", async () => {
    const { api, user } = await openDocument();
    await user.click(screen.getByRole("button", { name: "Usuarios" }));
    const row = (await screen.findByText("operativo@banco.com.ar")).closest("tr");

    expect(
      within(screen.getByText("auditora@banco.com.ar").closest("tr")).getByText("Sesión actual"),
    ).toBeInTheDocument();
    expect(within(row).getByText("Invitación pendiente")).toBeInTheDocument();
    expect(within(screen.getByText("baja@banco.com.ar").closest("tr")).getByText("Desactivado")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Reenviar" }));
    expect(await screen.findByText("Invitación reenviada a operativo@banco.com.ar.")).toBeInTheDocument();
    api.on("POST", /invitation\/resend$/, reply(409, { detail: "Ya aceptó la invitación" }));
    await user.click(within(row).getByRole("button", { name: "Reenviar" }));
    expect(await screen.findByText("Ya aceptó la invitación")).toBeInTheDocument();

    await user.selectOptions(within(row).getByRole("combobox"), "auditor");
    await waitFor(() => expect(api.last("PATCH", /users\/2$/).body).toEqual({ role: "auditor" }));
    expect(await screen.findByText("Usuario actualizado.")).toBeInTheDocument();
    api.on("PATCH", /users\/\d+$/, reply(409, { detail: "Debe quedar un auditor" }));
    await user.click(
      within(screen.getByText("baja@banco.com.ar").closest("tr")).getByRole("button", { name: "Activar" }),
    );
    expect(await screen.findByText("Debe quedar un auditor")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Invitar usuario" }));
    const dialog = screen.getByRole("heading", { name: "Invitar usuario", level: 2 }).closest("form");
    await user.type(within(dialog).getByPlaceholderText("persona@entidad.com"), "nueva@banco.com.ar");
    await user.type(within(dialog).getByPlaceholderText("Nombre y apellido"), "Nueva Persona");
    await user.selectOptions(within(dialog).getByRole("combobox"), "auditor");
    api.on("POST", /users\/invitations$/, reply(409, { detail: "Ese email ya existe en Cognito." }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    expect(await within(dialog).findByText("Ese email ya existe en Cognito.")).toBeInTheDocument();

    api.on("POST", /users\/invitations$/, ({ body }) =>
      reply(201, {
        id: 4,
        username: body.email,
        display_name: body.display_name,
        role: body.role,
        is_active: true,
        access_status: "invited",
      }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    expect(await screen.findByText("Invitación enviada a nueva@banco.com.ar.")).toBeInTheDocument();
    expect(screen.getByText("Nueva Persona")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Invitar usuario" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Invitar usuario" }));
    const backdrop = screen.getByRole("heading", { name: "Invitar usuario", level: 2 }).closest(".modal-backdrop");
    await user.pointer({ keys: "[MouseLeft>]", target: backdrop });
    expect(screen.queryByRole("heading", { name: "Invitar usuario", level: 2 })).not.toBeInTheDocument();
  });

  it("elimina cuentas con confirmación e informa el alcance", async () => {
    const { api, user } = await openDocument();
    await user.click(screen.getByRole("button", { name: "Usuarios" }));
    const row = (await screen.findByText("operativo@banco.com.ar")).closest("tr");
    expect(
      within(screen.getByText("auditora@banco.com.ar").closest("tr")).queryByRole("button", { name: "Eliminar" }),
    ).not.toBeInTheDocument();

    window.confirm.mockReturnValueOnce(false);
    await user.click(within(row).getByRole("button", { name: "Eliminar" }));
    expect(api.count("DELETE", /users\/2$/)).toBe(0);

    api.on("DELETE", /users\/2$/, reply(409, { detail: "La entidad debe conservar al menos un administrador activo" }));
    await user.click(within(row).getByRole("button", { name: "Eliminar" }));
    expect(await screen.findByText("La entidad debe conservar al menos un administrador activo")).toBeInTheDocument();

    api.on("DELETE", /users\/2$/, reply(200, { user_id: 2, mode: "account_deleted", provider_synced: true }));
    await user.click(within(row).getByRole("button", { name: "Eliminar" }));
    expect(await screen.findByText("Cuenta eliminada.")).toBeInTheDocument();
    expect(screen.queryByText("operativo@banco.com.ar")).not.toBeInTheDocument();

    const other = screen.getByText("baja@banco.com.ar").closest("tr");
    api.on("DELETE", /users\/\d+$/, reply(200, { user_id: 3, mode: "membership_removed", provider_synced: false }));
    await user.click(within(other).getByRole("button", { name: "Eliminar" }));
    expect(
      await screen.findByText(/fue desvinculado de esta entidad\. No se pudo completar la baja en el proveedor/),
    ).toBeInTheDocument();
    expect(screen.queryByText("baja@banco.com.ar")).not.toBeInTheDocument();
  });

  it("informa si no se pueden cargar los usuarios y cierra avisos", async () => {
    const { api, user } = await openDocument();
    api.on("GET", /^\/api\/users$/, reply(500, { detail: "Error al listar" }));
    await user.click(screen.getByRole("button", { name: "Usuarios" }));
    const toast = await screen.findByText("Error al listar");
    await user.click(within(toast.closest(".toast")).getByRole("button"));
    expect(screen.queryByText("Error al listar")).not.toBeInTheDocument();
  });

  it("informa si falla la apertura de un documento", async () => {
    const { api, user } = await openDocument();
    api.on("GET", /^\/api\/documents\/[^/]+$/, reply(404, { detail: "Documento no encontrado" }));
    await user.click(screen.getByText("pci-dss-v4.pdf", { selector: "strong" }));
    expect(await screen.findByText("Documento no encontrado")).toBeInTheDocument();
  });

  it("informa errores al listar documentos", async () => {
    const api = installFakeApi({ me: auditor });
    api.on("GET", /^\/api\/documents$/, reply(500, { detail: "Base no disponible" }));
    render(<App />);
    expect(await screen.findByText("Base no disponible")).toBeInTheDocument();
  });
});
