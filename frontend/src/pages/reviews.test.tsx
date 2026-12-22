import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PanelReview } from "../lib/panelTypes";
import type { PublicReview } from "../lib/types";
import { BUSINESS, bookingDetails, mockApi, page, renderApp, signedInRoutes } from "../test/helpers";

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

const review = (overrides: Partial<PublicReview> = {}): PublicReview => ({
  id: 1,
  rating: 5,
  comment: "Muy buena cancha",
  author_name: "Rosa Q.",
  created_at: "2026-11-20T15:00:00Z",
  reply: "",
  replied_at: null,
  ...overrides,
});

function businessPage(reviews: PublicReview[], average: number | null) {
  mockApi({
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: { ...BUSINESS, reviews: { count: reviews.length, average } } },
    "GET /public/businesses/canchas-los-andes/reviews/": { status: 200, body: { count: reviews.length, average, results: reviews } },
    "GET /public/directory/": { status: 200, body: { results: [] } },
  });
  renderApp("/canchas-los-andes");
}

const section = async () => within(await screen.findByRole("region", { name: "Reseñas" }));

describe("the reviews on the business page", () => {
  it("say there are none yet, and who can write one", async () => {
    businessPage([], null);

    const reviews = await section();
    expect(await reviews.findByText("Aún sin reseñas")).toBeInTheDocument();
    expect(reviews.getByText(/quienes reservaron entrando con Google y ya fueron/)).toBeInTheDocument();
  });

  it("show the first ones without an average, which waits for three", async () => {
    businessPage([review(), review({ id: 2, author_name: "Beto P.", rating: 3 })], null);

    const reviews = await section();
    expect(await reviews.findByText("Rosa Q.")).toBeInTheDocument();
    expect(reviews.getByText(/El promedio aparece cuando hay 3 reseñas o más/)).toBeInTheDocument();
    expect(reviews.getByRole("img", { name: "5 de 5 estrellas" })).toBeInTheDocument();
    // The month, never the exact day.
    expect(reviews.getAllByText("noviembre de 2026")).toHaveLength(2);
    const poster = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    expect(within(poster).queryByText(/reseñas/)).not.toBeInTheDocument();
  });

  it("show the average from three on, at the top of the page too, and the business's answer", async () => {
    businessPage(
      [review({ reply: "Gracias, vuelve pronto" }), review({ id: 2, author_name: "Beto P.", rating: 4 }), review({ id: 3, author_name: "Ana R.", rating: 4 })],
      4.3,
    );

    const reviews = await section();
    expect(await reviews.findByText("4,3")).toBeInTheDocument();
    expect(reviews.getByText("Respuesta de Canchas Los Andes")).toBeInTheDocument();
    expect(reviews.getByText("Gracias, vuelve pronto")).toBeInTheDocument();
    const poster = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    expect(within(poster).getByRole("link", { name: /4,3.*3 reseñas/ })).toHaveAttribute("href", "#resenas");
  });
});

