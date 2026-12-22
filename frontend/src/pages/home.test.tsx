import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SearchResult } from "../lib/types";
import { mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const LUCIA: SearchResult = {
  name: "Consultorio Lucía Quispe",
  slug: "consultorio-lucia",
  logo_url: null,
  business_type: "psychologist",
  accent: "sky",
  address: "Calle Mercaderes 100, Cercado",
};

const searched = (api: ReturnType<typeof mockApi>) =>
  api.calls.filter((call) => call.path === "/public/search/").length;

describe("the home page", () => {
  it("speaks to anyone who books, not to one kind of business", async () => {
    mockApi({});
    renderApp("/");

    const title = await screen.findByRole("heading", { level: 1 });
    expect(title).toHaveTextContent("Reserva tu hora.");
    // The platform serves courts, therapists and more: the headline must not name just one.
    expect(title).not.toHaveTextContent(/cancha|consultorio|psic/i);
    expect(screen.getByText(/Canchas, consultorios y más/)).toBeInTheDocument();
  });

  it("offers to find a business, says what to do if it is not there, and leads to the bookings already made", async () => {
    mockApi({});
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "¿Dónde quieres reservar?" })).toBeInTheDocument();
    expect(screen.getByText(/pídele su link y reserva/)).toBeInTheDocument();
    // The header has its own link to the same place; this is the one in the page.
    expect(within(screen.getByRole("main")).getByRole("link", { name: /Mis reservas/ })).toHaveAttribute("href", "/mis-reservas");
  });
});

describe("finding a business by name", () => {
  it("asks for at least two letters, and asks the server nothing before that", async () => {
    const api = mockApi({});
    const user = userEvent.setup();
    renderApp("/");

    expect(await screen.findByText("Escribe al menos 2 letras.")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "l");
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(screen.getByText("Escribe al menos 2 letras.")).toBeInTheDocument();
    expect(searched(api)).toBe(0);
  });

  it("shows the businesses that match, with their category and address, each leading to its page", async () => {
    mockApi({ "GET /public/search/": { status: 200, body: { results: [LUCIA] } } });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "lucia");

    const result = await screen.findByRole("link", { name: /Consultorio Lucía Quispe/ });
    expect(result).toHaveAttribute("href", "/consultorio-lucia");
    expect(result).toHaveTextContent("Psicología · Calle Mercaderes 100, Cercado");
    expect(screen.queryByText("Escribe al menos 2 letras.")).not.toBeInTheDocument();
  });

  it("waits for a pause in the typing: one request, with what was typed", async () => {
    const api = mockApi({ "GET /public/search/": { status: 200, body: { results: [LUCIA] } } });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "lucia");
    await screen.findByRole("link", { name: /Consultorio Lucía Quispe/ });

    expect(searched(api)).toBe(1);
    expect(api.fetchMock.mock.calls.some(([url]) => String(url).includes("q=lucia"))).toBe(true);
  });

  it("sends accents and spaces safely", async () => {
    const api = mockApi({ "GET /public/search/": { status: 200, body: { results: [] } } });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "lucía q&a");
    await waitFor(() => expect(searched(api)).toBe(1));

    expect(api.fetchMock.mock.calls.some(([url]) => String(url).includes("q=luc%C3%ADa%20q%26a"))).toBe(true);
  });

  it("says so when nothing matches, while the page keeps saying to ask for the link", async () => {
    mockApi({ "GET /public/search/": { status: 200, body: { results: [] } } });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "inexistente");

    expect(await screen.findByText(/No encontramos ese negocio/)).toBeInTheDocument();
    expect(screen.getByText(/¿No aparece\? Cada negocio tiene su propia página/)).toBeInTheDocument();
  });

  it("says when the search could not be done", async () => {
    mockApi({ "GET /public/search/": { status: 500, body: { detail: "Falla del servidor" } } });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "lucia");

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos buscar ahora");
  });

  it("goes back to the hint when the text is cleared", async () => {
    mockApi({ "GET /public/search/": { status: 200, body: { results: [LUCIA] } } });
    const user = userEvent.setup();
    renderApp("/");

    const box = await screen.findByRole("searchbox");
    await user.type(box, "lucia");
    await screen.findByRole("link", { name: /Consultorio Lucía Quispe/ });
    await user.clear(box);

    expect(await screen.findByText("Escribe al menos 2 letras.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Consultorio Lucía Quispe/ })).not.toBeInTheDocument();
  });
});

describe("the businesses shown on the home page", () => {
  const ANDES = {
    name: "Canchas Los Andes",
    slug: "canchas-los-andes",
    business_type: "court",
    accent: "brand" as const,
    address: "Av. Ejército 123, Cayma",
    description: "Grass sintético y luces LED.",
  };

  it("shows each business as a card that leads to its page", async () => {
    mockApi({ "GET /public/directory/": { status: 200, body: { results: [ANDES, { ...LUCIA, description: "" }] } } });
    renderApp("/");

    const card = await screen.findByRole("link", { name: /Canchas Los Andes/ });
    expect(card).toHaveAttribute("href", "/canchas-los-andes");
    expect(card).toHaveTextContent("Deportes");
    expect(card).toHaveTextContent("Grass sintético y luces LED.");
    expect(screen.getByRole("link", { name: /Consultorio Lucía Quispe/ })).toHaveAttribute("href", "/consultorio-lucia");
  });

  it("leaves the section out when no business has chosen to appear", async () => {
    mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
    renderApp("/");

    await screen.findByRole("heading", { name: "¿Dónde quieres reservar?" });
    await waitFor(() => expect(screen.queryByRole("heading", { name: /Reserva en/ })).not.toBeInTheDocument());
  });

  it("still shows the rest of the page when the list cannot be loaded", async () => {
    mockApi({ "GET /public/directory/": { status: 500, body: { detail: "Error" } } });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "¿Dónde quieres reservar?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Reserva en/ })).not.toBeInTheDocument();
  });
});

