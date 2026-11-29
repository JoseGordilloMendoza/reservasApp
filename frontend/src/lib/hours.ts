import type { OpeningDay } from "./types";

/** Monday first, like the API. */
export const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

const DAY_MINUTES = 24 * 60;

const toMinutes = (clock: string) => {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};

/** "22:00"; the end of the day reads as midnight. */
export const clockText = (clock: string) => (clock === "24:00" ? "medianoche" : clock);

const atClock = (clock: string) => (clock === "24:00" ? "a medianoche" : `a las ${clock}`);

/** The weekday (0 is Monday) and minute of the day at `now`, on the business's clock. */
function localNow(timeZone: string, now: Date): { weekday: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? "";
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(part("weekday"));
  return { weekday, minute: Number(part("hour")) * 60 + Number(part("minute")) };
}

export interface OpenState {
  open: boolean;
  /** "Abierto ahora" or "Cerrado". */
  label: string;
  /** "Cierra a las 22:00", "Abre hoy a las 16:00", "Abre mañana a las 8:00", "Abre el lunes a las 8:00". */
  detail: string;
}

/**
 * Whether the business is open right now, from its weekly hours. Null when it has no hours at all,
 * so the page says nothing instead of "closed" forever. Blocks (a holiday) are not taken into account.
 */
export function openState(days: OpeningDay[] | undefined, timeZone: string, now: Date = new Date()): OpenState | null {
  if (!days?.some((day) => day.windows.length > 0)) return null;
  const { weekday, minute } = localNow(timeZone, now);
  const windowsOf = (offset: number) => days.find((day) => day.weekday === (weekday + offset) % 7)?.windows ?? [];

  const current = windowsOf(0).find((window) => toMinutes(window.opens) <= minute && minute < toMinutes(window.closes));
  if (current) {
    // Open until midnight and again from midnight: say when it really closes.
    const tomorrow = windowsOf(1)[0];
    const closes = current.closes === "24:00" && tomorrow?.opens === "00:00" ? tomorrow.closes : current.closes;
    return { open: true, label: "Abierto ahora", detail: `Cierra ${atClock(closes)}` };
  }

  for (let offset = 0; offset < 8; offset += 1) {
    const next = windowsOf(offset).find((window) => offset > 0 || toMinutes(window.opens) > minute);
    if (!next) continue;
    const when = offset === 0 ? "hoy" : offset === 1 ? "mañana" : `el ${WEEKDAYS[(weekday + offset) % 7]}`;
    return { open: false, label: "Cerrado", detail: `Abre ${when} ${atClock(next.opens)}` };
  }
  return null;
}

/** "8:00 a 12:00 y 16:00 a 22:00", or "Cerrado". */
export function windowsText(day: OpeningDay): string {
  if (day.windows.length === 0) return "Cerrado";
  if (day.windows.length === 1 && day.windows[0]!.opens === "00:00" && toMinutes(day.windows[0]!.closes) === DAY_MINUTES) {
    return "Todo el día";
  }
  return day.windows.map((window) => `${window.opens} a ${clockText(window.closes)}`).join(" y ");
}
