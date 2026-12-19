import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { monthsFrom } from "../../lib/series";
import type { PanelService, SeriesDate, SeriesDetail } from "../../lib/panelTypes";
import { page, panelBooking, renderApp, signedInRoutes } from "../../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const COURT: PanelService = {
  id: 11, resource: { id: 1, name: "Cancha 1" }, name: "Alquiler", kind: "rental", duration_minutes: 60,
  max_duration_minutes: 180, block_minutes: 30, rates: [], reference_price: "60.00", is_active: true,
};
const deal = (overrides: Partial<SeriesDetail> = {}): SeriesDetail => ({
  id: "abc", customer: { id: 5, name: "Luis Ramos", phone: "+51987654321", email: "", is_blocked: false },
  service: { id: 11, name: "Alquiler" }, resource: { id: 1, name: "Cancha 1" }, weekdays: [0, 2],
  start_time: "18:00:00", end_time: "19:30:00", starts_on: "2030-01-07", ends_on: "2030-04-06", billing: "each",
  price: "45.00", remaining: 8, next_at: "2030-01-07T23:00:00Z", owed: "0.00", ending_soon: false, months: [],
  bookings: [panelBooking({ id: 70, status: "confirmed", starts_at: "2030-01-07T23:00:00Z", ends_at: "2030-01-08T00:30:00Z" })],
  ...overrides,
});
const day = (date: string, state: SeriesDate["state"] = "free"): SeriesDate => ({
  date, state, price: "90.00", starts_at: `${date}T23:00:00Z`, ends_at: `${date}T23:30:00Z`,
});
const PLAN = [day("2030-01-07"), day("2030-01-14", "taken"), day("2030-01-21"), day("2030-01-28")];

describe("a new regular customer (D141)", () => {
  const open = (extra: Parameters<typeof signedInRoutes>[0] = {}) => {
    const api = signedInRoutes({
      "GET /panel/services/": { status: 200, body: page([COURT]) },
      "POST /panel/series/plan/": { status: 200, body: PLAN },
      "GET /panel/series/abc/": { status: 200, body: deal() },
      ...extra,
    });
    renderApp("/panel/fijos/nuevo");
    return api;
  };
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Lunes" }));
    await user.type(screen.getByLabelText("Nombre"), "Luis Ramos");
    await user.type(screen.getByLabelText("Celular"), "987654321");
  }
  const post = (api: ReturnType<typeof open>) => api.calls.find((call) => call.method === "POST" && call.path === "/panel/series/")?.body;

  it("shows every date, skips the taken one, lets another be skipped, and books the rest", async () => {
    const api = open({ "POST /panel/series/": { status: 201, body: deal() } });
    const user = userEvent.setup();
    await fill(user);

    expect(await screen.findByText(/Se reservan 3 fechas/)).toHaveTextContent("1 no está libre y se salta");
    expect(screen.getByRole("button", { name: /14 ene.*Ocupada/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /21 ene/ }));
    expect(screen.getByText("En total: S/ 180")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reservar 2 fechas" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Luis Ramos" })).toBeInTheDocument();
    expect(post(api)).toMatchObject({
      service: 11, weekdays: [0], start_time: "18:00", end_time: "19:00", billing: "each", price: null,
      skip: ["2030-01-14", "2030-01-21"], customer: { name: "Luis Ramos", phone: "987654321" },
    });
  });

  it("asks for the amount when it is paid by the month", async () => {
    const api = open({ "POST /panel/series/": { status: 201, body: deal() } });
    const user = userEvent.setup();
    await fill(user);
    await user.click(screen.getByRole("radio", { name: /Por mes/ }));
    await user.click(await screen.findByRole("button", { name: "Reservar 3 fechas" }));
    expect(screen.getByText("Escribe cuánto paga al mes.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Cuánto paga al mes (S/)"), "200");
    await user.click(screen.getByRole("button", { name: "Reservar 3 fechas" }));
    await waitFor(() => expect(post(api)).toMatchObject({ billing: "month", price: "200.00" }));
  });

  it("looks again when someone took a date meanwhile", async () => {
    const api = open({ "POST /panel/series/": { status: 409, body: { code: "series_conflict", detail: "Algunas fechas están ocupadas." } } });
    const user = userEvent.setup();
    await fill(user);
    await user.click(await screen.findByRole("button", { name: "Reservar 3 fechas" }));

    expect(await screen.findByText(/Mira la lista otra vez/)).toBeInTheDocument();
    await waitFor(() => expect(api.calls.filter((call) => call.path === "/panel/series/plan/").length).toBeGreaterThan(1));
  });

  it("does not ask for the dates until there is a day", async () => {
    const api = open();
    await screen.findByRole("button", { name: "Lunes" });
    expect(api.calls.some((call) => call.path === "/panel/series/plan/")).toBe(false);
  });
});

