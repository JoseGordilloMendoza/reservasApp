import { describe, expect, it } from "vitest";

import { greetingForHour, greetingNow } from "./greeting";

describe("greetingForHour", () => {
  it("returns the right greeting for each time range", () => {
    expect(greetingForHour(5)).toBe("¡Buenos días!");
    expect(greetingForHour(11)).toBe("¡Buenos días!");
    expect(greetingForHour(12)).toBe("¡Buenas tardes!");
    expect(greetingForHour(18)).toBe("¡Buenas tardes!");
    expect(greetingForHour(19)).toBe("¡Buenas noches!");
    expect(greetingForHour(2)).toBe("¡Buenas noches!");
  });

  it("includes the name when provided and ignores blank names", () => {
    expect(greetingForHour(15, "Carlos")).toBe("¡Buenas tardes, Carlos!");
    expect(greetingForHour(9, "   ")).toBe("¡Buenos días!");
  });
});

describe("greetingNow", () => {
  it("uses the provided timezone", () => {
    // 20:00 UTC is 15:00 in America/Lima (UTC-5).
    expect(greetingNow("Rosa", new Date("2026-12-21T20:00:00Z"), "America/Lima")).toBe("¡Buenas tardes, Rosa!");
    // 02:00 UTC is 21:00 in America/Lima.
    expect(greetingNow(undefined, new Date("2026-12-22T02:00:00Z"), "America/Lima")).toBe("¡Buenas noches!");
  });
});
