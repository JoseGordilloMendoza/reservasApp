import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PanelResource, PanelService } from "../../lib/panelTypes";
import { PANEL_BUSINESS, page, renderApp, signedInRoutes } from "../../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = "/panel/ajustes/servicios";

const SPACES: PanelResource[] = [
  { id: 1, name: "Cancha 1", is_active: true, position: 0 },
  { id: 2, name: "Cancha 2", is_active: true, position: 1 },
  { id: 3, name: "Cancha vieja", is_active: false, position: 2 },
];

const service = (overrides: Partial<PanelService> = {}): PanelService => ({
  id: 11,
  resource: { id: 1, name: "Cancha 1" },
  name: "Alquiler 1 hora",
  duration_minutes: 60,
  reference_price: "60.00",
  is_active: true,
  ...overrides,
});

function open(services: PanelService[], extra: Parameters<typeof signedInRoutes>[0] = {}, spaces = SPACES) {
  return signedInRoutes({
    "GET /panel/services/": { status: 200, body: page(services) },
    "GET /panel/resources/": { status: 200, body: page(spaces) },
    ...extra,
  });
}

const row = async (name: string) => within((await screen.findByText(name)).closest("li")!);

describe("the services", () => {
  it("lists them with space, duration and price", async () => {
    open([service(), service({ id: 12, name: "Media hora", duration_minutes: 30, reference_price: null })]);
    renderApp(PATH);

    expect(await screen.findByText("Cancha 1 · 60 min · S/ 60")).toBeInTheDocument();
    expect(screen.getByText("Cancha 1 · 30 min")).toBeInTheDocument();
  });

  it("marks the inactive ones with a word", async () => {
    open([service({ is_active: false })]);
    renderApp(PATH);

    expect(await screen.findByText("Inactivo")).toBeInTheDocument();
  });

  it("invites to add the first one", async () => {
    open([]);
    renderApp(PATH);

    expect(await screen.findByText(/Todavía no tienes servicios/)).toBeInTheDocument();
  });
});

