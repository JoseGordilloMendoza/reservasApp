import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PanelResource, PanelService } from "../../lib/panelTypes";
import { PANEL_BUSINESS, page, renderApp, signedInRoutes } from "../../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const space = (id: number, name: string, has_hours: boolean, is_active = true): PanelResource => ({ id, name, is_active, position: id, has_hours });
const service = (id: number, spaceId: number, spaceName: string, name: string, overrides: Partial<PanelService> = {}): PanelService => ({
  id,
  resource: { id: spaceId, name: spaceName },
  name,
  duration_minutes: 60,
  reference_price: "60.00",
  is_active: true,
  description: "",
  includes: "",
  ...overrides,
});

function open(spaces: PanelResource[], services: PanelService[], extra: Parameters<typeof signedInRoutes>[0] = {}) {
  return signedInRoutes({
    "GET /panel/resources/": { status: 200, body: page(spaces) },
    "GET /panel/services/": { status: 200, body: page(services) },
    ...extra,
  });
}

const guide = async () => within(await screen.findByRole("region", { name: "Cómo se arma lo que tus clientes reservan" }));

describe("the guide to spaces, hours and services (D128)", () => {
  it("explains how they fit together, with examples for the kind of business", async () => {
    open([], []);
    renderApp("/panel/ajustes/espacios");

    const steps = await guide();
    expect(steps.getByText(/elige un/)).toHaveTextContent("Tu cliente elige un servicio y ve las horas libres del espacio donde se atiende, según su horario.");
    expect(steps.getAllByRole("listitem").map((step) => step.querySelector("h3")?.textContent)).toEqual([
      "Tus espacios",
      "El horario de cada espacio",
      "Los servicios",
    ]);
    // The demo business is a court: the examples are courts.
    expect(steps.getByText("Por ejemplo: Cancha 1, Cancha 2.")).toBeInTheDocument();
  });

  it("speaks the language of the business's category, whatever rules it started with", async () => {
    open([], [], {
      "GET /panel/business/": { status: 200, body: { ...PANEL_BUSINESS, name: "Cortes Pepo", category: "barberia" } },
    });
    renderApp("/panel/ajustes/espacios");

    const steps = await guide();
    expect(steps.getByText("Por ejemplo: Sillón 1, Barbero Luis.")).toBeInTheDocument();
    expect(steps.getByText("Por ejemplo: Corte de cabello, 30 minutos, S/ 25.")).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByText(/cancha/i)).not.toBeInTheDocument();
  });

  it("says, space by space, what is missing before anyone can book", async () => {
    open([space(1, "Cancha 1", true), space(2, "Cancha 2", false), space(3, "Cancha vieja", false, false)], [service(11, 1, "Cancha 1", "Alquiler 1 hora")]);
    renderApp("/panel/ajustes/servicios");

    const steps = await guide();
    await waitFor(() => expect(steps.getByText("Cancha 2 no tiene horario ni servicios.")).toBeInTheDocument());
    // An inactive space is not asked for anything.
    expect(steps.queryByText(/Cancha vieja/)).not.toBeInTheDocument();
    const [spaces, hours, services] = steps.getAllByRole("listitem");
    expect(spaces).toHaveTextContent("Listo");
    expect(hours).toHaveTextContent("Falta");
    expect(services).toHaveTextContent("Falta");
  });

  it("says when everything is ready", async () => {
    open([space(1, "Cancha 1", true)], [service(11, 1, "Cancha 1", "Alquiler 1 hora")]);
    renderApp("/panel/ajustes/servicios");

    expect(await (await guide()).findByText("Todo listo: tus clientes ya pueden reservar.")).toBeInTheDocument();
  });
});

describe("each space shows what it has", () => {
  it("its hours and the services offered in it, with a way to add one there", async () => {
    open([space(1, "Cancha 1", false), space(2, "Cancha 2", true)], [service(11, 2, "Cancha 2", "Alquiler 1 hora")]);
    renderApp("/panel/ajustes/espacios");

    const first = within((await screen.findByText("Cancha 1", { selector: "p" })).closest("li")!);
    expect(await first.findByText("Sin horario: nadie puede reservarlo todavía.")).toBeInTheDocument();
    expect(first.getByText("Ninguno todavía: tus clientes no lo ven.")).toBeInTheDocument();
    expect(first.getByRole("link", { name: "Poner horario" })).toHaveAttribute("href", "/panel/ajustes/espacios/1/horario");
    expect(first.getByRole("link", { name: "Agregar un servicio en Cancha 1" })).toHaveAttribute("href", "/panel/ajustes/servicios?espacio=1");

    const second = within(screen.getByText("Cancha 2", { selector: "p" }).closest("li")!);
    expect(second.getByText("Tiene horario.")).toBeInTheDocument();
    expect(second.getByText(/Alquiler 1 hora/)).toBeInTheDocument();
  });
});

describe("the services, by space", () => {
  it("are grouped under the space where each one is offered", async () => {
    open(
      [space(1, "Cancha 1", true), space(2, "Cancha 2", true)],
      [service(11, 2, "Cancha 2", "Alquiler noche"), service(12, 1, "Cancha 1", "Alquiler 1 hora")],
    );
    renderApp("/panel/ajustes/servicios");

    const groups = await screen.findAllByRole("region", { name: /^Servicios en / });
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual(["Servicios en Cancha 1", "Servicios en Cancha 2"]);
    expect(within(groups[1]!).getByText("Alquiler noche")).toBeInTheDocument();
  });

  it("opens the new service already in the space it was asked for", async () => {
    open([space(1, "Cancha 1", true), space(2, "Cancha 2", true)], []);
    renderApp("/panel/ajustes/servicios?espacio=2");

    const form = within(await screen.findByRole("region", { name: "Nuevo servicio" }));
    await waitFor(() => expect(form.getByLabelText("Espacio")).toHaveValue("2"));
  });

  it("sends what it is and includes, and shows how the customer will see it", async () => {
    const api = open([space(1, "Cancha 1", true)], [], {
      "POST /panel/services/": { status: 201, body: service(20, 1, "Cancha 1", "Alquiler 1 hora") },
    });
    const user = userEvent.setup();
    renderApp("/panel/ajustes/servicios");

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    await user.type(screen.getByLabelText("Nombre"), "Alquiler 1 hora");
    await user.type(screen.getByLabelText("Descripción (opcional)"), "Grass sintético");
    await user.type(screen.getByLabelText("Qué incluye (opcional)"), "Pelota{Enter}Chalecos");

    const preview = screen.getByText("Así lo verá tu cliente").parentElement!;
    expect(preview).toHaveTextContent("Grass sintético");
    expect(preview).toHaveTextContent("Chalecos");

    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() =>
      expect(api.calls.find((call) => call.method === "POST")?.body).toMatchObject({
        description: "Grass sintético",
        includes: "Pelota\nChalecos",
      }),
    );
  });

  it("asks to add a space first when there is none", async () => {
    open([], []);
    renderApp("/panel/ajustes/servicios");

    expect(await screen.findByText("Primero agrega un espacio")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo servicio" })).not.toBeInTheDocument();
  });
});
