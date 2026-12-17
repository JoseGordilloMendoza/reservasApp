import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { upcomingDays } from "../lib/dates";
import type { PublicBusiness, RentalDay } from "../lib/types";
import { BUSINESS, TZ, bookingDetails, mockApi, renderApp, slotAt } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const DAY = upcomingDays(TZ, 14)[1]!;

const BLOCKS_BUSINESS: PublicBusiness = {
  ...BUSINESS,
  booking_mode: "blocks",
  block_minutes: 30,
  opening_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    windows: [{ opens: "08:00", closes: "20:00" }],
  })),
  resources: [
    {
      id: 1,
      name: "Cancha 1",
      services: [{ id: 11, name: "Alquiler", kind: "rental", duration_minutes: 30, reference_price: "60.00" }],
    },
    {
      id: 2,
      name: "Cancha 2",
      services: [{ id: 22, name: "Alquiler", kind: "rental", duration_minutes: 30, reference_price: "70.00" }],
    },
  ],
};

function blockAt(hour: number, minute: number, state: "free" | "taken" = "free", price: string | null = "30.00") {
  const start = new Date(`${DAY}T${String(hour + 5).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    starts_at: start.toISOString().replace(".000", ""),
    ends_at: end.toISOString().replace(".000", ""),
    state,
    price,
  };
}

const RENTAL_DAY: RentalDay = {
  timezone: TZ,
  block_minutes: 30,
  blocks: [blockAt(8, 0), blockAt(8, 30), blockAt(17, 0)],
  starts: [],
};

describe("blocks booking mode and updated business profile", () => {
  it("shows Cancha 1 / Cancha 2 without 'Alquiler 1 hora' or 'Desde S/...' and lets customer pick multiple non-contiguous blocks", async () => {
    const slot = slotAt(1, 8);
    const ticket = bookingDetails({ starts_at: slot.starts_at, ends_at: slot.ends_at });
    const api = mockApi({
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BLOCKS_BUSINESS },
      "GET /public/businesses/canchas-los-andes/availability/": {
        status: 200,
        body: { timezone: TZ, slots: [slot] },
      },
      "GET /public/businesses/canchas-los-andes/availability/day/": {
        status: 200,
        body: RENTAL_DAY,
      },
      "POST /public/businesses/canchas-los-andes/bookings/": {
        status: 201,
        body: { ...ticket, manage_token: "tok-blocks" },
      },
    });

    renderApp("/canchas-los-andes");
    const user = userEvent.setup();

    expect(await screen.findByRole("heading", { level: 1, name: "Canchas Los Andes" })).toBeInTheDocument();
    expect(screen.queryByText(/Alquiler 1 hora/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Desde$/)).not.toBeInTheDocument();

    // Header has Save and Share buttons together.
    const header = screen.getByRole("heading", { level: 1, name: "Canchas Los Andes" }).closest("header")!;
    expect(within(header).getByRole("button", { name: /Compartir/ })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: /Guardar/ })).toBeInTheDocument();

    // Pick two non-contiguous 30-min blocks: 08:00 - 08:30 and 17:00 - 17:30.
    const block1 = await screen.findByRole("button", { name: "08:00 - 08:30" });
    const block2 = screen.getByRole("button", { name: "17:00 - 17:30" });
    await user.click(block1);
    await user.click(block2);

    expect(screen.getByText("2 bloques seleccionados")).toBeInTheDocument();
    expect(screen.getByText(/60 min · S\/ 60/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Tu nombre"), "Rosa Quispe");
    await user.type(screen.getByLabelText("Tu celular"), "987654321");
    await user.click(screen.getByLabelText(/Acepto que Canchas Los Andes/));
    await user.click(screen.getByRole("button", { name: "Reservar S/ 60" }));

    await waitFor(() => expect(api.calls.some((call) => call.method === "POST")).toBe(true));
    const post = api.calls.find((call) => call.method === "POST");
    expect(post?.body).toMatchObject({
      service: 11,
      slots: [
        { starts_at: RENTAL_DAY.blocks[0]!.starts_at, ends_at: RENTAL_DAY.blocks[0]!.ends_at },
        { starts_at: RENTAL_DAY.blocks[2]!.starts_at, ends_at: RENTAL_DAY.blocks[2]!.ends_at },
      ],
    });
  });
});
