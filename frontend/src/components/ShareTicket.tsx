import { ImageSquare } from "@phosphor-icons/react";
import { useState } from "react";

import { notify } from "../lib/feedback";
import { ticketFile } from "../lib/ticketImage";
import type { BookingDetails } from "../lib/types";
import { Button } from "./Button";

/** Whether this browser can hand a file to WhatsApp and the rest (phones, mostly). */
function canShare(file: File): boolean {
  return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Sends the ticket as a picture (D147): on a phone it opens the menu to share, with WhatsApp in it; elsewhere the
 * picture is downloaded. Nothing leaves the device until the person chooses where to send it.
 */
export function ShareTicket({ booking, timeZone, category }: { booking: BookingDetails; timeZone: string; category: string | null }) {
  const [busy, setBusy] = useState(false);

  async function share() {
    setBusy(true);
    try {
      const file = await ticketFile(booking, timeZone, category);
      if (!file) {
        notify("Este navegador no puede crear la imagen. Toma una captura del boleto.");
        return;
      }
      if (canShare(file)) {
        try {
          await navigator.share({ files: [file], title: `Boleto de ${booking.business.name}` });
        } catch (error) {
          // Closing the menu is not a failure; anything else falls back to keeping the picture.
          if (error instanceof DOMException && error.name === "AbortError") return;
          download(file);
          notify("Guardamos la imagen del boleto");
        }
        return;
      }
      download(file);
      notify("Guardamos la imagen del boleto. Envíala por WhatsApp desde tus archivos.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="plain" onClick={share} busy={busy} busyLabel="Preparando la imagen">
      <ImageSquare aria-hidden="true" />
      Enviar boleto como imagen
    </Button>
  );
}
