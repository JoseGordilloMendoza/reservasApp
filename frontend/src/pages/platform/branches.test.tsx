import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CreatedBusiness, PlatformBusiness } from "../../lib/platformTypes";
import { page, renderApp, signedInRoutes } from "../../test/helpers";
import { TEAM, row } from "../../test/platform";

afterEach(() => {
  vi.unstubAllGlobals();
});

const detail = (overrides: Partial<PlatformBusiness> = {}): PlatformBusiness => ({
  ...row({ slug: "peloteros", name: "Peloteros", category: "canchas" }),
  subscription: { plan_name: "Mensual", price: "80.00", started_on: "2026-12-01", valid_until: "2027-01-01", notes: "", updated_at: "2026-12-01T00:00:00Z" },
  suspended_reason: "",
  timezone: "America/Lima",
  accent: "brand",
  description: "",
  address: "Mariano Melgar, Arequipa",
  phone: "",
  whatsapp: "",
  ...overrides,
});

const created: CreatedBusiness = {
  ...detail({ slug: "peloteros-miraflores", name: "Peloteros Miraflores", address: "Miraflores, Arequipa" }),
  owner: { email: "dueno@example.com", account_created: false, temporary_password: null },
};

function open(path: string, extra: Parameters<typeof signedInRoutes>[0] = {}) {
  const api = signedInRoutes({ "GET /auth/me/": { status: 200, body: TEAM }, ...extra });
  renderApp(path);
  return api;
}

describe("another branch of a business (D150)", () => {
  it("is opened from the business's page, which also names its other branches", async () => {
    open("/plataforma/negocios/peloteros", {
      "GET /platform/businesses/peloteros/": { status: 200, body: detail({ same_owner: [{ slug: "peloteros-centro", name: "Peloteros Centro" }] }) },
    });

    expect(await screen.findByRole("link", { name: "Peloteros Centro" })).toHaveAttribute("href", "/plataforma/negocios/peloteros-centro");
    expect(screen.getByRole("link", { name: "Crear otra sede" })).toHaveAttribute("href", "/plataforma/negocios/nuevo?sede=peloteros");
  });

  it("asks only for what differs, keeps the owner, and starts with the same spaces and services", async () => {
    const api = open("/plataforma/negocios/nuevo?sede=peloteros", {
      "GET /platform/businesses/peloteros/": { status: 200, body: detail() },
      "POST /platform/businesses/peloteros/branch/": { status: 201, body: created },
    });
    const user = userEvent.setup();

    expect(await screen.findByRole("heading", { level: 1, name: "Nueva sede de Peloteros" })).toBeInTheDocument();
    expect(screen.getByText(/El mismo dueño\./)).toBeInTheDocument();
    expect(screen.queryByLabelText("Correo del dueño")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Precio al mes (S/)")).toHaveValue("80.00");
    expect(screen.getByRole("checkbox", { name: /mismos espacios, horarios y servicios/ })).toBeChecked();

    await user.type(screen.getByLabelText("Nombre de la sede"), "Peloteros Miraflores");
    await user.type(screen.getByLabelText("Dirección (opcional)"), "Miraflores, Arequipa");
    await user.click(screen.getByRole("button", { name: "Abrir sede" }));

    await waitFor(() =>
      expect(api.calls.find((call) => call.method === "POST")?.body).toEqual({
        name: "Peloteros Miraflores",
        address: "Miraflores, Arequipa",
        copy_catalog: true,
        subscription: { plan_name: "Mensual", price: "80.00", trial_days: 30 },
      }),
    );
    expect(await screen.findByRole("heading", { name: "Sede abierta" })).toBeInTheDocument();
    expect(screen.getByText(/ya tenía cuenta: entra con su contraseña de siempre/)).toBeInTheDocument();
  });

  it("warns, while a new business is filled in, that the email already owns one", async () => {
    open("/plataforma/negocios/nuevo", {
      "GET /platform/owners/": { status: 200, body: { email: "dueno@example.com", businesses: [{ slug: "peloteros", name: "Peloteros" }] } },
    });
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Correo del dueño"), "dueno@example.com");

    expect(await screen.findByText(/Este correo ya administra Peloteros/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ábrela desde Peloteros" })).toHaveAttribute("href", "/plataforma/negocios/nuevo?sede=peloteros");
  });

  it("marks in the list the businesses that share an owner", async () => {
    open("/plataforma/negocios", {
      "GET /platform/businesses/": { status: 200, body: page([row({ slug: "peloteros", name: "Peloteros", same_owner: [{ slug: "peloteros-miraflores", name: "Peloteros Miraflores" }] })]) },
    });

    expect(await screen.findByText("Mismo dueño: Peloteros Miraflores")).toBeInTheDocument();
  });
});
