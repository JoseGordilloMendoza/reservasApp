import { useEffect, useState } from "react";

import { format12h, openState } from "../lib/hours";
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
  variant?: "pill" | "inline";
  className?: string;
}

function formatDetail12h(detail: string): string {
  return detail.replace(/\b(\d{2}:\d{2})\b/g, (_, clock) => format12h(clock));
}

/** "Abierto ahora · Cierra a las 22:00" (pill) or "● Abierto | Cierra a las 8pm" (inline). */
export function OpenNow({ days, timeZone, override = null, variant = "pill", className = "" }: Props) {
  const state = openState(days, timeZone, useNow(), override);
  if (!state) return null;

  if (variant === "inline") {
    const label = state.open ? "Abierto" : state.label;
    const detail = state.detail ? formatDetail12h(state.detail) : null;
    return (
      <p className={`inline-flex flex-wrap items-center gap-x-2 text-sm text-text ${className}`}>
        <span
          aria-hidden="true"
          className={`size-2.5 shrink-0 rounded-full ${state.open ? "bg-success motion-safe:animate-pulse" : "border-2 border-edge-strong bg-transparent"}`}
        />
        <span className={state.open ? "font-bold text-success" : "font-bold text-muted"}>{label}</span>
        {detail && (
          <>
            <span aria-hidden="true" className="text-muted">|</span>
            <span className="whitespace-nowrap text-muted">{detail}</span>
          </>
        )}
      </p>
    );
  }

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
