import { describe, expect, it } from "vitest";

import { chosenEnd, inChoice, rateWhen, touchBlock, weekdaysText } from "./rental";
import type { RentalDay } from "./types";

const iso = (hour: number, minute = 0) => new Date(Date.UTC(2030, 0, 7, hour, minute)).toISOString();

/** 17:00 to 23:00 in blocks of 30 minutes, 20:00-21:00 taken, from 1 to 3 hours, without gaps under an hour. */
const DAY: RentalDay = {
  timezone: "UTC",
  block_minutes: 30,
  blocks: Array.from({ length: 12 }, (_, index) => {
    const from = 17 * 60 + index * 30;
    return {
      starts_at: iso(0, from),
      ends_at: iso(0, from + 30),
      state: from >= 20 * 60 && from < 21 * 60 ? ("taken" as const) : ("free" as const),
    };
  }),
  starts: [
    { starts_at: iso(17), ends: [[18, 0, "60.00"], [19, 0, "120.00"], [20, 0, "200.00"]].map(([h, m, price]) => ({ ends_at: iso(h as number, m as number), price: price as string })) },
    { starts_at: iso(18), ends: [{ ends_at: iso(19), price: "60.00" }, { ends_at: iso(20), price: "140.00" }] },
    { starts_at: iso(19), ends: [{ ends_at: iso(20), price: "80.00" }] },
    { starts_at: iso(21), ends: [{ ends_at: iso(22), price: "80.00" }, { ends_at: iso(23), price: "160.00" }] },
  ],
};
const block = (hour: number, minute = 0) => DAY.blocks.find((each) => each.starts_at === iso(hour, minute))!;

describe("picking a stretch of time", () => {
  it("starts with the shortest booking, never less than the minimum", () => {
    expect(touchBlock(DAY, null, block(17))).toEqual({ start: iso(17), end: iso(18) });
  });

  it("does not start where the server offers no start", () => {
    expect(touchBlock(DAY, null, block(17, 30))).toBeUndefined();
    expect(touchBlock(DAY, null, block(20))).toBeUndefined();
  });

  it("grows up to the block touched, or to the next end on offer", () => {
    const first = { start: iso(17), end: iso(18) };
    expect(touchBlock(DAY, first, block(18, 30))).toEqual({ start: iso(17), end: iso(19) });
    expect(touchBlock(DAY, first, block(18))).toEqual({ start: iso(17), end: iso(19) });
  });

  it("never jumps over what is taken: past it, it starts again", () => {
    expect(touchBlock(DAY, { start: iso(17), end: iso(18) }, block(21))).toEqual({ start: iso(21), end: iso(22) });
  });

  it("shrinks with its last block and clears with its first", () => {
    const long = { start: iso(17), end: iso(20) };
    expect(touchBlock(DAY, long, block(19, 30))).toEqual({ start: iso(17), end: iso(19) });
    expect(touchBlock(DAY, long, block(17))).toBeNull();
  });

  it("starts earlier when an earlier start is touched", () => {
    expect(touchBlock(DAY, { start: iso(18), end: iso(19) }, block(17))).toEqual({ start: iso(17), end: iso(18) });
  });

  it("knows which blocks are in, and the price the server gave", () => {
    const choice = { start: iso(17), end: iso(19) };
    expect(DAY.blocks.filter((each) => inChoice(choice, each))).toHaveLength(4);
    expect(chosenEnd(DAY, choice)?.price).toBe("120.00");
    expect(chosenEnd(DAY, { start: iso(17), end: iso(21) })).toBeNull();
  });
});

describe("how a rate reads", () => {
  it("names the days", () => {
    expect(weekdaysText([0, 1, 2, 3, 4])).toBe("lun a vie");
    expect(weekdaysText([6, 5])).toBe("sáb y dom");
    expect(weekdaysText([0, 2, 4])).toBe("lun, mié y vie");
    expect(weekdaysText([3])).toBe("jue");
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe("todos los días");
  });

  it("names the hours, with midnight as the edge of the day", () => {
    const rate = (starts_at: string, ends_at: string) => rateWhen({ weekdays: [5, 6], starts_at, ends_at });
    expect(rate("19:00:00", "00:00:00")).toBe("sáb y dom desde las 19:00");
    expect(rate("00:00:00", "12:00:00")).toBe("sáb y dom hasta las 12:00");
    expect(rate("08:00:00", "12:00:00")).toBe("sáb y dom de 08:00 a 12:00");
    expect(rate("00:00:00", "00:00:00")).toBe("sáb y dom");
  });
});
