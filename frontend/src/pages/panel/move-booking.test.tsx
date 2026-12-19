import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PanelBookingDetail, PanelService } from "../../lib/panelTypes";
import { page, panelBooking, panelDetail, renderApp, signedInRoutes } from "../../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const court = (id: number, name: string): PanelService => ({
  id, resource: { id, name }, name: "Alquiler", kind: "rental", duration_minutes: 60, max_duration_minutes: 180,
  block_minutes: 30, rates: [], reference_price: "60.00", is_active: true,
});
const BOOKING = panelDetail({
  id: 9, status: "confirmed", service: { id: 1, name: "Alquiler" }, resource: { id: 1, name: "Cancha 1" },
  starts_at: "2030-01-07T22:00:00Z", ends_at: "2030-01-07T23:00:00Z", customer_note: "Somos 10, llevamos pelota.",
});

function open(booking: PanelBookingDetail, extra: Parameters<typeof signedInRoutes>[0] = {}) {
  const api = signedInRoutes({
    "GET /panel/bookings/9/": { status: 200, body: booking },
    "GET /panel/services/": { status: 200, body: page([court(1, "Cancha 1"), court(2, "Cancha 2")]) },
    ...extra,
  });
  renderApp("/panel/reservas/9");
  return api;
}

describe("moving a booking (D144)", () => {
  it("keeps the length when only the start changes, and has the message to the customer ready", async () => {
    const moved = { ...BOOKING, starts_at: "2030-01-07T23:30:00Z", ends_at: "2030-01-08T00:30:00Z", resource: { id: 2, name: "Cancha 2" }, price: "80.00" };
    const api = open(BOOKING, { "POST /panel/bookings/9/move/": { status: 200, body: moved } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Cambiar hora o lugar" }));
    const form = within(screen.getByRole("form", { name: "Cambiar hora o lugar" }));
    await user.selectOptions(await form.findByLabelText("Qué y dónde"), "Cancha 2 · Alquiler");
    const start = form.getByLabelText("Desde");
    await user.clear(start);
    await user.type(start, "18:30");
    expect(form.getByLabelText("Hasta")).toHaveValue("19:30");
    await user.click(form.getByRole("button", { name: "Guardar cambio" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "POST")?.body).toEqual({
      starts_at: "2030-01-07T23:30:00.000Z", ends_at: "2030-01-08T00:30:00.000Z", service: 2, keep_price: false,
    }));
    const link = await screen.findByRole("link", { name: "Avisarle el cambio por WhatsApp" });
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("de 18:30 a 19:30, en Cancha 2. Tu código sigue siendo K7M-42X");
  });

  it("can be made longer keeping the price", async () => {
    const api = open(BOOKING, { "POST /panel/bookings/9/move/": { status: 200, body: BOOKING } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Cambiar hora o lugar" }));
    const end = screen.getByLabelText("Hasta");
    await user.clear(end);
    await user.type(end, "18:30");
    expect(screen.getByText("Son 1 h 30 min.")).toBeInTheDocument();
    await user.click(await screen.findByLabelText("Mantener el precio de S/ 60"));
    await user.click(screen.getByRole("button", { name: "Guardar cambio" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "POST")?.body).toMatchObject({ ends_at: "2030-01-07T23:30:00.000Z", keep_price: true }));
  });

  it("says why when the new time is taken, and keeps what was typed", async () => {
    open(BOOKING, { "POST /panel/bookings/9/move/": { status: 409, body: { code: "slot_unavailable", detail: "Ese horario ya está ocupado por otra reserva." } } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Cambiar hora o lugar" }));
    await user.click(screen.getByRole("button", { name: "Guardar cambio" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("ya está ocupado");
    expect(screen.getByLabelText("Desde")).toHaveValue("17:00");
  });

  it("is not offered for one that is over, and the history says where it was", async () => {
    open({ ...BOOKING, status: "cancelled", events: [{ from_status: "confirmed", to_status: "confirmed", actor: "business", moved_from: "2030-01-06T21:00:00Z", created_at: "2030-01-01T10:00:00Z" }] });

    expect(await screen.findByText(/Cambió la hora \(era dom, 6 ene 16:00\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar hora o lugar" })).not.toBeInTheDocument();
  });
});

describe("the customer's message", () => {
  it("is read before answering and in the booking", async () => {
    open(BOOKING);
    expect(await screen.findByText("Somos 10, llevamos pelota.")).toBeInTheDocument();
  });

  it("is on the card that waits for an answer", async () => {
    signedInRoutes({ "GET /panel/bookings/": (_init, query) => ({ status: 200, body: page(query.get("status") === "pending" ? [panelBooking({ customer_note: "Es para mi hijo." })] : []) }) });
    renderApp("/panel");
    expect(await screen.findByText("Es para mi hijo.")).toBeInTheDocument();
  });
});
