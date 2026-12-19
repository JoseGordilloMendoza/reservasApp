import { CaretRight, Repeat } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import { useSeriesList } from "../../lib/panelQueries";
import { datesText } from "../../lib/series";

/** On the panel's home, only when a regular customer is about to run out of dates: the moment to talk about renewing. */
export function SeriesEnding() {
  const ending = (useSeriesList().data ?? []).filter((deal) => deal.ending_soon);
  if (ending.length === 0) return null;

  return (
    <ul className="grid gap-3" aria-label="Clientes fijos por terminar">
      {ending.map((deal) => (
        <li key={deal.id}>
          <Link
            to={`/panel/fijos/${deal.id}`}
            className="press flex items-center gap-3 rounded-box border border-edge bg-tint p-4 text-text"
          >
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
              <Repeat size={22} weight="bold" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-bold leading-tight">
                A {deal.customer.name} {deal.remaining === 1 ? "le queda" : "le quedan"} {datesText(deal.remaining)}
              </span>
              <span className="block text-sm">¿Renovamos su horario fijo?</span>
            </span>
            <CaretRight aria-hidden="true" className="shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
