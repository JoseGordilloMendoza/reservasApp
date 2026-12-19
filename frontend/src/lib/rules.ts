// The booking options a business can change, with the same limits the server enforces.

export type RuleKey =
  | "pending_hold_minutes"
  | "cancellation_notice_minutes"
  | "min_booking_notice_minutes"
  | "booking_horizon_days"
  | "slot_interval_minutes"
  | "buffer_minutes"
  | "max_active_bookings_per_customer"
  | "unverified_hold_minutes"
  | "max_active_bookings_unverified"
  | "auto_block_no_shows";

export interface Rule {
  key: RuleKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  unit: "minutes" | "days" | "count";
  /** What is counted, in singular and plural, when it is not bookings. */
  noun?: [string, string];
  /** The usual values, one touch away; any other can still be typed. */
  options: number[];
  /** How 0 reads among the options, when it is one of them. */
  zeroOption?: string;
  /** What 0 means, when it is allowed although below the minimum. */
  zero?: string;
  /** Only meaningful when the owner confirms each booking by hand. */
  manualOnly?: boolean;
}

export const RULES: Rule[] = [
  {
    key: "pending_hold_minutes",
    options: [30, 60, 120, 720],
    label: "Tiempo para confirmar",
    hint: "Si no respondes en este tiempo, el horario se libera solo.",
    min: 5,
    max: 10080,
    unit: "minutes",
    manualOnly: true,
  },
  {
    key: "unverified_hold_minutes",
    options: [15, 30, 60, 120],
    label: "Tiempo para confirmar a un cliente nuevo",
    hint: "Cuánto guarda el horario una reserva de alguien que aún no es de confianza. Más corto evita que una broma lo bloquee.",
    min: 5,
    max: 10080,
    unit: "minutes",
    manualOnly: true,
  },
  {
    key: "min_booking_notice_minutes",
    options: [0, 60, 120, 1440],
    zeroOption: "Sin aviso",
    label: "Anticipación mínima para reservar",
    hint: "Con cuánto tiempo de aviso como mínimo se puede reservar. 0 permite reservar para ahora mismo.",
    min: 0,
    max: 43200,
    unit: "minutes",
  },
  {
    key: "cancellation_notice_minutes",
    options: [0, 120, 720, 1440],
    zeroOption: "Hasta que empiece",
    label: "Anticipación para cancelar",
    hint: "Hasta cuánto antes puede cancelar el cliente una reserva confirmada.",
    min: 0,
    max: 43200,
    unit: "minutes",
  },
  {
    key: "booking_horizon_days",
    options: [7, 15, 30, 60],
    label: "Días hacia adelante",
    hint: "Hasta cuántos días de anticipación se puede reservar.",
    min: 1,
    max: 365,
    unit: "days",
  },
  {
    key: "slot_interval_minutes",
    options: [0, 15, 30, 60],
    zeroOption: "Automático",
    label: "Cada cuánto empieza un horario",
    hint: "Con 0, un servicio de 30 minutos sale a las 8:00, 8:30, 9:00. Con 60, todos empiezan a la hora en punto.",
    min: 5,
    max: 240,
    unit: "minutes",
    zero: "Automático, según lo que dura cada servicio",
  },
  {
    key: "buffer_minutes",
    options: [0, 5, 10, 15],
    zeroOption: "Sin descanso",
    label: "Descanso entre reservas",
    hint: "Tiempo libre después de cada reserva, por ejemplo para limpiar. 0 si no hace falta.",
    min: 0,
    max: 240,
    unit: "minutes",
  },
  {
    key: "max_active_bookings_per_customer",
    options: [1, 2, 3, 5],
    label: "Reservas activas por cliente",
    hint: "Cuántas reservas pendientes o confirmadas puede tener a la vez un mismo cliente.",
    min: 1,
    max: 50,
    unit: "count",
  },
  {
    key: "max_active_bookings_unverified",
    options: [1, 2, 3],
    label: "Reservas activas de un cliente nuevo",
    hint: "Lo mismo, para alguien que aún no es de confianza: una primera reserva, o quien ya faltó una vez.",
    min: 1,
    max: 50,
    unit: "count",
  },
  {
    key: "auto_block_no_shows",
    options: [0, 1, 2, 3],
    zeroOption: "Nunca",
    label: "Bloquear a quien falta",
    hint: "Cuántas veces puede no presentarse un cliente antes de que se bloquee solo. Con 0 no se bloquea a nadie.",
    min: 0,
    max: 20,
    unit: "count",
    noun: ["falta", "faltas"],
  },
];

