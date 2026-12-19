// The service form: what is typed, what is wrong with it, and what the API gets.

import { weekdaysText } from "./rental";
import type { RentalRate, ServiceKind } from "./types";

/** A price per hour for some days and hours, as typed. "00:00" as an end is midnight. */
export interface RateValues {
  weekdays: number[];
  from: string;
  to: string;
  price: string;
}

export interface ServiceValues {
  /** A resource id; only chosen when the service is created. */
  resource: string;
  /** Other spaces to create the same service in, at once (D143). */
  alsoIn: number[];
  name: string;
  /** By appointment, or by time (D135). By time the duration is the shortest booking and the price is per hour. */
  kind: ServiceKind;
  duration: string;
  longest: string;
  block: "30" | "60";
  rates: RateValues[];
  /** In soles. Empty means the service has no reference price. */
  price: string;
  /** A few words for the customer (D128). */
  description: string;
  /** What it includes, one item per line. */
  includes: string;
}

export type ServiceErrors = Partial<Record<keyof ServiceValues, string>>;

export const MIN_DURATION = 5;
export const MAX_DURATION = 1440;
export const MAX_DESCRIPTION = 300;
export const MAX_INCLUDES = 8;
export const MAX_INCLUDE_LENGTH = 80;

/** The lines of "what it includes", tidied, without the empty ones. */
export const includesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter(Boolean);

/** "60", "60.5" and "60,50" are all fine; the comma is how many people type decimals. */
const PRICE = /^\d{1,6}([.,]\d{1,2})?$/;

const priceOf = (text: string) => Number(text.trim().replace(",", ".")).toFixed(2);

const minutesOf = (clock: string, isEnd = false) => {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  const total = hours * 60 + minutes;
  return isEnd && total === 0 ? 24 * 60 : total;
};

export const MAX_RATES = 20;
/** A first rate to start from: the dearer nights of the week. */
export const NEW_RATE: RateValues = { weekdays: [0, 1, 2, 3, 4], from: "19:00", to: "00:00", price: "" };

/** The first thing wrong with the rates, in words; the server checks the same. */
export function ratesError(rates: RateValues[]): string | undefined {
  if (rates.length > MAX_RATES) return `Puedes tener hasta ${MAX_RATES} tarifas.`;
  for (const [index, rate] of rates.entries()) {
    const which = `Tarifa ${index + 1}`;
    if (rate.weekdays.length === 0) return `${which}: elige al menos un día.`;
    if (!rate.from || !rate.to) return `${which}: pon desde y hasta qué hora.`;
    if (minutesOf(rate.to, true) <= minutesOf(rate.from)) {
      return `${which}: debe terminar después de empezar. Si pasa la medianoche, crea dos: hasta las 00:00 y desde las 00:00.`;
    }
    if (!PRICE.test(rate.price.trim())) return `${which}: escribe el precio por hora, por ejemplo 80.`;
    for (const [before, other] of rates.slice(0, index).entries()) {
      const shared = rate.weekdays.filter((day) => other.weekdays.includes(day));
      const crossed =
        minutesOf(rate.from) < minutesOf(other.to, true) && minutesOf(rate.to, true) > minutesOf(other.from);
      if (shared.length > 0 && crossed) {
        return `Las tarifas ${before + 1} y ${index + 1} se cruzan (${weekdaysText(shared)}). Cada hora puede tener un solo precio.`;
      }
    }
  }
  return undefined;
}

/** Lengths to choose from, in whole blocks, up to `max`; a saved one that is longer stays in the list. */
export function lengthsFor(block: number, max: number, current: string): number[] {
  const lengths = Array.from({ length: Math.floor(max / block) }, (_, index) => (index + 1) * block);
  const own = Number(current);
  if (own > max && own % block === 0) lengths.push(own);
  return lengths;
}

/** The same values in whole blocks, with the longest booking never below the shortest. */
export function fitToBlocks(values: ServiceValues): ServiceValues {
  const block = Number(values.block);
  const round = (minutes: number) => Math.max(block, Math.ceil(minutes / block) * block);
  const shortest = round(Number(values.duration) || block);
  return {
    ...values,
    duration: String(shortest),
    longest: String(Math.max(shortest, round(Number(values.longest) || 180))),
  };
}

