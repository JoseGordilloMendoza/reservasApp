import { Check, Prohibit } from "@phosphor-icons/react";

import { formatDayKeyWithYear, weekdayShort } from "../../lib/dates";
import type { SeriesDate } from "../../lib/panelTypes";
import { datesText, monthsFrom } from "../../lib/series";
import { Field } from "../Field";

const LENGTHS: { months: number; label: string }[] = [
  { months: 1, label: "1 mes" },
  { months: 3, label: "3 meses" },
  { months: 6, label: "6 meses" },
  { months: 12, label: "1 año" },
];

const CHIP = "press min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold ";
const chip = (on: boolean) => CHIP + (on ? "border-accent bg-accent text-on-accent" : "border-edge-strong bg-surface text-text");

/** Until when a deal goes: the usual lengths at one touch, or any day. */
export function UntilField({ from, value, error, onChange }: { from: string; value: string; error?: string; onChange: (day: string) => void }) {
  return (
    <div className="grid gap-2.5">
      <Field label="Hasta el" type="date" min={from} value={value} error={error} onChange={(event) => onChange(event.target.value)} />
      <div role="group" aria-label="Duración usual" className="flex flex-wrap gap-2">
        {LENGTHS.map(({ months, label }) => {
          const day = monthsFrom(from, months);
          return (
            <button key={months} type="button" aria-pressed={value === day} onClick={() => onChange(day)} className={chip(value === day)}>
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const WHY: Record<SeriesDate["state"], string> = { free: "", taken: "Ocupada", blocked: "Bloqueada" };

/** Every date of the deal. The taken ones are left out by themselves and said; a free one can be left out with a touch. */
export function DateChoice({ dates, left, onToggle }: { dates: SeriesDate[]; left: string[]; onToggle: (day: string) => void }) {
  const busy = dates.filter((each) => each.state !== "free").length;
  const booked = dates.filter((each) => each.state === "free" && !left.includes(each.date)).length;

  return (
    <div className="grid gap-3">
      <p role="status" className="font-semibold">
        Se reservan {datesText(booked)}.
        {busy > 0 && (
          <span className="text-danger">
            {" "}
            {busy === 1 ? "1 no está libre y se salta." : `${busy} no están libres y se saltan.`}
          </span>
        )}
      </p>
      <ul className="grid max-h-[22rem] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3" tabIndex={0} aria-label="Fechas">
        {dates.map((each) => {
          const free = each.state === "free";
          const on = free && !left.includes(each.date);
          return (
            <li key={each.date}>
              <button
                type="button"
                disabled={!free}
                aria-pressed={on}
                onClick={() => onToggle(each.date)}
                className={
                  "flex min-h-[48px] w-full items-center gap-2 rounded-xl border px-3 text-left text-sm font-semibold " +
                  (on
                    ? "press border-accent bg-accent-soft text-text"
                    : free
                      ? "press border-dashed border-edge-strong bg-surface text-muted"
                      : "hatch border-edge bg-paper text-muted")
                }
              >
                {on ? <Check aria-hidden="true" weight="bold" className="shrink-0" /> : <Prohibit aria-hidden="true" className="shrink-0" />}
                <span className="min-w-0">
                  <span className={`block ${on ? "" : "line-through"}`}>
                    {weekdayShort(each.date).toLowerCase()} {formatDayKeyWithYear(each.date).replace(/ \d{4}$/, "")}
                  </span>
                  {!free && <span className="block text-xs">{WHY[each.state]}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">Toca una fecha para saltarla, por ejemplo un feriado.</p>
    </div>
  );
}
