import { BellRinging } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "../lib/api";
import { bookingPath } from "../lib/bookingRef";
import type { BookingRef } from "../lib/bookingRef";
import { askForPush, pushSupport } from "../lib/push";
import { Button } from "./Button";

const keyFor = (ref: BookingRef) => `mireserva.avisos.${bookingPath(ref)}`;

const wasOn = (ref: BookingRef) => {
  try {
    return localStorage.getItem(keyFor(ref)) === "si" && pushSupport() === "ok" && Notification.permission === "granted";
  } catch {
    return false;
  }
};

/**
 * Lets a customer close the ticket and still hear the answer (D139). Offered only where it works with one tap:
 * asking someone to install a page for a single booking would be too much.
 */
export function TicketPush({ bookingRef, pending }: { bookingRef: BookingRef; pending: boolean }) {
  const [on, setOn] = useState(() => wasOn(bookingRef));
  const enable = useMutation({
    networkMode: "always",
    mutationFn: async () => api.savePushAt(bookingRef, await askForPush()),
    onSuccess: () => {
      try {
        localStorage.setItem(keyFor(bookingRef), "si");
      } catch {
        // It works the same; the button only appears again next time.
      }
      setOn(true);
    },
  });

  if (on) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm font-semibold">
        <BellRinging aria-hidden="true" className="shrink-0" />
        {pending ? "Te avisaremos en este dispositivo cuando el negocio responda." : "Te avisaremos en este dispositivo si algo cambia."}
      </p>
    );
  }
  if (pushSupport() !== "ok" && !enable.isError) return null;

  return (
    <div className="grid gap-1.5">
      <Button variant="plain" disabled={enable.isPending} onClick={() => enable.mutate()}>
        <BellRinging aria-hidden="true" />
        {enable.isPending ? "Activando" : pending ? "Avísame cuando respondan" : "Avísame si algo cambia"}
      </Button>
      {enable.isError && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {enable.error.message}
        </p>
      )}
    </div>
  );
}