describe("a regular customer", () => {
  it("has the deal ready to send, and its next dates", async () => {
    signedInRoutes({ "GET /panel/series/abc/": { status: 200, body: deal() } });
    renderApp("/panel/fijos/abc");

    const link = await screen.findByRole("link", { name: "Enviarle su horario por WhatsApp" });
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("Cancha 1, lun y mié de 18:00 a 19:30, hasta el 6 de abril. S/ 45 por fecha.");
    expect(screen.getByRole("link", { name: /18:00/ })).toHaveAttribute("href", "/panel/reservas/70");
  });

  it("paid by the month, a payment adds to what was already paid", async () => {
    const monthly = deal({ billing: "month", price: "200.00", owed: "50.00", months: [{ month: "2030-01-01", dates: 4, amount_paid: "150.00", method: "yape", settled: false, balance: "50.00" }] });
    const api = signedInRoutes({
      "GET /panel/series/abc/": { status: 200, body: monthly },
      "PUT /panel/series/abc/payments/": { status: 200, body: monthly },
    });
    const user = userEvent.setup();
    renderApp("/panel/fijos/abc");

    const months = within((await screen.findByRole("heading", { name: "Pagos por mes" })).closest("section")!);
    expect(months.getByText(/pagó S\/ 150 por Yape/)).toHaveTextContent("falta S/ 50");
    await user.click(months.getByRole("button", { name: /Anotar el pago de enero/ }));
    await user.click(months.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ month: "2030-01-01", amount: "200.00", method: "yape", settled: false }));
  });

  it("a month can be closed for less, when that was agreed", async () => {
    const monthly = deal({ billing: "month", price: "200.00", months: [{ month: "2030-01-01", dates: 1, amount_paid: "0.00", method: "", settled: false, balance: "200.00" }] });
    const api = signedInRoutes({ "GET /panel/series/abc/": { status: 200, body: monthly }, "PUT /panel/series/abc/payments/": { status: 200, body: monthly } });
    const user = userEvent.setup();
    renderApp("/panel/fijos/abc");

    await user.click(await screen.findByRole("button", { name: /Anotar el pago de enero/ }));
    await user.type(screen.getByLabelText("Cuánto pagó (S/)"), "50");
    await user.click(screen.getByLabelText(/queda pagado el mes/));
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "PUT")?.body).toMatchObject({ amount: "50.00", settled: true }));
  });

  it("near the end is offered to renew, on the home too", async () => {
    signedInRoutes({
      "GET /panel/series/": { status: 200, body: [deal({ remaining: 2, ending_soon: true })] },
      "GET /panel/bookings/": { status: 200, body: page([]) },
    });
    renderApp("/panel");
    expect(await screen.findByRole("link", { name: /A Luis Ramos le quedan 2 fechas/ })).toHaveAttribute("href", "/panel/fijos/abc");
  });

  it("renews from the day after the last one", async () => {
    const api = signedInRoutes({
      "GET /panel/series/abc/": { status: 200, body: deal({ remaining: 1, ending_soon: true }) },
      "POST /panel/series/plan/": { status: 200, body: PLAN },
      "POST /panel/series/abc/extend/": { status: 200, body: deal() },
    });
    const user = userEvent.setup();
    renderApp("/panel/fijos/abc");

    await user.click(await screen.findByRole("button", { name: "Renovar 3 fechas" }));
    await waitFor(() => expect(api.calls.find((call) => call.path.endsWith("/extend/"))?.body).toEqual({ ends_on: "2030-07-06", skip: ["2030-01-14"] }));
    expect(api.calls.find((call) => call.path === "/panel/series/plan/")?.body).toMatchObject({ starts_on: "2030-04-07" });
  });
});

describe("how long a deal goes", () => {
  it("counts whole months, also from the last days of one", () => {
    expect(monthsFrom("2026-12-14", 3)).toBe("2027-03-13");
    expect(monthsFrom("2027-01-31", 1)).toBe("2027-02-27");
    expect(monthsFrom("2026-12-19", 12)).toBe("2027-12-18");
  });
});
