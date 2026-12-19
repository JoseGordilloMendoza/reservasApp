// Regular customers (D141): how a weekly deal reads, and the dates around it.

import { formatDayKey, formatTime, relativeDay } from "./dates";
import { formatPrice } from "./format";
import { weekdaysText } from "./rental";
import type { Series } from "./panelTypes";
import { whatsappLink } from "./whatsapp";

const clock = (time: string) => time.slice(0, 5);

/** "lun y mié de 18:00 a 19:30" */
export const dealWhen = (deal: Pick<Series, "weekdays" | "start_time" | "end_time">) =>
  `${weekdaysText(deal.weekdays)} de ${clock(deal.start_time)} a ${clock(deal.end_time)}`;

/** "S/ 200 al mes", "S/ 45 por fecha", "Precio usual por fecha". */
export function dealPrice(deal: Pick<Series, "billing" | "price">): string {
  const price = formatPrice(deal.price);
  if (deal.billing === "month") return `${price ?? "S/ 0"} al mes`;
  return price ? `${price} por fecha` : "Precio usual por fecha";
}

/** "2026-12-14" + 3 -> "2027-03-13": the day before, so three months are three months. Ends with the month if it is shorter. */
export function monthsFrom(key: string, months: number): string {
  const [year = 1970, month = 1, day = 1] = key.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)) - 24 * 3_600_000);
  return end.toISOString().slice(0, 10);
}

/** "2026-12-01" -> "diciembre de 2026" */
export function monthName(key: string): string {
  const [year = 1970, month = 1] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("es-PE", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export const datesText = (count: number) => (count === 1 ? "1 fecha" : `${count} fechas`);

/** The deal in a message for its customer, ready to send. */
export function dealMessage(deal: Series, business: string, timeZone: string): string | null {
  const name = deal.customer.name.trim().split(/\s+/)[0] ?? "";
  const next = deal.next_at
    ? ` Tu próxima fecha es ${relativeDay(deal.next_at, timeZone).toLowerCase()} a las ${formatTime(deal.next_at, timeZone)}.`
    : "";
  return whatsappLink(
    deal.customer.phone,
    `Hola ${name}, tu horario fijo en ${business} quedó reservado: ${deal.resource.name}, ${dealWhen(deal)}, ` +
      `hasta el ${formatDayKey(deal.ends_on)}. ${dealPrice(deal)}.${next} Si alguna fecha no puedes venir, avísanos por aquí.`,
  );
}

/** To talk about going on before it ends. */
export function renewalMessage(deal: Series, business: string): string | null {
  const name = deal.customer.name.trim().split(/\s+/)[0] ?? "";
  return whatsappLink(
    deal.customer.phone,
    `Hola ${name}, tu horario fijo en ${business} (${dealWhen(deal)}) termina el ${formatDayKey(deal.ends_on)}. ¿Quieres que lo renovemos?`,
  );
}
