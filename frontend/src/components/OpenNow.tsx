import { useEffect, useState } from "react";

import { openState } from "../lib/hours";
import type { OpenOverride, OpeningDay } from "../lib/types";

/** Checks the clock once a minute, so the page does not keep saying "open" after closing time. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

interface Props {
  days: OpeningDay[] | undefined;
  timeZone: string;
  /** What the owner set by hand for today, which wins over the hours (D127). */
  override?: OpenOverride | null;
  className?: string;
}

/** "Abierto ahora · Cierra a las 22:00". Nothing when the business has no hours and set nothing by hand. */
export function OpenNow({ days, timeZone, override = null, className = "" }: Props) {
  const state = openState(days, timeZone, useNow(), override);
  if (!state) return null;

  return (
    <p className={`inline-flex min-h-[36px] w-fit flex-wrap items-center gap-x-2 rounded-2xl border border-edge bg-surface px-3 py-1 text-sm text-text ${className}`}>
      <span
        aria-hidden="true"
        className={`size-2.5 shrink-0 rounded-full ${state.open ? "bg-line motion-safe:animate-pulse" : "border-2 border-edge-strong"}`}
      />
      <span className="font-bold">{state.label}</span>
      {state.detail && (
        <>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{state.detail}</span>
        </>
      )}
    </p>
  );
}
