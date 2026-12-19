import { WhatsappLogo, X } from "@phosphor-icons/react";

import { formatTime, relativeDay } from "../../lib/dates";
import type { PanelBooking } from "../../lib/panelTypes";
import { quickMessages } from "../../lib/quickMessages";
import { ButtonLink } from "../Button";

interface Props {
  booking: PanelBooking;
  business: string;
  timeZone: string;
  onClose: () => void;
}

/** Right after confirming: the message to the customer already written, one touch away (D139). */
export function ConfirmedNotice({ booking, business, timeZone, onClose }: Props) {
  const message = quickMessages(booking, { business, timeZone, paymentInstructions: "" }).find((each) => each.id === "confirmed");
  return (
    <div role="status" className="grid gap-3 rounded-box border border-edge bg-tint p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">
          Confirmaste a {booking.customer.name}: {relativeDay(booking.starts_at, timeZone).toLowerCase()} a las{" "}
          {formatTime(booking.starts_at, timeZone)}.
        </p>
        <button type="button" aria-label="Cerrar" onClick={onClose} className="press -m-2 grid size-11 shrink-0 place-items-center rounded-full">
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      {message?.href && (
        <ButtonLink href={message.href} target="_blank" rel="noreferrer" variant="plain" onClick={onClose}>
          <WhatsappLogo aria-hidden="true" />
          Avisarle por WhatsApp
        </ButtonLink>
      )}
    </div>
  );
}
