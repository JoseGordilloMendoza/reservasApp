// Booking by time (D135): how its prices read, and how a customer picks one stretch of time on the day's blocks.

import type { RentalDay, RentalRate, ServiceKind } from "./types";

export type DayBlock = RentalDay["blocks"][number];

/** One stretch, start to end: a booking never has gaps in it. */
export interface RentalChoice {
  start: string;
  end: string;
}

export const isRental = (service: { kind?: ServiceKind }) => service.kind === "rental";

const DAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

/** [0,1,2,3,4] -> "lun a vie", [5,6] -> "sáb y dom", [0,2] -> "lun y mié", all -> "todos los días". */
export function weekdaysText(weekdays: number[]): string {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  if (days.length === 7) return "todos los días";
  const names = days.map((day) => DAYS[day] ?? "");
  const inARow = days.every((day, index) => index === 0 || day === days[index - 1]! + 1);
  if (inARow && days.length > 2) return `${names[0]} a ${names[names.length - 1]}`;
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

const clock = (time: string) => time.slice(0, 5);

/** "lun a vie desde las 19:00", "sáb y dom de 08:00 a 12:00", "todos los días". */
export function rateWhen(rate: Pick<RentalRate, "weekdays" | "starts_at" | "ends_at">): string {
  const days = weekdaysText(rate.weekdays);
  const from = clock(rate.starts_at);
  const to = clock(rate.ends_at);
  if (from === "00:00" && to === "00:00") return days;
  if (to === "00:00") return `${days} desde las ${from}`;
  if (from === "00:00") return `${days} hasta las ${to}`;
  return `${days} de ${from} a ${to}`;
}

// --- picking on the grid -------------------------------------------------------------

const at = (iso: string) => Date.parse(iso);

/** The ends offered for a start, from the shortest to the longest. */
export const endsFor = (day: RentalDay, start: string) =>
  day.starts.find((option) => option.starts_at === start)?.ends ?? [];

/** The chosen end as the server offers it, with its price; null when the choice is no longer on offer. */
export function chosenEnd(day: RentalDay | undefined, choice: RentalChoice | null) {
  if (!day || !choice) return null;
  return endsFor(day, choice.start).find((end) => end.ends_at === choice.end) ?? null;
}

export const minutesBetween = (start: string, end: string) => Math.round((at(end) - at(start)) / 60_000);

/** Starting at a block takes the shortest booking from there. */
function begin(day: RentalDay, start: string): RentalChoice | undefined {
  const shortest = endsFor(day, start)[0];
  return shortest && { start, end: shortest.ends_at };
}

/**
 * What touching a block does: the first touch starts there, with the shortest booking; a later block makes it
 * longer, one inside makes it shorter, and the start again clears it. Null: nothing chosen. Undefined: that
 * block cannot be touched now. Only what the server offers comes out of here.
 */
export function touchBlock(
  day: RentalDay,
  choice: RentalChoice | null,
  block: Pick<DayBlock, "starts_at" | "ends_at">,
): RentalChoice | null | undefined {
  if (!choice) return begin(day, block.starts_at);
  if (block.starts_at === choice.start) return null;
  if (at(block.starts_at) < at(choice.start)) return begin(day, block.starts_at);

  const ends = endsFor(day, choice.start);
  if (at(block.ends_at) === at(choice.end)) {
    const shorter = ends.filter((end) => at(end.ends_at) < at(choice.end)).pop();
    return shorter ? { start: choice.start, end: shorter.ends_at } : begin(day, block.starts_at);
  }
  const reaching = ends.find((end) => at(end.ends_at) >= at(block.ends_at));
  return reaching && reaching.ends_at !== choice.end
    ? { start: choice.start, end: reaching.ends_at }
    : begin(day, block.starts_at);
}

export const inChoice = (choice: RentalChoice | null, block: Pick<DayBlock, "starts_at" | "ends_at">) =>
  choice !== null && at(block.starts_at) >= at(choice.start) && at(block.ends_at) <= at(choice.end);
