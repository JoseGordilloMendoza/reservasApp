import { describe, expect, it } from "vitest";

import { fitToBlocks, priceText, ratesError, serviceInput, soundsLikeRental, validateService } from "./services";
import type { ServiceValues } from "./services";

const values = (overrides: Partial<ServiceValues> = {}): ServiceValues => ({
  resource: "1",
  alsoIn: [],
  name: "Alquiler 1 hora",
  kind: "fixed",
  duration: "60",
  longest: "180",
  block: "30",
  rates: [],
  price: "60",
  description: "",
  includes: "",
  ...overrides,
});

describe("checking a service", () => {
  it("accepts a complete one", () => {
    expect(validateService(values(), { creating: true })).toEqual({});
  });

  it("asks for the space only when creating", () => {
    expect(validateService(values({ resource: "" }), { creating: true }).resource).toBe("Elige el espacio.");
    expect(validateService(values({ resource: "" }), { creating: false })).toEqual({});
  });

  it("asks for a name", () => {
    expect(validateService(values({ name: "  " }), { creating: false }).name).toBe("Escribe el nombre del servicio.");
  });

  it("keeps the duration within what the server allows", () => {
    expect(validateService(values({ duration: "5" }), { creating: false })).toEqual({});
    expect(validateService(values({ duration: "1440" }), { creating: false })).toEqual({});
    expect(validateService(values({ duration: "4" }), { creating: false }).duration).toMatch(/entre 5 y 1440/);
    expect(validateService(values({ duration: "1441" }), { creating: false }).duration).toMatch(/entre 5 y 1440/);
    for (const text of ["", "una hora", "1.5", "-60"]) {
      expect(validateService(values({ duration: text }), { creating: false }).duration).toMatch(/número entero/);
    }
  });

  it("lets the price be empty, or have a comma or a dot", () => {
    for (const price of ["", "0", "60", "45.5", "45,50", "  80 "]) {
      expect(validateService(values({ price }), { creating: false }).price).toBeUndefined();
    }
  });

  it("refuses a price that is not an amount in soles", () => {
    for (const price of ["S/ 60", "-5", "4.567", "1.000,00", "mucho"]) {
      expect(validateService(values({ price }), { creating: false }).price).toMatch(/precio en soles/);
    }
  });
});

describe("what the API receives", () => {
  it("sends the space only when creating", () => {
    expect(serviceInput(values(), { creating: true })).toHaveProperty("resource_id", 1);
    expect(serviceInput(values(), { creating: false })).not.toHaveProperty("resource_id");
  });

  it("trims, converts and formats", () => {
    expect(serviceInput(values({ name: "  Corte ", duration: " 45 ", price: "45,5" }), { creating: false })).toEqual({
      name: "Corte",
      kind: "fixed",
      duration_minutes: 45,
      reference_price: "45.50",
      description: "",
      includes: "",
    });
  });

  it("tidies what it includes: one item per line, no empty lines or extra spaces", () => {
    const input = serviceInput(values({ description: "  Limpia ", includes: " Pelota \n\n  Chalecos   de color \n" }), { creating: false });
    expect(input.description).toBe("Limpia");
    expect(input.includes).toBe("Pelota\nChalecos de color");
  });

  it("allows up to eight things it includes, each short", () => {
    const nine = Array.from({ length: 9 }, (_, index) => `Cosa ${index}`).join("\n");
    expect(validateService(values({ includes: nine }), { creating: false }).includes).toMatch(/hasta 8/);
    expect(validateService(values({ includes: "x".repeat(81) }), { creating: false }).includes).toMatch(/80 letras/);
    expect(validateService(values({ description: "x".repeat(301) }), { creating: false }).description).toMatch(/300/);
  });

  it("sends no price when it is empty", () => {
    expect(serviceInput(values({ price: " " }), { creating: false }).reference_price).toBeNull();
  });
});

describe("a service by time (D135)", () => {
  const night = { weekdays: [4, 0, 1, 2, 3], from: "19:00", to: "00:00", price: "80" };
  const rental = (overrides: Partial<ServiceValues> = {}) => values({ kind: "rental", rates: [night], ...overrides });

  it("sends the shortest and longest booking, the blocks and the rates", () => {
    expect(validateService(rental(), { creating: false })).toEqual({});
    expect(serviceInput(rental(), { creating: false })).toMatchObject({
      kind: "rental",
      duration_minutes: 60,
      max_duration_minutes: 180,
      block_minutes: 30,
      reference_price: "60.00",
      rates: [{ weekdays: [0, 1, 2, 3, 4], starts_at: "19:00", ends_at: "00:00", price_per_hour: "80.00" }],
    });
  });

  it("sends nothing of that for a service by appointment", () => {
    const input = serviceInput(values({ rates: [night] }), { creating: false });
    expect(input).not.toHaveProperty("rates");
    expect(input).not.toHaveProperty("max_duration_minutes");
  });

  it("says what is wrong with a rate, and which one", () => {
    expect(ratesError([{ ...night, weekdays: [] }])).toMatch(/Tarifa 1: elige al menos un día/);
    expect(ratesError([{ ...night, to: "02:00" }])).toMatch(/crea dos/);
    expect(ratesError([night, { ...night, weekdays: [5], price: "" }])).toMatch(/Tarifa 2: escribe el precio/);
    expect(ratesError([night, { ...night, weekdays: [4, 5], from: "22:00" }])).toMatch(/1 y 2 se cruzan \(vie\)/);
    expect(ratesError([night, { ...night, from: "17:00", to: "19:00" }])).toBeUndefined();
  });

  it("rounds the lengths to whole blocks, and the longest is never below the shortest", () => {
    expect(fitToBlocks(rental({ duration: "50", longest: "" }))).toMatchObject({ duration: "60", longest: "180" });
    expect(fitToBlocks(rental({ duration: "240", longest: "90", block: "60" }))).toMatchObject({ duration: "240", longest: "240" });
  });
});

describe("showing a price in the form", () => {
  it("drops pointless decimals", () => {
    expect(priceText("60.00")).toBe("60");
    expect(priceText("45.50")).toBe("45.50");
    expect(priceText(null)).toBe("");
    expect(priceText("")).toBe("");
  });
});

describe("one service in several spaces (D143)", () => {
  it("sends the other spaces only when creating, and never the one chosen", () => {
    expect(serviceInput(values({ alsoIn: [1, 2, 3] }), { creating: true })).toMatchObject({ resource_id: 1, also_in: [2, 3] });
    expect(serviceInput(values({ alsoIn: [1] }), { creating: true })).not.toHaveProperty("also_in");
    expect(serviceInput(values({ alsoIn: [2] }), { creating: false })).not.toHaveProperty("also_in");
  });

  it("recognizes a name that rents by the hour", () => {
    for (const name of ["Alquiler 1 hora", "alquileres 2 horas", "Cancha 2h", "Sala por horas", "Media hora"]) expect(soundsLikeRental(name)).toBe(true);
    for (const name of ["Clase de fútbol", "Corte de cabello", "Entrenamiento personal"]) expect(soundsLikeRental(name)).toBe(false);
  });
});