export type RuleGroupId = "confirm" | "times" | "cancel" | "limits";

/** The rules by what they are about, so the page is four lines to read and not ten fields to fill. */
export const RULE_GROUPS: { id: RuleGroupId; title: string; keys: RuleKey[] }[] = [
  { id: "confirm", title: "Confirmación", keys: ["pending_hold_minutes", "unverified_hold_minutes"] },
  {
    id: "times",
    title: "Horarios",
    keys: ["buffer_minutes", "slot_interval_minutes", "min_booking_notice_minutes", "booking_horizon_days"],
  },
  { id: "cancel", title: "Cancelación", keys: ["cancellation_notice_minutes"] },
  {
    id: "limits",
    title: "Límites y faltas",
    keys: ["max_active_bookings_per_customer", "max_active_bookings_unverified", "auto_block_no_shows"],
  },
];

const ruleFor = (key: RuleKey) => RULES.find((rule) => rule.key === key)!;

/** A value as an option reads: "30 min", "1 día", "Sin descanso". */
export const optionText = (rule: Rule, value: number) =>
  value === 0 && rule.zeroOption ? rule.zeroOption : describeValue(rule, String(value));

/** What a group says now, in one line, for when it is closed. */
export function groupSummary(id: RuleGroupId, texts: Record<string, string>, mode: string): string {
  const says = (key: RuleKey) => {
    const text = texts[key] ?? "";
    return /^\d+$/.test(text.trim()) ? optionText(ruleFor(key), Number(text)) : "?";
  };
  switch (id) {
    case "confirm":
      if (mode === "automatic") return "Todas se confirman solas";
      return `${mode === "trusted" ? "Solo las de confianza se confirman solas" : "Tú confirmas cada una"}; tienes ${says("pending_hold_minutes")} para responder`;
    case "times": {
      const rest = Number(texts.buffer_minutes) === 0 ? "Sin descanso entre reservas" : `${says("buffer_minutes")} de descanso`;
      return `${rest}; se reserva hasta ${says("booking_horizon_days")} adelante`;
    }
    case "cancel":
      return Number(texts.cancellation_notice_minutes) === 0
        ? "El cliente puede cancelar hasta que empiece"
        : `El cliente puede cancelar hasta ${says("cancellation_notice_minutes")} antes`;
    case "limits": {
      const block = Number(texts.auto_block_no_shows) === 0 ? "no se bloquea a nadie por faltar" : `se bloquea a las ${says("auto_block_no_shows")}`;
      return `Hasta ${says("max_active_bookings_per_customer")} por cliente; ${block}`;
    }
  }
}

/** 90 -> "1 h 30 min", 1440 -> "1 día", 4320 -> "3 días". */
export function describeMinutes(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "1 día" : `${days} días`;
  }
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A readable echo of what was typed, shown under the field. Empty when it is not a number. */
export function describeValue(rule: Rule, text: string): string {
  if (text.trim() === "" || !/^\d+$/.test(text.trim())) return "";
  const value = Number(text);
  if (value === 0 && rule.zero) return rule.zero;
  if (rule.unit === "minutes") return describeMinutes(value);
  if (rule.unit === "days") return value === 1 ? "1 día" : `${value} días`;
  const [one, many] = rule.noun ?? ["reserva", "reservas"];
  return value === 1 ? `1 ${one}` : `${value} ${many}`;
}

/** The complaint about a typed value, or null when it is fine. */
export function ruleError(rule: Rule, text: string): string | null {
  const clean = text.trim();
  if (!/^\d+$/.test(clean)) return "Escribe un número entero.";
  const value = Number(clean);
  if (value === 0 && rule.zero) return null;
  if (value < rule.min && rule.zero) return `Debe ser 0 (automático) o al menos ${rule.min}.`;
  if (value < rule.min) return `Debe ser al menos ${rule.min}.`;
  if (value > rule.max) return `Debe ser como máximo ${rule.max}.`;
  return null;
}
