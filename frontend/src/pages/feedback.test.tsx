import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clearNotice, notify } from "../lib/feedback";
import { SINGLE_BUSINESS, TZ, bookingDetails, mockApi, page, panelBooking, panelDetail, renderApp, signedInRoutes, slotAt } from "../test/helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(clearNotice);
});

/** The server takes its time: calls with this method wait until `answer` is called. */
function holdUp(fetchMock: ReturnType<typeof mockApi>["fetchMock"], method: string) {
  let answer = () => {};
  const gate = new Promise<void>((resolve) => (answer = resolve));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? "GET") === method) await gate;
    return fetchMock(input, init);
  });
  return () => answer();
}

describe("what the system says back (D145)", () => {
  it("the button touched says what it is doing, its neighbours wait, and then it says it is done", async () => {
    let waiting = [panelBooking({ id: 7 })];
    const { fetchMock } = signedInRoutes({
      "GET /panel/bookings/": (_init, query) => ({ status: 200, body: page(query.get("status") === "pending" ? waiting : []) }),
      "POST /panel/bookings/7/reject/": () => {
        waiting = [];
        return { status: 200, body: panelDetail({ id: 7, status: "cancelled" }) };
      },
    });
    const answer = holdUp(fetchMock, "POST");
    const user = userEvent.setup();
    renderApp("/panel");

    await user.click(await screen.findByRole("button", { name: "Rechazar" }));
    await user.click(screen.getByRole("button", { name: "Sí, rechazar" }));

    const working = await screen.findByRole("button", { name: "Rechazando" });
    expect(working).toBeDisabled();
    expect(working).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    expect(screen.queryByText("Reserva rechazada")).not.toBeInTheDocument();

    answer();
    expect(await screen.findByText("Reserva rechazada")).toBeInTheDocument();
  });

  it("a booking on its way covers the screen with what is being sent, until the ticket", async () => {
    const slot = slotAt(1, 17);
    const PATH = "/public/businesses/canchas-los-andes";
    const { fetchMock, calls } = mockApi({
      [`GET ${PATH}/`]: { status: 200, body: SINGLE_BUSINESS },
      [`GET ${PATH}/availability/`]: { status: 200, body: { timezone: TZ, slots: [slot] } },
      [`POST ${PATH}/bookings/`]: { status: 201, body: { ...bookingDetails(), manage_token: "tok-9" } },
      "GET /public/bookings/tok-9/": { status: 200, body: bookingDetails() },
    });
    const answer = holdUp(fetchMock, "POST");
    const user = userEvent.setup();
    renderApp("/canchas-los-andes");

    await user.type(await screen.findByLabelText("Tu nombre"), "Rosa Quispe");
    await user.type(screen.getByLabelText("Tu celular"), "987654321");
    await user.click(screen.getByLabelText(/Acepto que Canchas Los Andes/));
    await user.click(screen.getByRole("button", { name: "Reservar S/ 60" }));

    const sending = (await screen.findByText("Enviando tu reserva")).closest("[role=status]") as HTMLElement;
    expect(within(sending).getByText(/Canchas Los Andes/)).toBeInTheDocument();

    answer();
    expect(await screen.findByRole("heading", { level: 1, name: "Solicitud enviada" })).toBeInTheDocument();
    expect(screen.queryByText("Enviando tu reserva")).not.toBeInTheDocument();
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("says it is taking long only when it is", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fetchMock } = signedInRoutes({
      "GET /panel/bookings/": { status: 200, body: page([]) },
      "PUT /panel/business/open-now/": { status: 500, body: {} },
    });
    const answer = holdUp(fetchMock, "PUT");
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp("/panel");
    await user.click(await screen.findByRole("radio", { name: "Abierto" }));

    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.queryByText(/Está tardando/)).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(screen.getByText("Está tardando un poco. No cierres la página.")).toBeInTheDocument();

    answer();
    await waitFor(() => expect(screen.queryByText(/Está tardando/)).not.toBeInTheDocument());
  });

  it("keeps only the latest notice, and takes it away by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({});
    renderApp("/mis-reservas");
    act(() => notify("Uno"));
    act(() => notify("Dos"));
    expect(screen.queryByText("Uno")).not.toBeInTheDocument();
    expect(screen.getByText("Dos")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3600));
    expect(screen.queryByText("Dos")).not.toBeInTheDocument();
  });
});
