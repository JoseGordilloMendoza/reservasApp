import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUSINESS, SINGLE_BUSINESS, TZ, bookingDetails, mockApi, renderApp, slotAt } from "../test/helpers";
import type { PublicBusiness } from "../lib/types";

// A phone: narrower than 1024 px.
beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const POST = "POST /public/businesses/canchas-los-andes/bookings/";

function open(business: PublicBusiness = BUSINESS) {
  const api = mockApi({
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: business },
    "GET /public/businesses/canchas-los-andes/availability/": {
      status: 200,
      body: { timezone: TZ, slots: [slotAt(1, 17), slotAt(1, 18)] },
    },
    "GET /public/directory/": { status: 200, body: { results: [] } },
    [POST]: { status: 201, body: { ...bookingDetails(), manage_token: "tok-123" } },
  });
  renderApp("/canchas-los-andes");
  return api;
}

const dialog = () => screen.findByRole("dialog");

describe("booking on a phone, in steps (D133)", () => {
  it("lists the services on the page, each with its own Reservar", async () => {
    open();

    expect(await screen.findByRole("button", { name: "Reservar Cancha 1 · Alquiler 1 hora" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reservar Cancha 2 · Alquiler 1 hora" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens on the days and hours of the service chosen, with it kept in view", async () => {
    open();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reservar Cancha 2 · Alquiler 1 hora" }));

    const steps = within(await dialog());
    expect(steps.getByRole("heading", { name: "¿Cuándo?" })).toHaveFocus();
    expect(steps.getByText("Paso 2 de 3")).toBeInTheDocument();
    expect(steps.getByRole("button", { name: /Cambiar el servicio: Cancha 2 · Alquiler 1 hora · S\/ 70/ })).toBeInTheDocument();
  });

  it("walks to the last step without losing what was chosen, and books", async () => {
    const api = open();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reservar Cancha 1 · Alquiler 1 hora" }));
    let steps = within(await dialog());
    await user.click(await steps.findByRole("radio", { name: "18:00" }));
    await user.click(steps.getByRole("button", { name: "Continuar" }));

    steps = within(await dialog());
    expect(steps.getByRole("heading", { name: "¿A nombre de quién?" })).toBeInTheDocument();
    // The hour chosen stays at the top, and leads back to change it.
    expect(steps.getByRole("button", { name: /Cambiar el día y la hora: .*18:00/ })).toBeInTheDocument();

    await user.type(steps.getByLabelText("Tu nombre"), "Rosa Quispe");
    await user.type(steps.getByLabelText("Tu celular"), "987654321");
    await user.click(steps.getByLabelText(/Acepto que Canchas Los Andes/));
    await user.click(steps.getByRole("button", { name: "Reservar S/ 60" }));

    await waitFor(() => expect(api.calls.some((call) => call.method === "POST")).toBe(true));
    const body = api.calls.find((call) => call.method === "POST")?.body as Record<string, unknown>;
    expect(body.starts_at).toBe(slotAt(1, 18).starts_at);
    expect(body.service).toBe(11);
  });

  it("goes back a step keeping the hour, and closes back to the page", async () => {
    open();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reservar Cancha 1 · Alquiler 1 hora" }));
    let steps = within(await dialog());
    await user.click(await steps.findByRole("radio", { name: "18:00" }));
    await user.click(steps.getByRole("button", { name: "Continuar" }));
    await user.type(within(await dialog()).getByLabelText("Tu nombre"), "Rosa");

    await user.click(within(await dialog()).getByRole("button", { name: "Atrás" }));
    steps = within(await dialog());
    expect(steps.getByRole("heading", { name: "¿Cuándo?" })).toBeInTheDocument();
    expect(steps.getByRole("radio", { name: "18:00" })).toBeChecked();

    await user.click(steps.getByRole("button", { name: "Continuar" }));
    expect(within(await dialog()).getByLabelText("Tu nombre")).toHaveValue("Rosa");

    await user.click(within(await dialog()).getByRole("button", { name: "Cerrar la reserva" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("starts from what to book when opened from the bar at the bottom", async () => {
    open();
    const user = userEvent.setup();

    const buttons = await screen.findAllByRole("button", { name: "Reservar" });
    await user.click(buttons[buttons.length - 1]!);

    const steps = within(await dialog());
    expect(steps.getByRole("heading", { name: "¿Qué reservas?" })).toBeInTheDocument();
    expect(steps.getByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("with a single service, has two steps and says what it is on the page", async () => {
    open(SINGLE_BUSINESS);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Elegir día y hora" }));

    expect(within(await dialog()).getByText("Paso 1 de 2")).toBeInTheDocument();
  });
});
