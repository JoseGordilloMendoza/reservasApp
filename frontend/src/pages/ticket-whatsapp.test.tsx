import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BUSINESS, bookingDetails, mockApi, renderApp } from "../test/helpers";
import type { BookingDetails } from "../lib/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

const PATH = "/canchas-los-andes/reserva/tok-123";
const LOGO = "https://images.example.dev/b1/logo-0123456789abcdef.webp";

function open(booking: BookingDetails, business = BUSINESS) {
  mockApi({
    "GET /public/bookings/tok-123/": { status: 200, body: booking },
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: business },
  });
  renderApp(PATH);
}

const textOf = (link: HTMLElement) => decodeURIComponent(link.getAttribute("href") ?? "");

describe("the payment on the ticket", () => {
  it("says what is still to pay", async () => {
    open(bookingDetails());
    const ticket = await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(ticket).toHaveTextContent("PagoPor pagar");
  });

  it("says an advance was registered", async () => {
    open(bookingDetails({ payment_status: "deposit" }));
    expect(await screen.findByLabelText("Boleto de Canchas Los Andes")).toHaveTextContent("Adelanto registrado");
  });

  it("says nothing about paying on a booking that is over", async () => {
    open(bookingDetails({ status: "cancelled" }));
    expect(await screen.findByLabelText("Boleto de Canchas Los Andes")).not.toHaveTextContent("Por pagar");
  });
});

describe("sending the receipt", () => {
  it("opens the business's chat with the code, the booking and the amount already written", async () => {
    open(bookingDetails({ code: "K7M42X" }));

    const link = await screen.findByRole("link", { name: /Enviar comprobante/ });
    expect(textOf(link)).toContain("https://wa.me/51987654321");
    expect(textOf(link)).toContain("comprobante de pago de mi reserva K7M-42X");
    expect(textOf(link)).toContain("Alquiler 1 hora");
    expect(textOf(link)).toContain("Monto: S/ 60");
    expect(screen.getByText(/Adjunta ahí la foto de tu comprobante/)).toBeInTheDocument();
  });

  it("is not offered once the booking is paid, or over", async () => {
    open(bookingDetails({ payment_status: "paid" }));
    await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(screen.queryByRole("link", { name: /Enviar comprobante/ })).not.toBeInTheDocument();
  });

  it("is not offered when there is nothing to pay", async () => {
    open(bookingDetails({ price: null, payment_instructions: "" }));
    await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(screen.queryByRole("link", { name: /Enviar comprobante/ })).not.toBeInTheDocument();
  });
});

describe("sharing the booking", () => {
  it("shares the business page and the time, never the ticket's own link that can cancel it", async () => {
    open(bookingDetails());

    const link = await screen.findByRole("link", { name: /Compartir por WhatsApp/ });
    expect(textOf(link)).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(textOf(link)).toContain("Reservé Alquiler 1 hora en Canchas Los Andes");
    expect(textOf(link)).toContain(`${window.location.origin}/canchas-los-andes`);
    expect(textOf(link)).not.toContain("tok-123");
    expect(textOf(link)).not.toContain("/reserva/");
  });
});

describe("around the ticket", () => {
  it("shows the logo of the business beside its name", async () => {
    open(bookingDetails(), { ...BUSINESS, logo_url: LOGO });
    const ticket = await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(within(ticket).getByRole("presentation", { hidden: true })).toHaveAttribute("src", LOGO);
  });

  it("leads to all of the customer's bookings", async () => {
    open(bookingDetails());
    expect(await screen.findByRole("link", { name: "Ver mis reservas" })).toHaveAttribute("href", "/mis-reservas");
  });
});