describe("adding a service", () => {
  it("starts from the duration the business type suggests", async () => {
    open([], {}, SPACES);
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));

    expect(screen.getByLabelText("Duración (minutos)")).toHaveValue(String(PANEL_BUSINESS.suggested_service_duration_minutes));
  });

  it("creates it in the chosen space", async () => {
    const api = open([], { "POST /panel/services/": { status: 201, body: service({ id: 20 }) } });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await screen.findByRole("option", { name: "Cancha 2" });
    await user.selectOptions(screen.getByLabelText("Espacio"), "Cancha 2");
    await user.type(screen.getByLabelText("Nombre"), "Alquiler 2 horas");
    const duration = screen.getByLabelText("Duración (minutos)");
    await user.clear(duration);
    await user.type(duration, "120");
    await user.type(screen.getByLabelText("Precio (S/)"), "110,50");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    await waitFor(() => {
      expect(api.calls.find((call) => call.method === "POST")?.body).toEqual({
        resource_id: 2,
        name: "Alquiler 2 horas",
        kind: "fixed",
        duration_minutes: 120,
        reference_price: "110.50",
        description: "",
        includes: "",
      });
    });
    expect(await screen.findByRole("button", { name: "Nuevo servicio" })).toBeInTheDocument();
  });

  it("does not offer inactive spaces", async () => {
    open([]);
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await screen.findByRole("option", { name: "Cancha 2" });

    expect(screen.queryByRole("option", { name: "Cancha vieja" })).not.toBeInTheDocument();
  });

  it("picks the only space by itself", async () => {
    open([], {}, [SPACES[0]!]);
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));

    // Whether the spaces arrived before or after the form opened, the only one is chosen.
    await waitFor(() => expect(screen.getByLabelText("Espacio")).toHaveValue("1"));
  });

  it("points at every field that is wrong, without calling the server", async () => {
    const api = open([]);
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    const duration = screen.getByLabelText("Duración (minutos)");
    await user.clear(duration);
    await user.type(duration, "2");
    await user.type(screen.getByLabelText("Precio (S/)"), "mucho");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(await screen.findByText("Elige el espacio.")).toBeInTheDocument();
    expect(screen.getByText("Escribe el nombre del servicio.")).toBeInTheDocument();
    expect(screen.getByText(/entre 5 y 1440/)).toBeInTheDocument();
    expect(screen.getByText(/precio en soles/)).toBeInTheDocument();
    expect(api.calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("puts the server's complaint under its field", async () => {
    open([], { "POST /panel/services/": { status: 400, body: { name: ["Ya existe un servicio con ese nombre."] } } });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await screen.findByRole("option", { name: "Cancha 2" });
    await user.selectOptions(screen.getByLabelText("Espacio"), "Cancha 1");
    await user.type(screen.getByLabelText("Nombre"), "Alquiler 1 hora");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(await screen.findByText("Ya existe un servicio con ese nombre.")).toBeInTheDocument();
  });
});

describe("the same service in other spaces (D143)", () => {
  it("is created in all of them with one form", async () => {
    const api = open([service({ id: 30, name: "Corte", resource: { id: 2, name: "Cancha 2" } })], { "POST /panel/services/": { status: 201, body: service({ id: 20 }) } });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await screen.findByRole("option", { name: "Cancha 2" });
    expect(screen.queryByRole("group", { name: "Crear también en" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Espacio"), "Cancha 1");
    await user.type(screen.getByLabelText("Nombre"), "Corte");
    const more = within(screen.getByRole("group", { name: "Crear también en" }));
    expect(more.getAllByRole("checkbox")).toHaveLength(1);
    await user.click(more.getByLabelText("Cancha 2 (ya tiene “Corte”)"));
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "POST")?.body).toMatchObject({ resource_id: 1, also_in: [2], name: "Corte" }));
  });

  it("can be copied from one that exists, changing only what differs", async () => {
    const rental = service({ name: "Alquiler", kind: "rental", max_duration_minutes: 180, block_minutes: 30, rates: [{ weekdays: [5], starts_at: "19:00:00", ends_at: "00:00:00", price_per_hour: "80.00" }] });
    const api = open([rental], { "POST /panel/services/": { status: 201, body: service({ id: 20 }) } });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click((await row("Alquiler")).getByRole("button", { name: "Copiar a otro espacio" }));
    const form = within(screen.getByRole("region", { name: "Copiar “Alquiler” de Cancha 1" }));
    await user.selectOptions(form.getByLabelText("Espacio"), "Cancha 2");
    const price = form.getByLabelText("Precio por hora (S/)");
    await user.clear(price);
    await user.type(price, "70");
    await user.click(form.getByRole("button", { name: "Agregar" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "POST")?.body).toMatchObject({
      resource_id: 2, kind: "rental", reference_price: "70.00", max_duration_minutes: 180,
      rates: [{ weekdays: [5], starts_at: "19:00", ends_at: "00:00", price_per_hour: "80.00" }],
    }));
  });

  it("a name that rents by the hour is offered to be by time, where that is usual", async () => {
    open([], { "GET /panel/business/": { status: 200, body: { ...PANEL_BUSINESS, suggested_service_kind: "rental" } } });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await user.click(screen.getByRole("radio", { name: /Por cita/ }));
    await user.type(screen.getByLabelText("Nombre"), "Alquiler 2 horas");
    await user.click(screen.getByRole("button", { name: "Cambiar a Por tiempo" }));

    expect(screen.getByRole("radio", { name: /Por tiempo/ })).toBeChecked();
    expect(screen.queryByText(/¿Lo alquilas por horas\?/)).not.toBeInTheDocument();
  });
});

describe("the advice about resting between appointments", () => {
  const business = (rest: number) => ({ status: 200, body: { ...PANEL_BUSINESS, settings: { buffer_minutes: rest } } });

  it("sets the rest with one touch", async () => {
    const api = open([service()], { "GET /panel/business/": business(0), "PATCH /panel/business/": business(10) });
    const user = userEvent.setup();
    renderApp(PATH);

    await screen.findByRole("heading", { name: "¿Necesitas un respiro entre citas?" });
    await user.click(screen.getByRole("button", { name: "10 min" }));

    expect(await screen.findByText(/dejan 10 minutos libres entre citas/)).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "PATCH")?.body).toEqual({ settings: { buffer_minutes: 10 } });
  });

  it("is only advice: it goes away for good when it is not needed", async () => {
    open([service()], { "GET /panel/business/": business(0) });
    const user = userEvent.setup();
    const { unmount } = renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "No lo necesito" }));
    expect(screen.queryByText(/respiro entre citas/)).not.toBeInTheDocument();

    unmount();
    renderApp(PATH);
    await screen.findByText("Alquiler 1 hora");
    expect(screen.queryByText(/respiro entre citas/)).not.toBeInTheDocument();
  });

  it("says nothing when there is a rest already, or everything is by time", async () => {
    open([service({ kind: "rental" })], { "GET /panel/business/": business(0) });
    renderApp(PATH);

    await screen.findByText("Alquiler 1 hora");
    expect(screen.queryByText(/respiro entre citas/)).not.toBeInTheDocument();
  });
});