describe("how it works", () => {
  it("explains the three steps, ending with showing the ticket at the business", async () => {
    mockApi({});
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Así de fácil" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
    expect(screen.getByText(/Muestra tu boleto en el local/)).toBeInTheDocument();
  });
});

describe("for businesses", () => {
  // The contact comes from the build, so each test says what is set up instead of trusting the machine's.
  const contact = (whatsapp: string, email: string) => {
    vi.stubEnv("VITE_CONTACT_WHATSAPP", whatsapp);
    vi.stubEnv("VITE_CONTACT_EMAIL", email);
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("leads the owner of a business that is already here to the panel", async () => {
    contact("", "");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });

    expect(within(band).getByRole("link", { name: /Entrar a mi panel/ })).toHaveAttribute("href", "/panel/entrar");
    expect(screen.getByRole("link", { name: "Soy un negocio" })).toHaveAttribute("href", "/panel/entrar");
  });

  it("offers no way to write to the team until one is set up, instead of a button that goes nowhere", async () => {
    contact("", "");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });

    expect(within(band).queryByRole("link", { name: /Escríbenos/ })).not.toBeInTheDocument();
  });

  it("opens a WhatsApp chat with the team, with the request already written", async () => {
    contact("+51 987 654 321", "");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });
    const ask = within(band).getByRole("link", { name: /Escríbenos por WhatsApp/ });

    expect(ask.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/51987654321\?text=/);
    expect(decodeURIComponent(ask.getAttribute("href") ?? "")).toContain("quiero tener mi negocio en MiReserva");
    expect(within(band).queryByRole("link", { name: /por correo/ })).not.toBeInTheDocument();
    expect(within(band).getByRole("link", { name: /Ya tengo cuenta/ })).toHaveAttribute("href", "/panel/entrar");
  });

  it("adds the country code to a number written the way people say it, with spaces", async () => {
    contact("914 659 295", "");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });

    expect(within(band).getByRole("link", { name: /Escríbenos por WhatsApp/ }).getAttribute("href")).toMatch(/wa\.me\/51914659295\?/);
  });

  it("opens a Gmail draft with the request on a computer, which rarely has a mail app set up", async () => {
    contact("", "hola@separa.pe");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });
    const ask = within(band).getByRole("link", { name: /Escríbenos por correo/ });
    const link = new URL(ask.getAttribute("href") ?? "");

    expect(link.origin + link.pathname).toBe("https://mail.google.com/mail/");
    expect(link.searchParams.get("to")).toBe("hola@separa.pe");
    expect(link.searchParams.get("su")).toBe("Quiero mi negocio en MiReserva");
    expect(link.searchParams.get("body")).toContain("quiero tener mi negocio en MiReserva");
    expect(ask).toHaveAttribute("target", "_blank");
    expect(within(band).queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  it("opens the phone's own mail app on a phone", async () => {
    contact("", "hola@separa.pe");
    const normal = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...normal(query), matches: query.includes("coarse") })) as typeof window.matchMedia;
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });
    const ask = within(band).getByRole("link", { name: /Escríbenos por correo/ });

    expect(ask.getAttribute("href")).toMatch(/^mailto:hola@separa\.pe\?subject=/);
    expect(ask).not.toHaveAttribute("target");
    window.matchMedia = normal;
  });

  it("also shows the address, for whoever uses another mail app", async () => {
    contact("", "hola@separa.pe");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });

    expect(within(band).getByText("hola@separa.pe")).toBeInTheDocument();
  });

  it("offers both when both are set up, so each person uses the one they prefer", async () => {
    contact("914659295", "hola@separa.pe");
    mockApi({});
    renderApp("/");

    const band = await screen.findByRole("region", { name: "¿Tienes un negocio con citas?" });

    // Without the country code, the chat still opens on the Peruvian number.
    expect(within(band).getByRole("link", { name: /Escríbenos por WhatsApp/ }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/51914659295\?text=/);
    expect(within(band).getByRole("link", { name: /Escríbenos por correo/ })).toBeInTheDocument();
    expect(within(band).getByRole("link", { name: /Ya tengo cuenta/ })).toBeInTheDocument();
  });
});

describe("finding a business by a service it offers (D131)", () => {
  it("says which service matched, under the name", async () => {
    mockApi({
      "GET /public/directory/": { status: 200, body: { results: [] } },
      "GET /public/search/": {
        status: 200,
        body: {
          results: [
            { name: "Spa Luna", slug: "spa-luna", logo_url: null, business_type: "generic", category: "spa", accent: "mint", address: "Calle Mercaderes 1", matched_service: "Hydrafacial" },
          ],
        },
      },
    });
    const user = userEvent.setup();
    renderApp("/");

    await user.type(await screen.findByRole("searchbox"), "hydra");

    const result = await screen.findByRole("link", { name: /Spa Luna/ });
    expect(result).toHaveTextContent("Ofrece: Hydrafacial");
    expect(result).toHaveTextContent("Spa y masajes · Calle Mercaderes 1");
  });
});
