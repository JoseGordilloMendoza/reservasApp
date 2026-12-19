import { Minus, Plus } from "@phosphor-icons/react";

import { formatTime } from "../lib/dates";
import { formatDuration, formatPrice } from "../lib/format";
import { chosenEnd, endsFor, inChoice, minutesBetween, touchBlock } from "../lib/rental";
import type { RentalChoice } from "../lib/rental";
import type { RentalDay } from "../lib/types";

interface Props {
  day: RentalDay;
  /** The shortest booking, to say it before anything is chosen. */
  shortest: number;
  longest: number | null | undefined;
  timeZone: string;
  choice: RentalChoice | null;
  onChange: (choice: RentalChoice | null) => void;
}

const STEP = "press grid size-11 shrink-0 place-items-center rounded-full border border-edge-strong bg-surface text-text disabled:opacity-40";

/** The day in blocks, free and taken (RN-109). One stretch is picked: where it starts and how far it goes. */
export function RentalGrid({ day, shortest, longest, timeZone, choice, onChange }: Props) {
  // What is too soon to book says nothing useful; the day starts at the first hour that can still happen.
  const blocks = day.blocks.filter((block) => block.state !== "unavailable");
  const end = chosenEnd(day, choice);
  const ends = choice ? endsFor(day, choice.start) : [];
  const index = end ? ends.indexOf(end) : -1;
  const price = formatPrice(end?.price);
  const limits =
    longest && longest > shortest
      ? `De ${formatDuration(shortest)} a ${formatDuration(longest)}.`
      : `Dura ${formatDuration(shortest)}.`;
  const someOff = !choice && blocks.some((block) => block.state === "free" && !touchBlock(day, null, block));

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {choice ? "Toca una hora más tarde para alargar, o la primera para quitarla." : `Toca la hora en que empiezas. ${limits}`}
      </p>

      <div role="group" aria-label="Horas del día" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
        {blocks.map((block) => {
          const label = `${formatTime(block.starts_at, timeZone)} - ${formatTime(block.ends_at, timeZone)}`;
          const taken = block.state === "taken";
          const active = !taken && inChoice(choice, block);
          const next = taken ? undefined : touchBlock(day, choice, block);
          const off = next === undefined && !active;

          return (
            <button
              key={block.starts_at}
              type="button"
              disabled={off}
              aria-pressed={active}
              aria-label={taken ? `${label}, ocupado` : label}
              onClick={() => {
                if (next !== undefined) onChange(next);
              }}
              className={
                "flex min-h-[54px] flex-col items-center justify-center rounded-box border px-2 py-2 font-mono text-sm font-bold " +
                (active
                  ? "press border-accent bg-accent text-on-accent shadow-card"
                  : taken
                    ? "hatch border-edge bg-paper text-muted"
                    : off
                      ? "border-dashed border-edge bg-paper text-muted"
                      : "press border-edge bg-surface text-text shadow-card-sm")
              }
            >
              <span className="whitespace-nowrap">{label}</span>
              {taken && <span className="font-sans text-xs font-semibold">Ocupado</span>}
            </button>
          );
        })}
      </div>

      {someOff && (
        <p className="text-sm text-muted">
          En las horas con borde punteado no se puede empezar: no alcanza el tiempo o quedaría un hueco muy corto.
        </p>
      )}

      {choice && end && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box border border-edge bg-tint px-4 py-3">
          <p aria-live="polite" className="grid">
            <span className="font-mono text-lg font-bold">
              {formatTime(choice.start, timeZone)} a {formatTime(end.ends_at, timeZone)}
            </span>
            <span className="font-semibold">
              Total: {formatDuration(minutesBetween(choice.start, end.ends_at))}
              {price ? ` · ${price}` : ""}
            </span>
          </p>
          {ends.length > 1 && (
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Menos tiempo"
                disabled={index <= 0}
                onClick={() => onChange({ start: choice.start, end: ends[index - 1]!.ends_at })}
                className={STEP}
              >
                <Minus aria-hidden="true" weight="bold" />
              </button>
              <button
                type="button"
                aria-label="Más tiempo"
                disabled={index >= ends.length - 1}
                onClick={() => onChange({ start: choice.start, end: ends[index + 1]!.ends_at })}
                className={STEP}
              >
                <Plus aria-hidden="true" weight="bold" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
