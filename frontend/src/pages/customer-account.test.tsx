import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Account } from "../lib/customerSession";
import { currentAccount, startSession } from "../lib/customerSession";
import { addFavorite, listFavorites } from "../lib/favorites";
import { readRemembered, saveRemembered } from "../lib/remembered";
import { saveBooking } from "../lib/storage";
import type { AccountBooking } from "../lib/types";
import { BUSINESS, TZ, bookingDetails, mockApi, renderApp, slotAt } from "../test/helpers";

// Google's own button cannot run here; this one hands over a token the way it would.
vi.mock("../components/GoogleSignInButton", () => ({
  googleClientId: () => "client-id",
  GoogleSignInButton: ({ onCredential }: { onCredential: (credential: string) => void }) => (
    <button type="button" onClick={() => onCredential("google-token")}>
      Continuar con Google
    </button>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const ROSA: Account = { name: "Rosa Quispe", email: "rosa@gmail.com", phone: "", favorites: [] };
const ANDES_FAVORITE = {
  slug: "canchas-los-andes",
  name: "Canchas Los Andes",
  accent: "brand" as const,
  business_type: "court",
  category: "canchas",
  address: "Av. Ejército 123",
  logo_url: null,
};

const signedIn = (account: Partial<Account> = {}) => startSession("session-1", { ...ROSA, ...account });

describe("signing in as a customer (D130)", () => {
  it("is offered at the top of every page, and the name shows once signed in", async () => {
    mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
    renderApp("/");

    const nav = within(await screen.findByRole("navigation", { name: "Tu cuenta" }));
    expect(nav.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/entrar");
  });

  it("shows the first name, leading to the account", async () => {
    signedIn();
    mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
    renderApp("/");

    const nav = within(await screen.findByRole("navigation", { name: "Tu cuenta" }));
    expect(nav.getByRole("link", { name: "Mi cuenta, Rosa Quispe" })).toHaveAttribute("href", "/mi-cuenta");
    expect(nav.getByText("Rosa")).toBeInTheDocument();
  });

  it("says what it is for, that it is optional, and sends owners to their panel", async () => {
    mockApi({});
    renderApp("/entrar");

    expect(await screen.findByRole("heading", { name: "Entra a tu cuenta" })).toBeInTheDocument();
    expect(screen.getByText(/Es opcional: puedes reservar sin entrar/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Entra a tu panel/ })).toHaveAttribute("href", "/panel/entrar");
  });

  it("brings this device's favorites and phone into the account, and leaves the device as it was", async () => {
    addFavorite({ slug: "canchas-los-andes", name: "Canchas Los Andes", accent: "brand", kind: "court", address: "" });
    saveRemembered({ name: "Rosa", phone: "987 654 321", email: "" });
    const api = mockApi({
      "POST /public/me/session/": { status: 200, body: { token: "session-1", account: ROSA } },
      "PUT /public/me/favorites/": { status: 200, body: { ...ROSA, favorites: [ANDES_FAVORITE] } },
      "PATCH /public/me/": { status: 200, body: { ...ROSA, favorites: [ANDES_FAVORITE], phone: "+51987654321" } },
      "GET /public/me/bookings/": { status: 200, body: [] },
    });
    const user = userEvent.setup();
    renderApp("/entrar");

    await user.click(await screen.findByRole("button", { name: "Continuar con Google" }));

    expect(await screen.findByRole("heading", { name: "Mis reservas" })).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ slugs: ["canchas-los-andes"] });
    expect(api.calls.find((call) => call.method === "PATCH")?.body).toEqual({ phone: "987 654 321" });
    expect(currentAccount()?.phone).toBe("+51987654321");
    // The calls after signing in carry the session.
    expect(api.calls.find((call) => call.method === "PUT")?.headers["X-Customer-Session"]).toBe("session-1");
  });
});

describe("favorites and data in the account", () => {
  it("are saved to the account, and the device's own list comes back on signing out", async () => {
    addFavorite({ slug: "en-el-celular", name: "En el celular", accent: "brand", kind: "court", address: "" });
    signedIn({ favorites: [ANDES_FAVORITE] });
    const api = mockApi({ "PUT /public/me/favorites/": { status: 200, body: { ...ROSA, favorites: [] } } });

    expect(listFavorites().map((item) => item.slug)).toEqual(["canchas-los-andes"]);
    addFavorite({ slug: "otro", name: "Otro", accent: "brand", kind: "court", address: "" });
    await waitFor(() => expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ slugs: ["otro", "canchas-los-andes"] }));

    const { endSession } = await import("../lib/customerSession");
    endSession();
    expect(listFavorites().map((item) => item.slug)).toEqual(["en-el-celular"]);
  });

  it("fill the booking from the account, with its email, and need no Google button", async () => {
    signedIn({ phone: "+51987654321" });
    mockApi({
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
      "GET /public/businesses/canchas-los-andes/availability/": { status: 200, body: { timezone: TZ, slots: [slotAt(1, 17)] } },
      "GET /public/directory/": { status: 200, body: { results: [] } },
    });
    renderApp("/canchas-los-andes");

    expect(await screen.findByText(/Reservas con tu cuenta \(rosa@gmail.com\)/)).toBeInTheDocument();
    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Rosa Quispe");
    expect(screen.getByLabelText("Tu celular")).toHaveValue("987 654 321");
    expect(screen.getByLabelText("Correo (opcional)")).toHaveValue("rosa@gmail.com");
    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Guardar mis datos en mi cuenta/)).toBeChecked();
    expect(readRemembered()?.email).toBe("rosa@gmail.com");
  });
});

