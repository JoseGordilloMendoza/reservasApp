import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BUSINESS, PANEL_BUSINESS, mockApi, renderApp, signedInRoutes } from "../../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the owner says by hand whether the business is open today", () => {
  it("follows the hours until the owner says otherwise", async () => {
    signedInRoutes();
    renderApp("/panel");

    const group = within(await screen.findByRole("group", { name: "Tu negocio hoy" }));
    expect(group.getByRole("radio", { name: "Según mi horario" })).toBeChecked();
    expect(group.getByText(/Mañana vuelve solo a tu horario/)).toBeInTheDocument();
  });

  it("closes for today with one touch and says what the page now shows", async () => {
    const api = signedInRoutes({
      "PUT /panel/business/open-now/": { status: 200, body: { ...PANEL_BUSINESS, open_override: "closed" } },
    });
    const user = userEvent.setup();
    renderApp("/panel");

    const group = within(await screen.findByRole("group", { name: "Tu negocio hoy" }));
    await user.click(group.getByRole("radio", { name: "Cerrado hoy" }));

    expect(await group.findByText(/hoy está cerrado, hasta que termine el día/)).toBeInTheDocument();
    expect(group.getByRole("radio", { name: "Cerrado hoy" })).toBeChecked();
    const call = api.calls.find((item) => item.method === "PUT");
    expect(call?.path).toBe("/panel/business/open-now/");
    expect(call?.body).toEqual({ mode: "closed" });
  });

  it("goes back to the hours", async () => {
    const api = signedInRoutes({
      "GET /panel/business/": { status: 200, body: { ...PANEL_BUSINESS, open_override: "open" } },
      "PUT /panel/business/open-now/": { status: 200, body: { ...PANEL_BUSINESS, open_override: null } },
    });
    const user = userEvent.setup();
    renderApp("/panel");

    const group = within(await screen.findByRole("group", { name: "Tu negocio hoy" }));
    expect(group.getByRole("radio", { name: "Abierto ahora" })).toBeChecked();
    await user.click(group.getByRole("radio", { name: "Según mi horario" }));

    expect(await group.findByText("Tu página sigue tu horario.")).toBeInTheDocument();
    expect(api.calls.find((item) => item.method === "PUT")?.body).toEqual({ mode: "auto" });
  });
});

describe("on the business page", () => {
  it("changes by itself while the page is open, without reloading", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let override: "closed" | null = null;
    mockApi({
      "GET /public/businesses/canchas-los-andes/": () => ({
        status: 200,
        body: {
          ...BUSINESS,
          opening_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, windows: [{ opens: "00:00", closes: "24:00" }] })),
          open_override: override,
        },
      }),
    });
    renderApp("/canchas-los-andes");
    expect(await screen.findByText("Abierto")).toBeInTheDocument();

    override = "closed";
    await act(() => vi.advanceTimersByTimeAsync(21_000));
    expect(await screen.findByText("Cerrado hoy")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("says closed today when the owner said so, even within the hours", async () => {
    mockApi({
      "GET /public/businesses/canchas-los-andes/": {
        status: 200,
        body: {
          ...BUSINESS,
          open_override: "closed",
          opening_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, windows: [{ opens: "00:00", closes: "24:00" }] })),
        },
      },
      "GET /public/directory/": { status: 200, body: { results: [] } },
    });
    renderApp("/canchas-los-andes");

    const poster = (await screen.findByRole("heading", { level: 1, name: BUSINESS.name })).closest("header")!;
    expect(within(poster).getByText("Cerrado hoy")).toBeInTheDocument();
    expect(within(poster).queryByText("Abierto ahora")).not.toBeInTheDocument();
  });
});
