import { CheckCircle } from "@phosphor-icons/react";
import { useIsMutating } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useNotice } from "../lib/feedback";
import { Spinner } from "./Spinner";

/** Long enough for a normal answer; past it, silence makes people touch again or leave. */
const SLOW_MS = 4000;

/** Whether something sent has been waiting for an answer for a while. */
function useSlow(): boolean {
  const waiting = useIsMutating() > 0;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  return waiting && slow;
}

/** The line at the bottom that says what happened, or that it is still happening (D145). One for the whole app. */
export function Notices() {
  const notice = useNotice();
  const slow = useSlow();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 lg:bottom-8"
    >
      {slow ? (
        <p className="flex items-center gap-2.5 rounded-box bg-line px-4 py-3 font-semibold text-paper shadow-card">
          <Spinner />
          {navigator.onLine ? "Está tardando un poco. No cierres la página." : "Parece que no hay internet. Revisa tu conexión."}
        </p>
      ) : (
        notice && (
          <p
            key={notice.id}
            className="notice-in flex items-center gap-2.5 rounded-box bg-line px-4 py-3 font-semibold text-paper shadow-card"
          >
            <CheckCircle aria-hidden="true" weight="fill" size={22} className="shrink-0" />
            {notice.text}
          </p>
        )
      )}
    </div>
  );
}
