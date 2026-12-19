import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { upcomingDays } from "../lib/dates";
import type { PublicBusiness, RentalDay } from "../lib/types";
import { BUSINESS, TZ, bookingDetails, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const DAY = upcomingDays(TZ, 14)[1]!;
/** An hour of that day in Lima, as the API writes it. */
const at = (hour: number, minute = 0) =>
  new Date(Date.parse(`${DAY}T05:00:00Z`) + (hour * 60 + minute) * 60_000).toISOString().replace(".000", "");

const court = (id: number, name: string, price: string) => ({
  id,
  name,
  services: [
    {
      id: id * 11,
      name: "Alquiler",
      kind: "rental" as const,
      duration_minutes: 60,
      max_duration_minutes: 120,
      block_minutes: 30,
      reference_price: price,
      rates: [{ weekdays: [0, 1, 2, 3, 4], starts_at: "19:00:00", ends_at: "00:00:00", price_per_hour: "80.00" }],
    },
  ],
});

const COURTS: PublicBusiness = { ...BUSINESS, resources: [court(1, "Cancha 1", "60.00"), court(2, "Cancha 2", "70.00")] };

const block = (hour: number, minute: number, state: "free" | "taken" | "unavailable" = "free") => ({
  starts_at: at(hour, minute),
  ends_at: at(hour, minute + 30),
  state,
});

const RENTAL_DAY: RentalDay = {
  timezone: TZ,
  block_minutes: 30,
  blocks: [block(16, 30, "unavailable"), block(17, 0), block(17, 30), block(18, 0), block(18, 30), block(19, 0, "taken")],
  starts: [
    { starts_at: at(17), ends: [{ ends_at: at(18), price: "60.00" }, { ends_at: at(19), price: "120.00" }] },
    { starts_at: at(18), ends: [{ ends_at: at(19), price: "60.00" }] },
  ],
};

const PATH = "/public/businesses/canchas-los-andes";

function open(extra: Parameters<typeof mockApi>[0] = {}) {
  const api = mockApi({
    [`GET ${PATH}/`]: { status: 200, body: COURTS },
    [`GET ${PATH}/availability/`]: { status: 200, body: { timezone: TZ, slots: [{ starts_at: at(17), ends_at: at(18) }] } },
    [`GET ${PATH}/availability/day/`]: { status: 200, body: RENTAL_DAY },
    "GET /public/directory/": { status: 200, body: { results: [] } },
    ...extra,
  });
  renderApp("/canchas-los-andes");
  return api;
}

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Tu nombre"), "Rosa Quispe");
  await user.type(screen.getByLabelText("Tu celular"), "987654321");
  await user.click(screen.getByLabelText(/Acepto que Canchas Los Andes/));
}

describe("booking by time (D135)", () => {
  it("offers the courts by name, with the price per hour and the night rate", async () => {
    open();

    const first = await screen.findByRole("radio", { name: /Cancha 1/ });
    expect(first).toHaveTextContent("S/ 60 la hora");
    expect(first).toHaveTextContent("lun a vie desde las 19:00: S/ 80 la hora");
    expect(first).not.toHaveTextContent("Alquiler");
  });

  it("starts with the minimum, never a single block, and grows to the block touched", async () => {
    open();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "17:00 - 17:30" }));
    expect(screen.getByRole("button", { name: "17:30 - 18:00" })).toHaveAttribute("aria-pressed", "true");
    // In the grid and in the review of the booking.
    expect(screen.getAllByText("Total: 60 min · S/ 60")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "18:30 - 19:00" }));
    expect(screen.getByText("17:00 a 19:00")).toBeInTheDocument();
    expect(screen.getAllByText("Total: 2 h · S/ 120")).toHaveLength(2);
    // The longest booking: the button to add time stops there.
    expect(screen.getByRole("button", { name: "Más tiempo" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Menos tiempo" }));
    expect(screen.getByText("17:00 a 18:00")).toBeInTheDocument();
  });

  it("shows what is taken without letting it be touched, and leaves out what is too late to book", async () => {
    open();

    expect(await screen.findByRole("button", { name: "19:00 - 19:30, ocupado" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "17:30 - 18:00" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /16:30/ })).not.toBeInTheDocument();
  });

  it("sends one start and one end", async () => {
    const ticket = bookingDetails({ starts_at: at(17), ends_at: at(19) });
    const api = open({ [`POST ${PATH}/bookings/`]: { status: 201, body: { ...ticket, manage_token: "tok-time" } } });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "17:00 - 17:30" }));
    await user.click(screen.getByRole("button", { name: "18:00 - 18:30" }));
    await fillIn(user);
    await user.type(screen.getByLabelText(/¿Algo que deba saber el negocio\?/), "Somos 10. ");
    await user.click(screen.getByRole("button", { name: "Reservar S/ 120" }));

    await waitFor(() => expect(api.calls.some((call) => call.method === "POST")).toBe(true));
    const body = api.calls.find((call) => call.method === "POST")?.body;
    expect(body).toMatchObject({ service: 11, starts_at: at(17), ends_at: at(19) });
    expect(body).not.toHaveProperty("slots");
    expect(body).toMatchObject({ note: "Somos 10." });
  });

  it("drops the choice and asks for the day again when someone else took it", async () => {
    const api = open({
      [`POST ${PATH}/bookings/`]: { status: 409, body: { code: "slot_unavailable", detail: "Ese horario ya no está disponible." } },
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "17:00 - 17:30" }));
    await fillIn(user);
    const asked = api.calls.filter((call) => call.path.endsWith("/availability/day/")).length;
    await user.click(screen.getByRole("button", { name: "Reservar S/ 60" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Ese horario ya no está disponible");
    await waitFor(() =>
      expect(api.calls.filter((call) => call.path.endsWith("/availability/day/")).length).toBeGreaterThan(asked),
    );
    expect(screen.queryByText("17:00 a 18:00")).not.toBeInTheDocument();
  });
});
