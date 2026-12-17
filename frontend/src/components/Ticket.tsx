import { formatLongDate, formatTime } from "../lib/dates";
import { formatDuration, formatPrice } from "../lib/format";
import { formatCode } from "../lib/payment";
import { hasMethods } from "../lib/paymentMethods";
import { directionsLink, rulesOf } from "../lib/places";
import { STATUS_LABEL } from "../lib/status";
import type { BookingDetails, BookingStatus } from "../lib/types";
import { PaymentMethodsCard } from "./PaymentMethodsCard";
import { Picture } from "./Picture";

/** The two half circles that make the perforation read as a tear-off line. */
function Perforation() {
  const notch =
    "absolute top-1/2 size-7 -translate-y-1/2 rounded-full border border-edge bg-paper";
  return (
    <div className="relative my-0 h-0 border-t border-dashed border-edge" aria-hidden="true">
      <span className={`${notch} -left-[17px]`} />
      <span className={`${notch} -right-[17px]`} />
    </div>
  );
}

const STAMP: Record<BookingStatus, string> = {
  confirmed: "bg-success-surface text-success border-solid",
  pending: "bg-pending-surface text-pending border-dashed",
  completed: "bg-surface text-text border-solid",
  cancelled: "bg-danger-surface text-danger border-solid",
  expired: "bg-danger-surface text-danger border-dashed",
  no_show: "bg-danger-surface text-danger border-solid",
};

/** What the ticket says about paying. Paid and deposit are what the business registered: we never take money. */
const PAYMENT_LABEL: Record<BookingDetails["payment_status"], string> = {
  unpaid: "Por pagar",
  deposit: "Adelanto registrado",
  paid: "Pagado",
};

function Stamp({ status }: { status: BookingStatus }) {
  return (
    <span
      className={`inline-block rounded-full border border-current px-4 py-1.5 font-display text-sm font-semibold leading-none ${STAMP[status]}`}
    >
      {status === "pending" ? "Solicitud enviada" : status === "confirmed" ? "Reserva confirmada" : STATUS_LABEL[status]}
    </span>
  );
}

interface Props {
  booking: BookingDetails;
  timeZone: string;
  /** The business's logo, beside its name. */
  logo?: string | null;
}

export function Ticket({ booking, timeZone, logo = null }: Props) {
  const series = booking.series_bookings && booking.series_bookings.length > 1 ? booking.series_bookings : null;
  const price = formatPrice(series ? booking.total_price : booking.price);
  const totalMinutes = series ? (booking.total_duration_minutes ?? booking.duration_minutes) : booking.duration_minutes;
  const dead = booking.status === "cancelled" || booking.status === "expired";
  // Whether paying is part of this booking at all: something registered, a price or a way to pay.
  const showsPayment = !dead && (booking.payment_status !== "unpaid" || Boolean(price) || Boolean(booking.payment_instructions) || hasMethods(booking.payment_methods));
  const directions = directionsLink(booking.business);
  const rules = rulesOf(booking.business.house_rules);

  return (
    <article
      aria-label={`Boleto de ${booking.business.name}`}
      className={`relative overflow-hidden rounded-box border border-edge bg-surface text-text shadow-card ${dead ? "opacity-80" : ""}`}
    >
      <div className="bg-tint p-5 text-text">
        <div className="flex items-center gap-3">
          <Picture src={logo} className="size-11 shrink-0 rounded-xl border-2 border-surface bg-surface object-contain p-0.5" />
          <p className="font-display text-base font-bold uppercase tracking-wide">{booking.business.name}</p>
        </div>
        <h2 className="mt-1 text-balance font-display text-[28px] font-bold leading-[1.1]">
          {booking.service.name}
        </h2>
        <div className="mt-5">
          <Stamp status={booking.status} />
        </div>
      </div>

      <Perforation />

      <div className="grid gap-5 p-5">
        <div>
          <p className="font-display text-xl font-bold first-letter:uppercase">{formatLongDate(booking.starts_at, timeZone)}</p>
          {series ? (
            <ul className="mt-1.5 grid gap-1">
              {series.map((item) => (
                <li key={item.code} className="font-mono text-2xl font-bold leading-tight">
                  {formatTime(item.starts_at, timeZone)}
                  <span className="ml-2 text-xl font-semibold text-muted">a {formatTime(item.ends_at, timeZone)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 font-mono text-3xl font-bold leading-none">
              {formatTime(booking.starts_at, timeZone)}
              <span className="ml-2 text-2xl font-semibold text-muted">a {formatTime(booking.ends_at, timeZone)}</span>
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Lugar</dt>
            <dd className="font-semibold">{booking.resource.name}</dd>
          </div>
          <div>
            <dt className="text-muted">Duración{series ? " total" : ""}</dt>
            <dd className="font-semibold">{formatDuration(totalMinutes)}</dd>
          </div>
          <div>
            <dt className="text-muted">A nombre de</dt>
            <dd className="font-semibold">{booking.customer_name}</dd>
          </div>
          {price && (
            <div>
              <dt className="text-muted">Precio</dt>
              <dd className="font-mono font-bold">{price}</dd>
            </div>
          )}
          {showsPayment && (
            <div>
              <dt className="text-muted">Pago</dt>
              <dd>
                <span
                  className={`mt-0.5 inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    booking.payment_status === "unpaid" ? "border-dashed border-edge-strong" : "border-line bg-line text-paper"
                  }`}
                >
                  {PAYMENT_LABEL[booking.payment_status]}
                </span>
              </dd>
            </div>
          )}
        </dl>

        {(booking.business.address || directions) && !dead && (
          <div className="text-sm">
            <p className="text-muted">Dónde</p>
            {booking.business.address && <p className="font-semibold">{booking.business.address}</p>}
            {directions && (
              <a href={directions} target="_blank" rel="noreferrer" className="mt-1 inline-block min-h-[44px] py-2.5 font-display font-bold underline decoration-2 underline-offset-4">
                Cómo llegar<span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            )}
          </div>
        )}

        {rules.length > 0 && !dead && (
          <div className="text-sm">
            <p className="font-display text-base font-bold">Antes de venir</p>
            <ul className="mt-1 grid list-disc gap-1 pl-5">
              {rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Perforation />

      <div className="grid gap-4 p-5 pt-6">
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0">
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">Tu código</span>
            <span className="whitespace-nowrap font-mono text-xl font-bold tracking-widest">{formatCode(booking.code)}</span>
          </p>
        </div>
        <p className="text-sm text-muted">Al llegar, muestra este código o di tu nombre. No reemplaza un comprobante de pago.</p>
        {booking.payment_status !== "paid" && !dead && (
          <PaymentMethodsCard methods={booking.payment_methods} instructions={booking.payment_instructions} />
        )}
      </div>
    </article>
  );
}
