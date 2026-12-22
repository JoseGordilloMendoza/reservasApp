import { GREETING } from "../lib/greeting";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUSINESS, bookingDetails, mockApi, page, panelBooking, panelDetail, renderApp, signedInRoutes } from "../test/helpers";

const KEY = "BAAB"; // Any base64url text: the browser here is a stand-in.
const SUBSCRIPTION = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "clave", auth: "secreto" } };
const GET_KEY = { "GET /public/push-key/": { status: 200, body: { public_key: KEY } } };

/** A browser that can notify, and whose person answers `answer` to the question. */
function browser(answer: NotificationPermission = "granted") {
  let current: unknown = null;
  const subscription = { ...SUBSCRIPTION, options: { applicationServerKey: new Uint8Array([4, 0, 1]).buffer }, toJSON: () => SUBSCRIPTION, unsubscribe: vi.fn() };
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => (current = subscription)),
  };
  const worker = { pushManager };
  const notification = { permission: "default" as NotificationPermission, requestPermission: vi.fn(async () => (notification.permission = answer)) };
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { ready: Promise.resolve(worker), register: vi.fn(async () => worker), getRegistration: vi.fn(async () => worker) },
  });
  return { notification, pushManager };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

const bookings = { "GET /panel/bookings/": { status: 200, body: page([]) } };

describe("the owner's notices (D139)", () => {
  it("are offered on the home, and one touch turns them on", async () => {
    const { notification } = browser();
    const api = signedInRoutes({ ...GET_KEY, ...bookings, "PUT /panel/push/": { status: 204, body: null } });
    const user = userEvent.setup();
    renderApp("/panel");

    await user.click(await screen.findByRole("button", { name: "Activar avisos" }));

    expect(await screen.findByText(/Te avisaremos en este dispositivo/)).toBeInTheDocument();
    expect(notification.requestPermission).toHaveBeenCalledOnce();
    expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual(SUBSCRIPTION);
  });

  it("never ask by themselves, and can be left for later", async () => {
    const { notification } = browser();
    signedInRoutes(bookings);
    const user = userEvent.setup();
    renderApp("/panel");

    await user.click(await screen.findByRole("button", { name: "Ahora no" }));

    expect(screen.queryByText(/Entérate al instante/)).not.toBeInTheDocument();
    expect(notification.requestPermission).not.toHaveBeenCalled();
  });

  it("explain what to do when the browser said no", async () => {
    browser("denied");
    signedInRoutes({ ...GET_KEY, ...bookings });
    const user = userEvent.setup();
    renderApp("/panel");

    await user.click(await screen.findByRole("button", { name: "Activar avisos" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Tu navegador no dio permiso");
  });

  it("say nothing on the home in a browser that cannot", async () => {
    signedInRoutes(bookings);
    renderApp("/panel");

    await screen.findByRole("heading", { level: 1, name: new RegExp(`${GREETING.source}, Rosa$`) });
    expect(screen.queryByText(/Entérate al instante/)).not.toBeInTheDocument();
  });

  it("can be tried and turned off in the settings, and leaving the panel turns them off", async () => {
    browser();
    const api = signedInRoutes({
      ...GET_KEY,
      "PUT /panel/push/": { status: 204, body: null },
      "DELETE /panel/push/": { status: 204, body: null },
      "POST /panel/push/test/": { status: 200, body: { sent: 1 } },
      "POST /auth/logout/": { status: 200, body: {} },
    });
    const user = userEvent.setup();
    renderApp("/panel/ajustes/avisos");

    await user.click(await screen.findByRole("button", { name: "Activar avisos" }));
    await user.click(await screen.findByRole("button", { name: "Enviar uno de prueba" }));
    expect(await screen.findByText(/^Enviado\./)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Salir" }));
    await waitFor(() => expect(api.calls.some((call) => call.method === "DELETE")).toBe(true));
    expect(api.calls.find((call) => call.method === "DELETE")?.body).toEqual({ endpoint: SUBSCRIPTION.endpoint });
    const paths = api.calls.map((call) => `${call.method} ${call.path}`);
    expect(paths.indexOf("DELETE /panel/push/")).toBeLessThan(paths.indexOf("POST /auth/logout/"));
  });
});

describe("the customer's notices", () => {
  const PATH = "/public/bookings/tok-1/";
  const open = (status: "pending" | "cancelled") => {
    const api = mockApi({
      ...GET_KEY,
      [`GET ${PATH}`]: { status: 200, body: bookingDetails({ status }) },
      [`PUT ${PATH}push/`]: { status: 204, body: null },
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
    });
    renderApp("/canchas-los-andes/reserva/tok-1");
    return api;
  };

  it("let them close the ticket and still hear the answer", async () => {
    browser();
    const api = open("pending");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Avísame cuando respondan" }));

    expect(await screen.findByText(/cuando el negocio responda/)).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual(SUBSCRIPTION);
  });

  it("are not offered for a booking that is over", async () => {
    browser();
    open("cancelled");

    await screen.findByRole("link", { name: "Reservar de nuevo" });
    expect(screen.queryByRole("button", { name: /Avísame/ })).not.toBeInTheDocument();
  });
});

describe("telling the customer by WhatsApp", () => {
  it("is one touch away right after confirming", async () => {
    const pending = panelBooking({ id: 7 });
    let waiting = [pending];
    signedInRoutes({
      "GET /panel/bookings/": (_init, query) => ({ status: 200, body: page(query.get("status") === "pending" ? waiting : []) }),
      "POST /panel/bookings/7/confirm/": () => {
        waiting = [];
        return { status: 200, body: panelDetail({ id: 7, status: "confirmed" }) };
      },
    });
    const user = userEvent.setup();
    renderApp("/panel");

    await user.click(await screen.findByRole("button", { name: "Confirmar" }));

    const notice = within((await screen.findByText(/Confirmaste a Ana Pérez/)).closest("div[role=status]") as HTMLElement);
    const link = notice.getByRole("link", { name: "Avisarle por WhatsApp" });
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("está confirmada. Tu código es K7M-42X");
  });
});