describe("a service by time (D135)", () => {
  it("is what the rubro suggests, and takes the night rate", async () => {
    const api = open([], {
      "GET /panel/business/": { status: 200, body: { ...PANEL_BUSINESS, suggested_service_kind: "rental" } },
      "POST /panel/services/": { status: 201, body: service({ id: 20, kind: "rental" }) },
    }, [SPACES[0]!]);
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    expect(screen.getByRole("radio", { name: /Por tiempo/ })).toBeChecked();
    await user.type(screen.getByLabelText("Nombre"), "Alquiler");
    await user.type(screen.getByLabelText("Precio por hora (S/)"), "60");
    await user.click(screen.getByRole("button", { name: "Agregar otro precio" }));
    await user.type(screen.getByLabelText("S/ la hora"), "80");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    await waitFor(() => {
      expect(api.calls.find((call) => call.method === "POST")?.body).toEqual({
        resource_id: 1,
        name: "Alquiler",
        kind: "rental",
        duration_minutes: 60,
        max_duration_minutes: 180,
        block_minutes: 30,
        rates: [{ weekdays: [0, 1, 2, 3, 4], starts_at: "19:00", ends_at: "00:00", price_per_hour: "80.00" }],
        reference_price: "60.00",
        description: "",
        includes: "",
      });
    });
  });

  it("asks for the price again when a saved one would change its meaning", async () => {
    open([service({ duration_minutes: 90, reference_price: "90.00" })]);
    const user = userEvent.setup();
    renderApp(PATH);

    const item = await row("Alquiler 1 hora");
    await user.click(item.getByRole("button", { name: "Editar" }));
    await user.click(item.getByRole("radio", { name: /Por tiempo/ }));
    expect(item.getByLabelText("Precio por hora (S/)")).toHaveValue("");

    await user.click(item.getByRole("radio", { name: /Por cita/ }));
    expect(item.getByLabelText("Precio (S/)")).toHaveValue("90");
  });

  it("shows the server's complaint about the rates with them", async () => {
    const rental = service({
      kind: "rental",
      max_duration_minutes: 180,
      block_minutes: 30,
      rates: [{ weekdays: [5], starts_at: "19:00:00", ends_at: "00:00:00", price_per_hour: "80.00" }],
    });
    open([rental], {
      "PATCH /panel/services/11/": { status: 400, body: { rates: ["Dos franjas se pisan el sábado."] } },
    });
    const user = userEvent.setup();
    renderApp(PATH);

    const item = await row("Alquiler 1 hora");
    expect(item.getByText(/sáb desde las 19:00: S\/ 80 la hora/)).toBeInTheDocument();
    await user.click(item.getByRole("button", { name: "Editar" }));
    await user.click(item.getByRole("button", { name: "Guardar" }));
    expect(await item.findByText("Dos franjas se pisan el sábado.")).toBeInTheDocument();
  });
});

describe("changing a service", () => {
  it("edits name, duration and price, but not the space", async () => {
    const api = open([service()], { "PATCH /panel/services/11/": { status: 200, body: service({ name: "Alquiler largo", duration_minutes: 90 }) } });
    const user = userEvent.setup();
    renderApp(PATH);

    const item = await row("Alquiler 1 hora");
    await user.click(item.getByRole("button", { name: "Editar" }));
    expect(item.queryByLabelText("Espacio")).not.toBeInTheDocument();
    expect(item.getByLabelText("Precio (S/)")).toHaveValue("60");

    const name = item.getByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Alquiler largo");
    const duration = item.getByLabelText("Duración (minutos)");
    await user.clear(duration);
    await user.type(duration, "90");
    await user.click(item.getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(api.calls.find((call) => call.method === "PATCH")?.body).toEqual({
        name: "Alquiler largo",
        kind: "fixed",
        duration_minutes: 90,
        reference_price: "60.00",
        description: "",
        includes: "",
      });
    });
  });

  it("deactivates only after asking, and activates in one tap", async () => {
    const api = open([service(), service({ id: 12, name: "Media hora", is_active: false })], {
      "PATCH /panel/services/11/": { status: 200, body: service({ is_active: false }) },
      "PATCH /panel/services/12/": { status: 200, body: service({ id: 12, is_active: true }) },
    });
    const user = userEvent.setup();
    renderApp(PATH);

    const first = await row("Alquiler 1 hora");
    await user.click(first.getByRole("button", { name: "Desactivar" }));
    expect(api.calls.some((call) => call.method === "PATCH")).toBe(false);
    await user.click(first.getByRole("button", { name: "Sí, desactivar" }));
    await waitFor(() => {
      expect(api.calls.find((call) => call.path === "/panel/services/11/")?.body).toEqual({ is_active: false });
    });

    await user.click((await row("Media hora")).getByRole("button", { name: "Activar" }));
    await waitFor(() => {
      expect(api.calls.find((call) => call.path === "/panel/services/12/")?.body).toEqual({ is_active: true });
    });
  });

  it("deletes only after asking", async () => {
    const api = open([service()], { "DELETE /panel/services/11/": { status: 204, body: null } });
    const user = userEvent.setup();
    renderApp(PATH);

    const item = await row("Alquiler 1 hora");
    await user.click(item.getByRole("button", { name: "Eliminar" }));
    expect(api.calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(item.getByRole("button", { name: "Sí, eliminar" }));

    await waitFor(() => {
      expect(api.calls.some((call) => call.method === "DELETE" && call.path === "/panel/services/11/")).toBe(true);
    });
  });

  it("explains that a service with bookings is deactivated instead of deleted", async () => {
    open([service()], { "DELETE /panel/services/11/": { status: 409, body: { code: "has_bookings", detail: "Tiene reservas." } } });
    const user = userEvent.setup();
    renderApp(PATH);

    const item = await row("Alquiler 1 hora");
    await user.click(item.getByRole("button", { name: "Eliminar" }));
    await user.click(item.getByRole("button", { name: "Sí, eliminar" }));

    expect(await item.findByRole("alert")).toHaveTextContent("Desactívalo");
  });
});
