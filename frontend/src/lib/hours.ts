import type { OpenOverride, OpeningDay } from "./types";

/** Monday first, like the API. */
export const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

const DAY_MINUTES = 24 * 60;

const toMinutes = (clock: string) => {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};

/** "22:00" -> "10pm", "08:30" -> "8:30am", "24:00" -> "medianoche". */
export function format12h(clock: string): string {
  if (clock === "24:00" || clock === "medianoche") return "medianoche";
  const [hStr = "0", mStr = "0"] = clock.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h)) return clock;
  const period = h >= 12 ? "pm" : "am";
  const hour12 = h % 12 || 12;
  return m === 0 ? `${hour12}${period}` : `${hour12}:${String(m).padStart(2, "0")}${period}`;
}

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
  /** "Abierto ahora", "Cerrado" or "Cerrado hoy". */
  label: string;
  /** "Cierra a las 22:00", "Abre hoy a las 16:00", "Abre mañana a las 8:00", "Abre el lunes a las 8:00"; null when there is nothing to add. */
  detail: string | null;
}

/**
 * Whether the business is open right now. What the owner set by hand for today wins (D127); otherwise the
 * weekly hours decide. Null when there is neither, so the page says nothing instead of "closed" forever.
 * Blocks (a holiday) are not taken into account: for that day the owner can say "closed" by hand.
 */
export function openState(
  days: OpeningDay[] | undefined,
  timeZone: string,
  now: Date = new Date(),
  override: OpenOverride | null = null,
): OpenState | null {
  const hasHours = Boolean(days?.some((day) => day.windows.length > 0));
  if (!hasHours && !override) return null;
  const { weekday, minute } = localNow(timeZone, now);
  const windowsOf = (offset: number) => days?.find((day) => day.weekday === (weekday + offset) % 7)?.windows ?? [];
  const realClose = (window: { closes: string }) => {
    // Open until midnight and again from midnight: say when it really closes.
    const tomorrow = windowsOf(1)[0];
    return window.closes === "24:00" && tomorrow?.opens === "00:00" ? tomorrow.closes : window.closes;
  };

  const current = windowsOf(0).find((window) => toMinutes(window.opens) <= minute && minute < toMinutes(window.closes));

  if (override === "open") {
    // Opened by hand: the closing time is the end of today's last window that has not ended, if any.
    const last = windowsOf(0).filter((window) => toMinutes(window.closes) > minute).at(-1);
    return { open: true, label: "Abierto ahora", detail: last ? `Cierra ${atClock(realClose(last))}` : null };
  }
  if (override === "closed") {
    return { open: false, label: "Cerrado hoy", detail: hasHours ? nextOpening(windowsOf, weekday, minute, 1) : null };
  }

  if (current) return { open: true, label: "Abierto ahora", detail: `Cierra ${atClock(realClose(current))}` };
  return { open: false, label: "Cerrado", detail: nextOpening(windowsOf, weekday, minute, 0) };
}

/** "Abre mañana a las 08:00", looking from `fromOffset` days ahead (0 is later today). */
function nextOpening(
  windowsOf: (offset: number) => OpeningDay["windows"],
  weekday: number,
  minute: number,
  fromOffset: number,
): string | null {
  for (let offset = fromOffset; offset < 8; offset += 1) {
    const next = windowsOf(offset).find((window) => offset > 0 || toMinutes(window.opens) > minute);
    if (!next) continue;
    const when = offset === 0 ? "hoy" : offset === 1 ? "mañana" : `el ${WEEKDAYS[(weekday + offset) % 7]}`;
    return `Abre ${when} ${atClock(next.opens)}`;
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
