import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicBusiness } from "../lib/types";
import { BUSINESS, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

function page(business: PublicBusiness) {
  mockApi({
    "GET /public/businesses/canchas-los-andes/": { status: 200, body: business },
    "GET /public/businesses/canchas-los-andes/availability/": { status: 200, body: { timezone: "America/Lima", slots: [] } },
    "GET /public/directory/": { status: 200, body: { results: [] } },
  });
  renderApp("/canchas-los-andes");
}

const WITH_DETAILS: PublicBusiness = {
  ...BUSINESS,
  resources: [
    {
      id: 1,
      name: "Cancha 1",
      services: [
        {
          id: 11,
          name: "Alquiler 1 hora",
          duration_minutes: 60,
          reference_price: "60.00",
          description: "Grass sintético con luces.",
          includes: ["Pelota", "Chalecos"],
        },
      ],
    },
    { id: 2, name: "Cancha 2", services: [{ id: 22, name: "Alquiler 1 hora", duration_minutes: 60, reference_price: "70.00", description: "", includes: [] }] },
  ],
};

describe("what a service is and includes, on the business page (D128)", () => {
  it("shows the description in the option and what the chosen one includes", async () => {
    page(WITH_DETAILS);
    const user = userEvent.setup();

    const options = await screen.findByRole("radiogroup", { name: "Qué quieres reservar" });
    expect(within(options).getByText("Grass sintético con luces.")).toBeInTheDocument();

    await user.click(within(options).getAllByRole("radio")[0]!);
    const about = within(await screen.findByRole("region", { name: "Sobre Cancha 1 · Alquiler 1 hora" }));
    expect(about.getByText("Incluye")).toBeInTheDocument();
    expect(about.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Pelota", "Chalecos"]);
  });

  it("shows nothing more for a service the business said nothing about", async () => {
    page({ ...WITH_DETAILS, resources: [WITH_DETAILS.resources[1]!, { ...WITH_DETAILS.resources[1]!, id: 3, name: "Cancha 3" }] });
    await screen.findByRole("radiogroup", { name: "Qué quieres reservar" });

    expect(screen.queryByText("Incluye")).not.toBeInTheDocument();
  });

  it("always says where, also when only one space has something to book (D143)", async () => {
    page({ ...WITH_DETAILS, resources: [{ ...WITH_DETAILS.resources[0]!, services: [WITH_DETAILS.resources[0]!.services[0]!, { id: 12, name: "Alquiler 2 horas", duration_minutes: 120, reference_price: "110.00" }] }, { id: 3, name: "Cancha 3", services: [] }] });

    for (const option of await screen.findAllByRole("radio")) expect(option).toHaveTextContent("En Cancha 1");
  });

  it("still says what the only service is and includes, when there is nothing to choose", async () => {
    page({ ...WITH_DETAILS, resources: [WITH_DETAILS.resources[0]!] });

    const about = within(await screen.findByRole("region", { name: "Sobre Alquiler 1 hora" }));
    expect(about.getByText("Grass sintético con luces.")).toBeInTheDocument();
    expect(about.getByText("Chalecos")).toBeInTheDocument();
  });
});
