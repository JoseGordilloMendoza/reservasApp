import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicBusiness } from "../lib/types";
import { BUSINESS, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Open every day from 8:00 to 22:00. */
const ALWAYS_DAYTIME = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, windows: [{ opens: "08:00", closes: "22:00" }] }));

function page(overrides: Partial<PublicBusiness> = {}) {
  mockApi({
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: { ...BUSINESS, ...overrides } },
    "GET /public/directory/": { status: 200, body: { results: [] } },
  });
  renderApp("/canchas-los-andes");
}

const poster = async () => (await screen.findByRole("heading", { level: 1, name: BUSINESS.name })).closest("header")!;

describe("the head of the business page", () => {
  it("says what kind of business it is", async () => {
    page();
    expect(within(await poster()).getByText("Canchas deportivas")).toBeInTheDocument();
  });

  it("does not label a business as 'General'", async () => {
    page({ business_type: "generic" });
    expect(within(await poster()).queryByText("General")).not.toBeInTheDocument();
  });

  it("says it is open now and when it closes, on the business's clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.UTC(2026, 10, 16, 15, 0)) }); // 10:00 in Lima
    page({ opening_hours: ALWAYS_DAYTIME });

    const head = within(await poster());
    expect(head.getByText("Abierto ahora")).toBeInTheDocument();
    expect(head.getByText("Cierra a las 22:00")).toBeInTheDocument();
  });

  it("says when it opens again while it is closed", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.UTC(2026, 10, 17, 4, 0)) }); // 23:00 in Lima
    page({ opening_hours: ALWAYS_DAYTIME });

    const head = within(await poster());
    expect(head.getByText("Cerrado")).toBeInTheDocument();
    expect(head.getByText("Abre mañana a las 08:00")).toBeInTheDocument();
  });

  it("says nothing about being open when the business has no hours", async () => {
    page();
    expect(within(await poster()).queryByText(/Abierto|Cerrado/)).not.toBeInTheDocument();
  });
});

describe("the week's hours and the tabs", () => {
  it("lists the week with today marked, under 'Sobre este lugar'", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.UTC(2026, 10, 16, 15, 0)) }); // a Monday in Lima
    page({ opening_hours: ALWAYS_DAYTIME.map((day) => (day.weekday === 6 ? { ...day, windows: [] } : day)) });

    const about = within(await screen.findByRole("region", { name: "Sobre este lugar" }));
    expect(about.getByText("(hoy)").closest("dt")).toHaveTextContent("lunes");
    expect(about.getAllByText("08:00 a 22:00")).toHaveLength(6);
    expect(about.getByText("Cerrado")).toBeInTheDocument();
  });

  it("offers links to jump between booking, the place and the reviews, without hiding any", async () => {
    page({ opening_hours: ALWAYS_DAYTIME });

    const nav = within(await screen.findByRole("navigation", { name: "En esta página" }));
    expect(nav.getByRole("link", { name: "Reservar" })).toHaveAttribute("href", "#reservar");
    expect(nav.getByRole("link", { name: "Reservar" })).toHaveAttribute("aria-current", "location");
    expect(nav.getByRole("link", { name: "El lugar" })).toHaveAttribute("href", "#sobre-el-lugar");
    expect(nav.getByRole("link", { name: "Reseñas" })).toHaveAttribute("href", "#resenas");
    for (const id of ["reservar", "sobre-el-lugar", "resenas"]) expect(document.getElementById(id)).not.toBeNull();
  });

  it("has no tab for the place when there is nothing to say about it", async () => {
    page({ address: "" });
    const nav = within(await screen.findByRole("navigation", { name: "En esta página" }));
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Reservar", "Reseñas"]);
  });
});
