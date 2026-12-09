import { Link } from "react-router-dom";

import { formatTime } from "../lib/dates";
import { STATUS_LABEL } from "../lib/status";
import type { BookingStatus } from "../lib/types";

interface Props {
  to: string;
  business: string;
  service: string;
  startsAt: string;
  timeZone: string;
  status: BookingStatus;
}

const part = (iso: string, timeZone: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-PE", { timeZone, ...options }).format(new Date(iso)).replace(".", "");

/**
 * One booking in "Mis reservas", the way booking apps show it (D133): a calendar leaf with the day, then the place,
 * what and when, and its state. The whole card opens the ticket.
 */
export function BookingTile({ to, business, service, startsAt, timeZone, status }: Props) {
  const done = status !== "pending" && status !== "confirmed";
  return (
    <Link
      to={to}
      className="press flex items-center gap-4 rounded-box border border-edge bg-surface p-3 pr-4 shadow-card-sm"
    >
      <span
        aria-hidden="true"
        className={`grid w-16 shrink-0 justify-items-center rounded-xl py-2 leading-none ${done ? "bg-paper text-text" : "bg-accent text-on-accent"}`}
      >
        <span className="text-[11px] font-bold uppercase tracking-wide">{part(startsAt, timeZone, { weekday: "short" })}</span>
        <span className="font-display text-2xl font-bold">{part(startsAt, timeZone, { day: "numeric" })}</span>
        <span className="text-[11px] font-bold uppercase tracking-wide">{part(startsAt, timeZone, { month: "short" })}</span>
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate font-display text-lg font-bold leading-tight">{business}</span>
        <span className="truncate text-sm text-muted">{service}</span>
        <span className="font-mono text-sm font-bold">
          <span className="sr-only">{part(startsAt, timeZone, { weekday: "long", day: "numeric", month: "long" })}, </span>
          {formatTime(startsAt, timeZone)}
        </span>
      </span>
      <span className="shrink-0 rounded-full border border-current px-2 py-1 font-display text-xs font-bold">{STATUS_LABEL[status]}</span>
    </Link>
  );
}

/** Upcoming (still to happen and not called off) first, soonest on top; the rest after, newest first. */
export function splitByTime<T>(items: T[], startsAt: (item: T) => string, endsAt: (item: T) => string, live: (item: T) => boolean, now = Date.now()) {
  const time = (item: T) => new Date(startsAt(item)).getTime();
  const upcoming = items.filter((item) => live(item) && new Date(endsAt(item)).getTime() >= now).sort((a, b) => time(a) - time(b));
  const past = items.filter((item) => !upcoming.includes(item)).sort((a, b) => time(b) - time(a));
  return { upcoming, past };
}
