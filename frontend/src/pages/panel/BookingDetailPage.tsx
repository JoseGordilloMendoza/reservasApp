import { paymentText } from "../../lib/paymentMethods";
import { ArrowLeft, Check, Repeat, X } from "@phosphor-icons/react";
import { Link, useParams } from "react-router-dom";

import { Button } from "../../components/Button";
import { ConfirmAction } from "../../components/ConfirmAction";
import { ContactLinks } from "../../components/ContactLinks";
import { CustomerNote, greeting } from "../../components/panel/BookingCards";
import { MoveBooking } from "../../components/panel/MoveBooking";
import { PaymentCard } from "../../components/panel/PaymentCard";
import { QuickMessages } from "../../components/panel/QuickMessages";
import { TrustBadge } from "../../components/panel/TrustBadge";
import { Skeleton } from "../../components/Skeleton";
import { StatusBadge } from "../../components/StatusBadge";
import { ApiError } from "../../lib/http";
import { formatLongDate, formatShortDate, formatTime } from "../../lib/dates";
import { formatDuration, formatPrice } from "../../lib/format";
import { formatCode } from "../../lib/payment";
import { attendanceIsDue } from "../../lib/quickMessages";
import type { BookingEvent, PanelBookingDetail } from "../../lib/panelTypes";
import { isDoing, useBookingAction, useBookingDetail, usePanelBusiness } from "../../lib/panelQueries";
import { STATUS_LABEL } from "../../lib/status";
import { NotFoundPage } from "../NotFoundPage";

const ACTOR: Record<BookingEvent["actor"], string> = {
  customer: "el cliente",
  business: "el negocio",
  system: "el sistema",
};

function Event({ event, timeZone }: { event: BookingEvent; timeZone: string }) {
  const what = event.moved_from
    ? `Cambió la hora (era ${formatShortDate(event.moved_from, timeZone)} ${formatTime(event.moved_from, timeZone)})`
    : event.from_status === "" ? "Reservó" : `Pasó a ${STATUS_LABEL[event.to_status].toLowerCase()}`;
  return (
    <li className="flex items-baseline justify-between gap-4 border-t border-dashed border-edge py-3 first:border-t-0">
      <span className="font-semibold">
        {what} <span className="font-normal text-muted">por {ACTOR[event.actor]}</span>
      </span>
      <time dateTime={event.created_at} className="shrink-0 font-mono text-sm text-muted">
        {formatTime(event.created_at, timeZone)}
      </time>
    </li>
  );
}

function Actions({ booking }: { booking: PanelBookingDetail }) {
  const action = useBookingAction();
  const run = (name: Parameters<typeof action.mutate>[0]["action"]) => action.mutate({ id: booking.id, action: name });
  const started = new Date(booking.starts_at).getTime() <= Date.now();

  return (
    <div className="grid gap-3">
      {booking.status === "pending" && (
        <>
          <Button onClick={() => run("confirm")} busy={isDoing(action, "confirm")} busyLabel="Confirmando" disabled={action.isPending}>
            <Check aria-hidden="true" />
            Confirmar
          </Button>
          <ConfirmAction
            label="Rechazar"
            question="¿Rechazar esta reserva?"
            confirmLabel="Sí, rechazar"
            busy={isDoing(action, "reject")}
          busyLabel="Rechazando"
            onConfirm={() => run("reject")}
          />
          <ConfirmAction
            label="Marcar solicitud falsa"
            question="¿Descartar esta reserva y bloquear a este cliente? El horario se libera y no se le avisa."
            confirmLabel="Sí, descartar y bloquear"
            busy={isDoing(action, "dismiss")}
          busyLabel="Descartando"
            onConfirm={() => run("dismiss")}
          />
        </>
      )}

      {booking.status === "confirmed" && started && (
        <>
          <Button onClick={() => run("complete")} busy={isDoing(action, "complete")} busyLabel="Guardando" disabled={action.isPending}>
            <Check aria-hidden="true" />
            Marcar como atendida
          </Button>
          <Button variant="plain" onClick={() => run("no-show")} busy={isDoing(action, "no-show")} busyLabel="Guardando" disabled={action.isPending}>
            No asistió
          </Button>
        </>
      )}

      {booking.status === "confirmed" && (
        <ConfirmAction
          label="Cancelar reserva"
          question="¿Cancelar esta reserva?"
          confirmLabel="Sí, cancelar"
          busy={isDoing(action, "cancel")}
          busyLabel="Cancelando"
          onConfirm={() => run("cancel")}
        />
      )}

      {action.error && (
        <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-3 font-semibold text-danger">
          <X aria-hidden="true" className="mt-0.5 shrink-0" />
          {action.error.message}
        </p>
      )}
    </div>
  );
}