/**
 * Whether a name sounds like renting by the hour ("Alquiler 2 horas"). As an appointment it needs one service per
 * length; by time, one is enough and the customer says how long.
 */
export const soundsLikeRental = (name: string) =>
  /\balquiler|\b\d+\s*(h|hr|hrs|hora|horas)\b|\bpor horas?\b|\bmedia hora\b/i.test(name);

/** The rates of a saved service, as the form edits them. */
export const rateValues = (rates: RentalRate[] | undefined): RateValues[] =>
  (rates ?? []).map((rate) => ({
    weekdays: rate.weekdays,
    from: rate.starts_at.slice(0, 5),
    to: rate.ends_at.slice(0, 5),
    price: priceText(rate.price_per_hour),
  }));

export function validateService(values: ServiceValues, { creating }: { creating: boolean }): ServiceErrors {
  const errors: ServiceErrors = {};

  if (creating && !values.resource) errors.resource = "Elige el espacio.";
  if (!values.name.trim()) errors.name = "Escribe el nombre del servicio.";

  const duration = values.duration.trim();
  if (!/^\d+$/.test(duration)) {
    errors.duration = "Escribe los minutos, con un número entero.";
  } else if (Number(duration) < MIN_DURATION || Number(duration) > MAX_DURATION) {
    errors.duration = `Debe durar entre ${MIN_DURATION} y ${MAX_DURATION} minutos.`;
  }

  if (values.kind === "rental" && !errors.duration) {
    if (Number(values.longest) < Number(duration)) errors.longest = "El máximo no puede ser menor que el mínimo.";
    const rates = ratesError(values.rates);
    if (rates) errors.rates = rates;
  }

  const price = values.price.trim();
  if (price !== "" && !PRICE.test(price)) errors.price = "Escribe el precio en soles, por ejemplo 60 o 45.50.";

  if (values.description.trim().length > MAX_DESCRIPTION) errors.description = `Escribe hasta ${MAX_DESCRIPTION} letras.`;
  const items = includesOf(values.includes);
  if (items.length > MAX_INCLUDES) errors.includes = `Escribe hasta ${MAX_INCLUDES} cosas, una por línea.`;
  else if (items.some((item) => item.length > MAX_INCLUDE_LENGTH)) errors.includes = `Cada línea puede tener hasta ${MAX_INCLUDE_LENGTH} letras.`;

  return errors;
}

/** What the API receives. Call it only with values that passed `validateService`. */
export function serviceInput(values: ServiceValues, { creating }: { creating: boolean }) {
  const price = values.price.trim();
  // The space chosen above may have been ticked before it was chosen.
  const alsoIn = values.alsoIn.filter((id) => String(id) !== values.resource);
  return {
    ...(creating ? { resource_id: Number(values.resource) } : {}),
    ...(creating && alsoIn.length > 0 ? { also_in: alsoIn } : {}),
    name: values.name.trim(),
    kind: values.kind,
    duration_minutes: Number(values.duration.trim()),
    ...(values.kind === "rental"
      ? {
          max_duration_minutes: Number(values.longest),
          block_minutes: values.block === "60" ? (60 as const) : (30 as const),
          rates: values.rates.map((rate) => ({
            weekdays: [...rate.weekdays].sort((a, b) => a - b),
            starts_at: rate.from,
            ends_at: rate.to,
            price_per_hour: priceOf(rate.price),
          })),
        }
      : {}),
    reference_price: price === "" ? null : priceOf(price),
    description: values.description.trim(),
    includes: includesOf(values.includes).join("\n"),
  };
}

/** "60.00" -> "60", "45.50" -> "45.50": how a price is shown in the form. */
export function priceText(price: string | null): string {
  if (price === null || price === "") return "";
  const amount = Number(price);
  if (Number.isNaN(amount)) return "";
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}
