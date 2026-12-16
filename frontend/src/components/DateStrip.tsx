import { useState } from "react";

interface Props {
  days: string[];
  available: Set<string>;
  selected: string | null;
  onSelect: (day: string) => void;
}

const monthName = new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
const dayName = new Intl.DateTimeFormat("es-PE", { dateStyle: "full", timeZone: "UTC" });
// Only the first letter: "diciembre de 2026" reads "Diciembre de 2026", not "Diciembre De 2026".
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function DateStrip({ days, available, selected, onSelect }: Props) {
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  const [view, setView] = useState<string>();
  const month = view && months.includes(view) ? view : selected?.slice(0, 7) ?? months[0];
  if (!month) return null;
  const index = months.indexOf(month);
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();

  return (
    <section aria-label="Calendario" className="grid gap-2 rounded-box border border-edge bg-surface p-1 sm:p-3">
      <div className="flex items-center justify-between gap-1">
        <button type="button" aria-label="Mes anterior" disabled={index <= 0} onClick={() => setView(months[index - 1])} className="size-12 rounded-xl disabled:opacity-40">‹</button>
        <p aria-live="polite" className="text-center font-bold">{capitalized(monthName.format(first))}</p>
        <button type="button" aria-label="Mes siguiente" disabled={index >= months.length - 1} onClick={() => setView(months[index + 1])} className="size-12 rounded-xl disabled:opacity-40">›</button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-sm text-muted">
        {["L", "M", "X", "J", "V", "S", "D"].map((label) => <span key={label}>{label}</span>)}
      </div>
      <div role="group" aria-label="Día" className="grid grid-cols-7 text-center">
        {Array.from({ length: offset }, (_, position) => <span key={`blank-${position}`} />)}
        {Array.from({ length: last }, (_, position) => {
          const number = position + 1;
          const day = `${month}-${String(number).padStart(2, "0")}`;
          const open = available.has(day);
          const active = selected === day;
          return (
            <button
              key={day}
              type="button"
              disabled={!open}
              aria-pressed={active}
              aria-label={`${dayName.format(new Date(`${day}T00:00:00Z`))}${open ? "" : days.includes(day) ? ", sin horarios" : ", fuera del periodo de consulta"}`}
              onClick={() => onSelect(day)}
              className={`min-h-12 min-w-0 rounded-xl text-sm font-semibold ${active ? "bg-accent text-on-accent" : open ? "bg-tint text-text" : "text-muted opacity-55"}`}
            >
              {number}
            </button>
          );
        })}
      </div>
    </section>
  );
}