describe("writing a review from the ticket", () => {
  const PATH = "/canchas-los-andes/reserva/tok-123";
  const ticket = (booking = bookingDetails({ status: "completed", can_review: true }), extra: Parameters<typeof mockApi>[0] = {}) =>
    mockApi({
      "GET /public/bookings/tok-123/": { status: 200, body: booking },
      "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
      ...extra,
    });

  it("asks for stars, then publishes with the same Google account", async () => {
    const api = ticket(undefined, {
      "PUT /public/bookings/tok-123/review/": {
        status: 200,
        body: bookingDetails({ status: "completed", can_review: true, review: review({ rating: 4, comment: "Buenas luces" }) }),
      },
    });
    const user = userEvent.setup();
    renderApp(PATH);

    expect(await screen.findByRole("heading", { name: "¿Cómo te fue en Canchas Los Andes?" })).toBeInTheDocument();
    expect(screen.getByText("Elige de 1 a 5 estrellas para publicar.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "4 estrellas: Bueno" }));
    await user.type(screen.getByLabelText("Cuéntalo (opcional)"), "Buenas luces");
    await user.click(screen.getByRole("button", { name: "Continuar con Google" }));

    expect(await screen.findByText("Gracias. Tu reseña ya está publicada.")).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ google_credential: "google-token", rating: 4, comment: "Buenas luces" });
    expect(screen.getByRole("heading", { name: "Tu reseña" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "4 de 5 estrellas" })).toBeInTheDocument();
  });

  it("says so when Google answers with another account", async () => {
    ticket(undefined, {
      "PUT /public/bookings/tok-123/review/": {
        status: 403,
        body: { code: "review_wrong_account", detail: "Entra con la misma cuenta de Google con la que reservaste." },
      },
    });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("radio", { name: "5 estrellas: Excelente" }));
    await user.click(screen.getByRole("button", { name: "Continuar con Google" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("misma cuenta de Google");
  });

  it("is not offered on a booking that cannot be reviewed", async () => {
    ticket(bookingDetails({ status: "confirmed", can_review: false, review: null }));
    renderApp(PATH);

    await screen.findByLabelText("Boleto de Canchas Los Andes");
    expect(screen.queryByText(/Cómo te fue/)).not.toBeInTheDocument();
  });

  it("lets the author remove it, asking Google again", async () => {
    const api = ticket(bookingDetails({ status: "completed", can_review: true, review: review() }), {
      "DELETE /public/bookings/tok-123/review/": { status: 200, body: bookingDetails({ status: "completed", can_review: true, review: null }) },
    });
    const user = userEvent.setup();
    renderApp(PATH);

    await user.click(await screen.findByRole("button", { name: "Borrar" }));
    expect(screen.getByText(/Para borrarla, entra con la misma cuenta de Google/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar con Google" }));

    expect(await screen.findByText("Tu reseña se borró.")).toBeInTheDocument();
    expect(api.calls.find((call) => call.method === "DELETE")?.body).toEqual({ google_credential: "google-token" });
  });
});

describe("the owner's reviews, in the panel", () => {
  const item = (overrides: Partial<PanelReview> = {}): PanelReview => ({
    ...review(),
    hidden: false,
    hidden_by_business: false,
    booking: { id: 7, code: "K7M42X", service: "Alquiler 1 hora", starts_at: "2026-11-18T22:00:00Z" },
    ...overrides,
  });

  it("lists them with the booking they are about, and says which one the platform hid", async () => {
    signedInRoutes({ "GET /panel/reviews/": { status: 200, body: page([item(), item({ id: 2, hidden: true, comment: "Feo" })]) } });
    renderApp("/panel/resenas");

    expect(await screen.findAllByText("Rosa Q.")).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: /Alquiler 1 hora.*K7M-42X/ })[0]).toHaveAttribute("href", "/panel/reservas/7");
    expect(screen.getByText(/El equipo de MiReserva la ocultó/)).toBeInTheDocument();
    // There is no deleting; and what the team hid is not the owner's to show again (D149).
    expect(screen.queryByRole("button", { name: /Borrar|Eliminar/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Ocultar de mi página" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Mostrar en mi página" })).not.toBeInTheDocument();
  });

  it("hides one from the page, and shows it again (D149)", async () => {
    const api = signedInRoutes({
      "GET /panel/reviews/": { status: 200, body: page([item()]) },
      "PUT /panel/reviews/1/visibility/": { status: 200, body: item({ hidden_by_business: true }) },
    });
    const user = userEvent.setup();
    renderApp("/panel/resenas");

    await user.click(await screen.findByRole("button", { name: "Ocultar de mi página" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ hidden: true }));
    expect(await screen.findByText("Reseña oculta")).toBeInTheDocument();
  });

  it("marks the ones the owner hid, with the way to show them again", async () => {
    signedInRoutes({ "GET /panel/reviews/": { status: 200, body: page([item({ hidden_by_business: true })]) } });
    renderApp("/panel/resenas");

    expect(await screen.findByText(/La ocultaste: no se ve en tu página/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar en mi página" })).toBeInTheDocument();
  });

  it("answers one in public", async () => {
    const api = signedInRoutes({
      "GET /panel/reviews/": { status: 200, body: page([item()]) },
      "PUT /panel/reviews/1/reply/": { status: 200, body: item({ reply: "Gracias" }) },
    });
    const user = userEvent.setup();
    renderApp("/panel/resenas");

    await user.click(await screen.findByRole("button", { name: "Responder" }));
    await user.type(screen.getByLabelText("Tu respuesta"), "Gracias");
    await user.click(screen.getByRole("button", { name: "Publicar respuesta" }));

    await waitFor(() => expect(api.calls.find((call) => call.method === "PUT")?.body).toEqual({ reply: "Gracias" }));
  });

  it("says how reviews arrive when there are none", async () => {
    signedInRoutes({ "GET /panel/reviews/": { status: 200, body: page([]) } });
    renderApp("/panel/resenas");

    expect(await screen.findByText("Todavía no tienes reseñas")).toBeInTheDocument();
  });
});
