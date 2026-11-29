import { describe, expect, it } from "vitest";

import { openState, windowsText } from "./hours";
import type { OpeningDay } from "./types";

const TZ = "America/Lima";
/** A moment in Lima (UTC-5). 2026-11-16 is a Monday. */
const lima = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 16 + day, hour + 5, minute));

const week = (windows: Record<number, [string, string][]>): OpeningDay[] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    windows: (windows[weekday] ?? []).map(([opens, closes]) => ({ opens, closes })),
  }));

const SPLIT_DAY = week({ 0: [["08:00", "12:00"], ["16:00", "22:00"]], 1: [["08:00", "22:00"]], 4: [["09:00", "13:00"]] });

describe("open right now", () => {
  it("says it is open and when it closes", () => {
    expect(openState(SPLIT_DAY, TZ, lima(0, 10))).toEqual({ open: true, label: "Abierto ahora", detail: "Cierra a las 12:00" });
  });

  it("opens at the first minute and is closed at the closing minute", () => {
    expect(openState(SPLIT_DAY, TZ, lima(0, 8))?.open).toBe(true);
    expect(openState(SPLIT_DAY, TZ, lima(0, 12))).toMatchObject({ open: false, detail: "Abre hoy a las 16:00" });
  });

  it("says when it opens tomorrow, or on which day", () => {
    expect(openState(SPLIT_DAY, TZ, lima(0, 23))).toMatchObject({ open: false, label: "Cerrado", detail: "Abre mañana a las 08:00" });
    expect(openState(SPLIT_DAY, TZ, lima(1, 23))).toMatchObject({ detail: "Abre el viernes a las 09:00" });
    // Friday after closing: the next opening is Monday, a week's turn later.
    expect(openState(SPLIT_DAY, TZ, lima(4, 14))).toMatchObject({ detail: "Abre el lunes a las 08:00" });
  });

  it("reads the clock of the business, not of the phone", () => {
    // 03:30 UTC on Tuesday is still 22:30 on Monday in Lima.
    expect(openState(week({ 0: [["18:00", "24:00"]] }), TZ, new Date(Date.UTC(2026, 10, 17, 3, 30)))).toMatchObject({
      open: true,
      detail: "Cierra a medianoche",
    });
  });

  it("past midnight, says when it really closes", () => {
    const late = week({ 4: [["18:00", "24:00"]], 5: [["00:00", "02:00"], ["10:00", "14:00"]] });
    expect(openState(late, TZ, lima(4, 20))?.detail).toBe("Cierra a las 02:00");
  });

  it("says nothing for a business without hours, instead of closed forever", () => {
    expect(openState(week({}), TZ, lima(0, 10))).toBeNull();
    expect(openState(undefined, TZ, lima(0, 10))).toBeNull();
  });
});

describe("the hours of a day", () => {
  it("are written plainly", () => {
    expect(windowsText(SPLIT_DAY[0]!)).toBe("08:00 a 12:00 y 16:00 a 22:00");
    expect(windowsText(SPLIT_DAY[2]!)).toBe("Cerrado");
    expect(windowsText({ weekday: 6, windows: [{ opens: "18:00", closes: "24:00" }] })).toBe("18:00 a medianoche");
    expect(windowsText({ weekday: 6, windows: [{ opens: "00:00", closes: "24:00" }] })).toBe("Todo el día");
  });
});

describe("what the owner set by hand for today (D127)", () => {
  it("closed wins over the hours, and says when it opens again", () => {
    expect(openState(SPLIT_DAY, TZ, lima(0, 10), "closed")).toEqual({ open: false, label: "Cerrado hoy", detail: "Abre mañana a las 08:00" });
  });

  it("open wins over the hours, with the end of today's last window when there is one", () => {
    expect(openState(SPLIT_DAY, TZ, lima(0, 13), "open")).toEqual({ open: true, label: "Abierto ahora", detail: "Cierra a las 22:00" });
    expect(openState(SPLIT_DAY, TZ, lima(0, 23), "open")).toEqual({ open: true, label: "Abierto ahora", detail: null });
  });

  it("works for a business without hours too", () => {
    expect(openState(week({}), TZ, lima(0, 10), "open")).toEqual({ open: true, label: "Abierto ahora", detail: null });
    expect(openState(week({}), TZ, lima(0, 10), "closed")).toEqual({ open: false, label: "Cerrado hoy", detail: null });
  });
});
