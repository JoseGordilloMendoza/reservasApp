import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ticketContent } from "../lib/ticketImage";
import { BUSINESS, bookingDetails, mockApi, renderApp } from "../test/helpers";
import type { BookingDetails } from "../lib/types";

const picture = vi.hoisted(() => ({ file: null as File | null }));
vi.mock("../lib/ticketImage", async (actual) => ({
  ...(await actual<typeof import("../lib/ticketImage")>()),
  ticketFile: vi.fn(async () => picture.file),
}));

/** What this browser can do with files; jsdom has neither. */
function sharing(share?: () => Promise<void>) {
  for (const [name, value] of [["share", share], ["canShare", share ? () => true : undefined]] as const) {
    Object.defineProperty(navigator, name, { value, configurable: true, writable: true });
  }
}

afterEach(() => {
  sharing();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PATH = "/canchas-los-andes/reserva/tok-123";

function open(booking: BookingDetails) {
  mockApi({
    "GET /public/bookings/tok-123/": { status: 200, body: booking },
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
  });
  renderApp(PATH);
}

describe("the ticket as a picture (D147)", () => {
  it("says what the ticket says, in the same order", () => {
    const ticket = ticketContent(bookingDetails({ code: "K7M42X" }), "America/Lima", "Deportes");

    expect(ticket.category).toBe("Deportes");
    expect(ticket.business).toBe("Canchas Los Andes");
    expect(ticket.booked).toBe("Cancha 1 · Alquiler 1 hora");
    expect(ticket.status).toBe("Pendiente");
    expect(ticket.time).toBe("17:00 a 18:00");
    expect(ticket.date.charAt(0)).toBe(ticket.date.charAt(0).toUpperCase());
    expect(ticket.facts).toContainEqual(["A nombre de", "Rosa Quispe"]);
    expect(ticket.facts).toContainEqual(["Precio", "S/ 60"]);
    expect(ticket.code).toBe("K7M-42X");
  });

  it("opens the menu to share on a phone, with the picture in it", async () => {
    picture.file = new File(["png"], "boleto-K7M42X.png", { type: "image/png" });
    const share = vi.fn(async () => undefined);
    sharing(share);
    open(bookingDetails());

    await userEvent.click(await screen.findByRole("button", { name: "Enviar boleto como imagen" }));

    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [picture.file] }));
  });

  it("keeps the picture where the browser cannot share files", async () => {
    picture.file = new File(["png"], "boleto-K7M42X.png", { type: "image/png" });
        URL.createObjectURL = vi.fn(() => "blob:boleto");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    open(bookingDetails());

    await userEvent.click(await screen.findByRole("button", { name: "Enviar boleto como imagen" }));

    expect(click).toHaveBeenCalled();
    expect(await screen.findByText(/Guardamos la imagen del boleto/)).toBeInTheDocument();
  });

  it("is not offered for a booking that no longer stands", async () => {
    open(bookingDetails({ status: "cancelled" }));

    await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(screen.queryByRole("button", { name: "Enviar boleto como imagen" })).not.toBeInTheDocument();
  });
});
