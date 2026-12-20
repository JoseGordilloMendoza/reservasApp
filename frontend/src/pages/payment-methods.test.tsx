import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { paymentText } from "../lib/paymentMethods";
import type { PaymentMethods } from "../lib/paymentMethods";
import { BUSINESS, PANEL_BUSINESS, bookingDetails, mockApi, renderApp, signedInRoutes } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const METHODS: PaymentMethods = {
  yape: { phone: "+51987654321", holder: "Rosa Quispe" },
  transfer: { bank: "BCP", account: "215-1234567-0-12", cci: "00221500123456701234", holder: "Rosa Quispe" },
  cash: true,
};

describe("how to pay, on the ticket (D132)", () => {
  function ticket(methods: PaymentMethods, instructions = "") {
    mockApi({
      "GET /public/bookings/tok-123/": { status: 200, body: bookingDetails({ payment_methods: methods, payment_instructions: instructions }) },
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
    });
    renderApp("/canchas-los-andes/reserva/tok-123");
  }

  it("shows only the way chosen, with what to copy, and it can be changed (D145)", async () => {
    ticket(METHODS, "Adelanto de S/ 20.");
    const user = userEvent.setup();

    const ticketCard = await screen.findByLabelText("Boleto de Canchas Los Andes");
    const ways = within(within(ticketCard).getByRole("radiogroup", { name: "¿Cómo vas a pagar?" }));
    expect(ways.getAllByRole("radio").map((way) => way.textContent)).toEqual(["Yape", "Transferencia", "Efectivo", "Otra forma"]);
    expect(ways.getByRole("radio", { name: "Yape" })).toBeChecked();
    expect(ticketCard).toHaveTextContent("987 654 321");
    expect(ticketCard).toHaveTextContent("Adelanto de S/ 20.");
    expect(within(ticketCard).queryByRole("button", { name: "Copiar CCI" })).not.toBeInTheDocument();

    await user.click(ways.getByRole("radio", { name: "Transferencia" }));
    expect(ticketCard).toHaveTextContent("BCP");
    expect(within(ticketCard).getByRole("button", { name: "Copiar CCI" })).toBeInTheDocument();
    expect(within(ticketCard).queryByRole("button", { name: "Copiar número de Yape" })).not.toBeInTheDocument();
  });

  it("says in the message with the receipt how it was paid, and asks for none when it is cash", async () => {
    ticket(METHODS);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "Transferencia" }));
    const receipt = await screen.findByRole("link", { name: "Enviar comprobante" });
    expect(decodeURIComponent(receipt.getAttribute("href")!)).toContain("Pagué por Transferencia.");

    await user.click(screen.getByRole("radio", { name: "Efectivo" }));
    expect(screen.getByText("Pagas en el local cuando llegues.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Enviar comprobante" })).not.toBeInTheDocument();
  });

  it("copies the number without spaces, ready to paste in Yape", async () => {
    // userEvent brings its own clipboard; this one replaces it after.
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    ticket(METHODS);

    await user.click(await screen.findByRole("button", { name: "Copiar número de Yape" }));

    expect(writeText).toHaveBeenCalledWith("987654321");
    expect(await screen.findByRole("button", { name: "número de Yape copiado" })).toBeInTheDocument();
  });
});

describe("the ways to pay, on the business page", () => {
  it("are named under the place, without the numbers", async () => {
    mockApi({
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: { ...BUSINESS, payment_methods: METHODS } },
      "GET /public/directory/": { status: 200, body: { results: [] } },
    });
    renderApp("/canchas-los-andes");

    const about = within(await screen.findByRole("region", { name: "Sobre este lugar" }));
    expect(about.getAllByRole("listitem").map((item) => item.textContent)).toEqual(expect.arrayContaining(["Yape", "Transferencia", "Efectivo"]));
    expect(about.queryByText(/987/)).not.toBeInTheDocument();
  });
});

describe("the owner fills them in Mi página", () => {
  it("sends only the methods with their data", async () => {
    const api = signedInRoutes({ "PATCH /panel/business/": { status: 200, body: PANEL_BUSINESS } });
    const user = userEvent.setup();
    renderApp("/panel/ajustes/negocio");

    const plin = within(await screen.findByRole("group", { name: "Plin" }));
    await user.type(plin.getByLabelText("Celular de Plin"), "912 345 678");
    await user.type(plin.getByLabelText("A nombre de (Plin)"), "Ana");
    await user.click(screen.getByLabelText("Recibo efectivo en el local"));
    await user.click(screen.getByRole("button", { name: /Guardar/ }));

    await waitFor(() =>
      expect(api.calls.find((call) => call.method === "PATCH")?.body).toMatchObject({
        payment_methods: { plin: { phone: "912 345 678", holder: "Ana" }, cash: true },
      }),
    );
  });

  it("shows the server's complaint on the box it is about", async () => {
    signedInRoutes({ "PATCH /panel/business/": { status: 400, body: { payment_methods: { "yape.phone": ["Escribe un celular de 9 dígitos."] } } } });
    const user = userEvent.setup();
    renderApp("/panel/ajustes/negocio");

    await user.type(await screen.findByLabelText("Celular de Yape"), "12");
    await user.click(screen.getByRole("button", { name: /Guardar/ }));

    expect(await within(screen.getByRole("group", { name: "Yape" })).findByText("Escribe un celular de 9 dígitos.")).toBeInTheDocument();
  });
});

describe("the same words for a WhatsApp message", () => {
  it("as the emails write them", () => {
    expect(paymentText(METHODS, "Adelanto de S/ 20.")).toBe(
      "Yape: 987 654 321 (Rosa Quispe)\nTransferencia BCP: cuenta 215-1234567-0-12, CCI 00221500123456701234 (Rosa Quispe)\nEfectivo en el local\nAdelanto de S/ 20.",
    );
    expect(paymentText(undefined, "")).toBe("");
  });
});
