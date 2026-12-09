import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { startSession } from "../lib/customerSession";
import type { DirectoryEntry } from "../lib/types";
import { BUSINESS, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const entry = (overrides: Partial<DirectoryEntry>): DirectoryEntry => ({
  name: "Canchas Los Andes",
  slug: "canchas-los-andes",
  business_type: "court",
  category: "canchas",
  accent: "mint",
  address: "Av. Ejército 123",
  description: "",
  logo_url: null,
  cover_url: null,
  ...overrides,
});

const ANDES = entry({});
const LUNA = entry({ name: "Spa Luna", slug: "spa-luna", business_type: "generic", category: "spa", accent: "rose" });

function open(path: string, results: DirectoryEntry[] = [ANDES, LUNA]) {
  mockApi({
    "GET /public/directory/": { status: 200, body: { results } },
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS },
  });
  renderApp(path);
}

const bar = () => screen.findByRole("navigation", { name: "Principal" });

describe("the bar at the bottom of the phone (D133)", () => {
  it("leads to the four screens a customer uses, and says where they are", async () => {
    open("/");

    const tabs = within(await bar());
    expect(tabs.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Inicio", "/"],
      ["Buscar", "/buscar"],
      ["Reservas", "/mis-reservas"],
      ["Entrar", "/entrar"],
    ]);
    expect(tabs.getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
  });

  it("says Cuenta once signed in", async () => {
    startSession("session-1", { name: "Rosa Quispe", email: "rosa@gmail.com", phone: "", favorites: [] });
    open("/mis-reservas");

    const tabs = within(await bar());
    expect(tabs.getByRole("link", { name: "Cuenta" })).toHaveAttribute("href", "/mi-cuenta");
    expect(tabs.getByRole("link", { name: "Reservas" })).toHaveAttribute("aria-current", "page");
  });

  it("gives way on a business page, which has its own bar to book", async () => {
    open("/canchas-los-andes");

    await screen.findByRole("heading", { level: 1, name: BUSINESS.name });
    expect(screen.queryByRole("navigation", { name: "Principal" })).not.toBeInTheDocument();
  });
});

describe("the top of the home page on a phone", () => {
  it("greets, opens the search, and shows only the rubros that have businesses", async () => {
    startSession("session-1", { name: "Rosa Quispe", email: "rosa@gmail.com", phone: "", favorites: [] });
    open("/");

    expect(await screen.findByText("Hola, Rosa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Busca un negocio o un servicio/ })).toHaveAttribute("href", "/buscar");
    const rubros = await screen.findByRole("link", { name: "Spa y masajes" });
    expect(rubros).toHaveAttribute("href", "/buscar?rubro=spa");
    expect(screen.getByRole("link", { name: "Canchas deportivas" })).toHaveAttribute("href", "/buscar?rubro=canchas");
    expect(screen.queryByRole("link", { name: "Barbería" })).not.toBeInTheDocument();
  });
});

describe("the search screen", () => {
  it("has the box ready to type and the rubros as a shortcut", async () => {
    open("/buscar");

    expect(await screen.findByRole("heading", { level: 1, name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(await screen.findByRole("link", { name: "Spa y masajes" })).toBeInTheDocument();
  });

  it("lists the businesses of the rubro chosen, and marks it", async () => {
    open("/buscar?rubro=spa");

    const section = within(await screen.findByRole("region", { name: "Spa y masajes" }));
    expect(section.getByRole("link", { name: /Spa Luna/ })).toHaveAttribute("href", "/spa-luna");
    expect(section.queryByRole("link", { name: /Canchas Los Andes/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Spa y masajes", current: "page" })).toHaveAttribute("href", "/buscar");
  });
});
