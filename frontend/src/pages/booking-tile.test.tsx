import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { startSession } from "../lib/customerSession";
import type { AccountBooking } from "../lib/types";
import { TZ, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const booking = (id: number, startsAt: string, status: AccountBooking["status"], name: string): AccountBooking => ({
  id,
  code: `CODE${id}`,
  status,
  starts_at: startsAt,
  ends_at: new Date(new Date(startsAt).getTime() + 3_600_000).toISOString(),
  business: { name, slug: `b${id}`, address: "", maps_url: "", house_rules: "" },
  service: { id: 1, name: "Sesión" },
  resource: { id: 1, name: "Sala" },
  timezone: TZ,
});

describe("my bookings as cards (D133)", () => {
  it("splits what is coming from what already happened, soonest first", async () => {
    startSession("session-1", { name: "Rosa", email: "rosa@gmail.com", phone: "", favorites: [] });
    mockApi({
      "GET /public/me/bookings/": {
        status: 200,
        body: [
          booking(1, "2020-05-01T15:00:00Z", "completed", "Fue antes"),
          booking(2, "2099-06-02T15:00:00Z", "confirmed", "Más adelante"),
          booking(3, "2099-06-01T15:00:00Z", "pending", "Lo próximo"),
        ],
      },
    });
    renderApp("/mis-reservas");

    const coming = (await screen.findByRole("heading", { name: "Próximas" })).parentElement!;
    expect(within(coming).getAllByRole("link").map((link) => link.querySelector(".font-display.text-lg")?.textContent)).toEqual([
      "Lo próximo",
      "Más adelante",
    ]);
    const before = screen.getByRole("heading", { name: "Anteriores" }).parentElement!;
    expect(within(before).getByRole("link", { name: /Fue antes/ })).toHaveAttribute("href", "/mis-reservas/1");
  });

  it("says the whole date to a screen reader, not only the leaf", async () => {
    startSession("session-1", { name: "Rosa", email: "rosa@gmail.com", phone: "", favorites: [] });
    mockApi({ "GET /public/me/bookings/": { status: 200, body: [booking(2, "2099-06-02T15:00:00Z", "confirmed", "Spa Luna")] } });
    renderApp("/mis-reservas");

    expect(await screen.findByRole("link", { name: /Spa Luna.*martes, 2 de junio.*10:00/ })).toBeInTheDocument();
  });
});
