import { ChatText, Check, Clock, X } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import { clockLabel, formatTime, relativeDay } from "../../lib/dates";
import { formatPrice } from "../../lib/format";
import type { PanelBooking } from "../../lib/panelTypes";
import { formatCode, owesSomething } from "../../lib/payment";
import { attendanceIsDue } from "../../lib/quickMessages";
import { isDoing, useBookingAction } from "../../lib/panelQueries";
import { Button } from "../Button";
import { ConfirmAction } from "../ConfirmAction";
import { ContactLinks } from "../ContactLinks";
import { TrustBadge } from "./TrustBadge";
import { StatusBadge } from "../StatusBadge";

/** What the owner would say to a customer about their booking. */
export function greeting(booking: PanelBooking, business: string, timeZone: string): string {
  return (
    `Hola ${booking.customer.name}, te escribo de ${business} por tu reserva de ` +
    `${booking.service.name} (${relativeDay(booking.starts_at, timeZone)} a las ${formatTime(booking.starts_at, timeZone)}).`
  );
}

interface Props {
  booking: PanelBooking;
  business: string;
  timeZone: string;
  /** The booking once confirmed: its card leaves the list, and the customer still has to be told. */
  onConfirmed?: (booking: PanelBooking) => void;
}

/** What the customer wanted the business to know when booking (D144). */
export function CustomerNote({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-edge bg-paper px-3 py-2">
      <ChatText aria-hidden="true" className="mt-1 shrink-0" />
      <span className="min-w-0 break-words">
        <span className="sr-only">Mensaje del cliente: </span>
        {text}
      </span>
    </p>
  );
}

/** A booking waiting for an answer: everything needed to confirm or reject it without opening it. */
export function PendingCard({ booking, business, timeZone, onConfirmed }: Props) {
  const action = useBookingAction();
  const price = formatPrice(booking.price);

  return (
    <li className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/panel/reservas/${booking.id}`} className="block truncate font-display text-2xl font-bold leading-tight underline decoration-[3px] underline-offset-4">
            {booking.customer.name}
          </Link>
          <p className="mt-1 text-sm text-muted">
            {booking.service.name} · {booking.resource.name}
            {price ? ` · ${price}` : ""}
          </p>
        </div>
        <p className="shrink-0 text-right font-mono text-lg font-bold leading-tight">
          {relativeDay(booking.starts_at, timeZone)}
          <span className="block text-2xl">{formatTime(booking.starts_at, timeZone)}</span>
        </p>
      </div>

      <TrustBadge trust={booking.customer_trust} advise />

      {booking.customer_note && <CustomerNote text={booking.customer_note} />}

      {booking.expires_at && (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Clock aria-hidden="true" />
          Si no respondes, se libera a {clockLabel(booking.expires_at, timeZone)}
        </p>
      )}

      <ContactLinks phone={booking.customer.phone} message={greeting(booking, business, timeZone)} />

      <div className="grid gap-3">
        <Button
          onClick={() => action.mutateAsync({ id: booking.id, action: "confirm" }).then(onConfirmed, () => undefined)}
          busy={isDoing(action, "confirm")}
          busyLabel="Confirmando"
          disabled={action.isPending}
        >
          <Check aria-hidden="true" />
          Confirmar
        </Button>
        <ConfirmAction
          label="Rechazar"
          question="¿Rechazar esta reserva?"
          confirmLabel="Sí, rechazar"
          busy={isDoing(action, "reject")}
          busyLabel="Rechazando"
          onConfirm={() => action.mutate({ id: booking.id, action: "reject" })}
        />
        <ConfirmAction
          label="Marcar solicitud falsa"
          question="¿Descartar esta reserva y bloquear a este cliente? El horario se libera y no se le avisa."
          confirmLabel="Sí, descartar y bloquear"
          busy={isDoing(action, "dismiss")}
          busyLabel="Descartando"
          onConfirm={() => action.mutate({ id: booking.id, action: "dismiss" })}
        />
      </div>

      {action.error && (
        <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-3 text-sm font-semibold text-danger">
          <X aria-hidden="true" className="mt-0.5 shrink-0" />
          {action.error.message}
        </p>
      )}
    </li>
  );
}

/** One line of a list of bookings: the time first, because that is how the day is read. */
export function BookingRow({ booking, timeZone, showDay = false }: { booking: PanelBooking; timeZone: string; showDay?: boolean }) {
  return (
    <li>
      <Link
        to={`/panel/reservas/${booking.id}`}
        className="press flex items-center gap-4 rounded-box border border-edge bg-surface p-3 text-text shadow-card-sm"
      >
        <span className="w-[4.5rem] shrink-0 font-mono text-xl font-bold leading-tight">
          {formatTime(booking.starts_at, timeZone)}
          {showDay && <span className="block text-xs font-semibold text-muted">{relativeDay(booking.starts_at, timeZone)}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg font-bold leading-tight">{booking.customer.name}</span>
          <span className="block truncate text-sm text-muted">
            {booking.service.name} · {booking.resource.name}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs font-bold">
            <span className="font-mono tracking-wider">{formatCode(booking.code)}</span>
            {booking.arrived_at && <span>Llegó</span>}
            {attendanceIsDue(booking) && (booking.customer_confirmed_at ? <span>Confirmó que va</span> : <span className="text-danger">Sin confirmar</span>)}
            {owesSomething(booking) && <span className="text-danger">Falta S/ {Number(booking.balance)}</span>}
            {booking.customer_trust.level === "flagged" && <span className="text-danger">Con faltas</span>}
          </span>
          {/* Under the name: beside it, on a phone, there is no room for both. */}
          <span className="mt-2 block">
            <StatusBadge status={booking.status} />
          </span>
        </span>
      </Link>
    </li>
  );
}