describe("my bookings in the account", () => {
  const booking = (overrides: Partial<AccountBooking> = {}): AccountBooking => ({
    id: 7,
    code: "K7M42X",
    status: "confirmed",
    starts_at: "2030-01-08T22:00:00Z",
    ends_at: "2030-01-08T23:00:00Z",
    business: { name: "Canchas Los Andes", slug: "canchas-los-andes", address: "", maps_url: "", house_rules: "" },
    service: { id: 11, name: "Alquiler 1 hora" },
    resource: { id: 1, name: "Cancha 1" },
    timezone: TZ,
    ...overrides,
  });

  it("are listed from any device, and a ticket also on this phone is shown once", async () => {
    signedIn();
    saveBooking({ slug: "canchas-los-andes", token: "tok-123", code: "K7M42X", businessName: "Canchas Los Andes" });
    mockApi({ "GET /public/me/bookings/": { status: 200, body: [booking()] } });
    renderApp("/mis-reservas");

    const inAccount = within(await screen.findByRole("region", { name: "En tu cuenta" }));
    expect(await inAccount.findByRole("link", { name: /Canchas Los Andes/ })).toHaveAttribute("href", "/mis-reservas/7");
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Canchas Los Andes/ })).toHaveLength(1));
    expect(screen.queryByText("Solo en este celular")).not.toBeInTheDocument();
  });

  it("invite to sign in when nobody is", async () => {
    mockApi({});
    renderApp("/mis-reservas");

    expect(await screen.findByText("¿Reservaste desde otro celular?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar con Google" })).toHaveAttribute("href", "/entrar?volver=/mis-reservas");
  });

  it("open by their id with the session, and a review is published without asking Google again", async () => {
    signedIn();
    const api = mockApi({
      "GET /public/me/bookings/7/": { status: 200, body: bookingDetails({ status: "completed", can_review: true }) },
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
      "PUT /public/me/bookings/7/review/": {
        status: 200,
        body: bookingDetails({ status: "completed", can_review: true, review: { id: 1, rating: 5, comment: "", author_name: "Rosa Q.", created_at: "2030-01-09T00:00:00Z", reply: "", replied_at: null } }),
      },
    });
    const user = userEvent.setup();
    renderApp("/mis-reservas/7");

    await user.click(await screen.findByRole("radio", { name: "5 estrellas: Excelente" }));
    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publicar reseña" }));

    expect(await screen.findByText("Gracias. Tu reseña ya está publicada.")).toBeInTheDocument();
    const call = api.calls.find((each) => each.method === "PUT");
    expect(call?.body).toEqual({ rating: 5, comment: "" });
    expect(call?.headers["X-Customer-Session"]).toBe("session-1");
  });

  it("send whoever is not signed in to sign in first", async () => {
    mockApi({});
    renderApp("/mis-reservas/7");

    expect(await screen.findByRole("heading", { name: "Entra a tu cuenta" })).toBeInTheDocument();
  });
});

describe("the session", () => {
  it("goes only to the public site, never to the panel", async () => {
    signedIn();
    const api = mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
    renderApp("/");

    await waitFor(() => expect(api.calls.some((call) => call.path === "/public/directory/")).toBe(true));
    expect(api.calls.find((call) => call.path === "/public/directory/")?.headers["X-Customer-Session"]).toBe("session-1");
  });

  it("ends by itself when the server says it is no longer valid", async () => {
    signedIn();
    mockApi({ "GET /public/me/": { status: 401, body: { code: "not_signed_in", detail: "Entra con Google para ver tu cuenta." } } });
    renderApp("/mi-cuenta");

    await waitFor(() => expect(currentAccount()).toBeNull());
  });

  it("signing out leaves the device as it was before", async () => {
    signedIn();
    mockApi({ "GET /public/me/": { status: 200, body: ROSA }, "GET /public/directory/": { status: 200, body: { results: [] } } });
    const user = userEvent.setup();
    renderApp("/mi-cuenta");

    await user.click(await screen.findByRole("button", { name: "Salir" }));

    expect(currentAccount()).toBeNull();
    const header = within(await screen.findByRole("navigation", { name: "Tu cuenta" }));
    expect(header.getByRole("link", { name: "Entrar" })).toBeInTheDocument();
  });
});
