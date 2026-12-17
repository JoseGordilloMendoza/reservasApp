import { formatTime } from "../lib/dates";
import { formatDuration, formatPrice } from "../lib/format";
import type { RentalDay, Slot } from "../lib/types";

interface Props {
  slots: Slot[];
  timeZone: string;
  selected: string | null;
  onSelect: (startsAt: string) => void;
  /** Start of the earliest slot on offer, tagged so the nearest option is obvious. */
  nearest: string | null;
}

/** Free times as entries. The earliest one carries a small tag. */
export function SlotGrid({ slots, timeZone, selected, onSelect, nearest }: Props) {
  return (
    <div role="radiogroup" aria-label="Hora" className="grid grid-cols-3 gap-3 sm:grid-cols-4">
      {slots.map((slot) => {
        const active = slot.starts_at === selected;
        const time = formatTime(slot.starts_at, timeZone);
        const isNearest = slot.starts_at === nearest;

        return (
          <button
            key={slot.starts_at}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={isNearest ? `${time}, el más cercano` : time}
            onClick={() => onSelect(slot.starts_at)}
            className={
              "press relative min-h-[60px] rounded-box border border-edge font-mono text-xl font-bold " +
              (active ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
            }
          >
            {time}
            {isNearest && (
              <span
                aria-hidden="true"
                className="absolute -right-2 -top-3 rounded-lg border border-edge bg-line px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase leading-none tracking-wide text-paper"
              >
                Próximo
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export type DayBlock = RentalDay["blocks"][number];

interface BlockGridProps {
  blocks: DayBlock[];
  blockMinutes: number;
  timeZone: string;
  selectedStarts: string[];
  onToggle: (startsAt: string) => void;
}

/**
 * Multi-select time range buttons (e.g. "08:00 - 08:30", "08:30 - 09:00") with a live Total summary
 * summing all selected blocks (including non-contiguous selections).
 */
export function BlockGrid({ blocks, blockMinutes, timeZone, selectedStarts, onToggle }: BlockGridProps) {
  const selectedSet = new Set(selectedStarts);
  const selectedBlocks = blocks.filter((b) => selectedSet.has(b.starts_at) && b.state === "free");
  const totalMinutes = selectedBlocks.length * blockMinutes;
  const allHavePrice =
    selectedBlocks.length > 0 &&
    selectedBlocks.every((b) => b.price !== undefined && b.price !== null && Number.isFinite(Number(b.price)));
  const totalPrice = allHavePrice
    ? formatPrice(selectedBlocks.reduce((acc, b) => acc + Number(b.price), 0).toFixed(2))
    : null;

  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Horarios por bloque" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {blocks.map((block) => {
          const startLabel = formatTime(block.starts_at, timeZone);
          const endLabel = formatTime(block.ends_at, timeZone);
          const rangeLabel = `${startLabel} - ${endLabel}`;
          const active = selectedSet.has(block.starts_at) && block.state === "free";
          const disabled = block.state !== "free";

          return (
            <button
              key={block.starts_at}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              aria-label={block.state === "taken" ? `${rangeLabel}, ocupado` : rangeLabel}
              onClick={() => onToggle(block.starts_at)}
              className={
                "press flex min-h-[54px] flex-col items-center justify-center rounded-box border px-2 py-2 font-mono text-sm font-bold " +
                (active
                  ? "border-accent bg-accent text-on-accent shadow-card"
                  : block.state === "taken"
                    ? "hatch border-edge bg-paper text-muted opacity-70"
                    : block.state === "unavailable"
                      ? "border-edge bg-paper text-muted opacity-45"
                      : "border-edge bg-surface text-text shadow-card-sm")
              }
            >
              <span>{rangeLabel}</span>
              {block.state === "taken" && (
                <span className="font-sans text-[10px] font-semibold uppercase tracking-wide">Ocupado</span>
              )}
            </button>
          );
        })}
      </div>

      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 rounded-box border border-edge bg-tint px-4 py-3"
      >
        <span className="text-sm font-semibold text-muted">
          {selectedBlocks.length === 0
            ? "Selecciona uno o más bloques de horario"
            : `${selectedBlocks.length} ${selectedBlocks.length === 1 ? "bloque seleccionado" : "bloques seleccionados"}`}
        </span>
        <span className="font-display text-base font-bold text-text">
          Total:{" "}
          <span className="font-mono">
            {totalMinutes > 0 ? formatDuration(totalMinutes) : "0 min"}
            {totalPrice ? ` · ${totalPrice}` : ""}
          </span>
        </span>
      </div>
    </div>
  );
}