export function BookingDetailPage() {
  const id = Number(useParams().id);
  const business = usePanelBusiness();
  const detail = useBookingDetail(id);
  const timeZone = business.data?.timezone;

  if (detail.isError) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <NotFoundPage
        title={missing ? "No encontramos esa reserva" : "No pudimos cargar la reserva"}
        hint={missing ? undefined : detail.error.message}
      />
    );
  }

  if (detail.isPending || !timeZone || !business.data) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Cargando">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-[360px]" />
      </div>
    );
  }

  const booking = detail.data;
  const price = formatPrice(booking.price);

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link to="/panel/reservas" className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Reservas
      </Link>

      <article className="grid gap-5 rounded-box border border-edge bg-surface p-5 text-text shadow-card">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words font-display text-3xl font-bold leading-[1.1] sm:text-4xl">{booking.customer.name}</h1>
            <p className="mt-2 text-muted">
              {booking.source === "business" ? "Anotada por el negocio" : "Reservada por el cliente"}
            </p>
          </div>
          <StatusBadge status={booking.status} />
        </header>

        <TrustBadge trust={booking.customer_trust} advise={booking.status === "pending"} />

        <p className="w-fit rounded-box border border-edge bg-paper px-3 py-1 font-mono text-xl font-bold tracking-widest">
          <span className="sr-only">Código de reserva </span>
          {formatCode(booking.code)}
        </p>

        <div>
          <p className="font-display text-xl font-bold first-letter:uppercase">{formatLongDate(booking.starts_at, timeZone)}</p>
          <p className="mt-1 font-mono text-5xl font-bold leading-none">
            {formatTime(booking.starts_at, timeZone)}
            <span className="ml-2 text-2xl font-semibold text-muted">a {formatTime(booking.ends_at, timeZone)}</span>
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Servicio</dt>
            <dd className="font-semibold">{booking.service.name}</dd>
          </div>
          <div>
            <dt className="text-muted">Lugar</dt>
            <dd className="font-semibold">{booking.resource.name}</dd>
          </div>
          <div>
            <dt className="text-muted">Duración</dt>
            <dd className="font-semibold">{formatDuration(booking.duration_minutes)}</dd>
          </div>
          {price && (
            <div>
              <dt className="text-muted">Precio</dt>
              <dd className="font-mono font-bold">{price}</dd>
            </div>
          )}
          {booking.customer.email && (
            <div className="col-span-2">
              <dt className="text-muted">Correo</dt>
              <dd className="break-all font-semibold">{booking.customer.email}</dd>
            </div>
          )}
        </dl>

        {booking.customer_confirmed_at ? (
          <p role="status" className="flex items-center gap-2 font-semibold">
            <Check aria-hidden="true" />
            Avisó que va ({formatTime(booking.customer_confirmed_at, timeZone)})
          </p>
        ) : (
          attendanceIsDue(booking) && <p className="font-semibold text-danger">Todavía no avisa que va</p>
        )}

        {booking.series && (
          <Link
            to={`/panel/fijos/${booking.series}`}
            className="inline-flex min-h-[44px] w-fit items-center gap-2 font-semibold underline underline-offset-4"
          >
            <Repeat aria-hidden="true" />
            Es de un cliente fijo: ver sus fechas{booking.paid_by_month ? " y sus pagos" : ""}
          </Link>
        )}

        {booking.customer_note && <CustomerNote text={booking.customer_note} />}

        <ContactLinks phone={booking.customer.phone} message={greeting(booking, business.data.name, timeZone)} />
      </article>

      {(booking.status === "pending" || booking.status === "confirmed") && Date.parse(booking.ends_at) > Date.now() && (
        <MoveBooking booking={booking} business={business.data.name} timeZone={timeZone} />
      )}

      <Actions key={booking.status} booking={booking} />

      <QuickMessages
        booking={booking}
        business={business.data.name}
        timeZone={timeZone}
        paymentInstructions={paymentText(business.data.payment_methods, business.data.payment_instructions)}
      />

      <PaymentCard key={`${booking.payment_status}-${booking.arrived_at}-${booking.internal_note}`} booking={booking} timeZone={timeZone} />

      <section aria-labelledby="historial" className="grid gap-2">
        <h2 id="historial" className="font-display text-2xl font-bold">
          Historial
        </h2>
        <ul className="rounded-box border border-edge bg-surface px-4 text-text">
          {booking.events.map((event) => (
            <Event key={`${event.created_at}-${event.to_status}`} event={event} timeZone={timeZone} />
          ))}
        </ul>
      </section>
    </div>
  );
}
