import {
  ArrowLeft,
  CheckCircle,
  Clock,
  Receipt,
  ShareNetwork,
  WarningCircle,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";

import { Box } from "../components/Box";
import { Button, ButtonLink, buttonClass } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { ReviewBox } from "../components/ReviewBox";
import { ShareTicket } from "../components/ShareTicket";
import { Ticket } from "../components/Ticket";
import { TicketPush } from "../components/TicketPush";
import { ApiError, api } from "../lib/api";
import { accountRef, bookingKey, linkRef } from "../lib/bookingRef";
import type { BookingRef } from "../lib/bookingRef";
import { useAccount } from "../lib/customerSession";
import { clockLabel, formatLongDate, formatTime } from "../lib/dates";
import { useAccent, useBooking, useBusiness } from "../lib/queries";
import { DEFAULT_TIME_ZONE, saveBooking } from "../lib/storage";
import { formatCode } from "../lib/payment";
import { STATUS_HEADLINE } from "../lib/status";
import { receiptLink, shareLink } from "../lib/ticketMessages";
import { hasMethods } from "../lib/paymentMethods";
import type { PayWith } from "../lib/paymentMethods";
import { categoryLabel } from "../lib/categories";
import type { BookingDetails } from "../lib/types";
import { whatsappLink } from "../lib/whatsapp";
import { NotFoundPage } from "./NotFoundPage";

function statusNote(booking: BookingDetails, timeZone: string): string {
  switch (booking.status) {
    case "pending":
      return booking.expires_at
        ? `El negocio tiene que confirmarla. Si no lo hace antes de ${clockLabel(booking.expires_at, timeZone)}, el horario se libera.`
        : "El negocio tiene que confirmarla.";
    case "confirmed":
      return "Todo en orden. Muestra este boleto si te lo piden.";
    case "cancelled":
      return "El horario ya quedó libre para otra persona.";
    case "expired":
      return "Nadie la confirmó a tiempo y el horario se liberó. Puedes volver a reservar.";
    case "completed":
      return "Gracias por venir.";
    case "no_show":
      return "Esta reserva quedó marcada como no asistida.";
  }
}

/** A ticket opened by its secret link: the one the customer got when booking. */
export function TicketPage() {
  const { slug = "", token = "" } = useParams();
  return <TicketView bookingRef={linkRef(token)} slug={slug} />;
}

/** A ticket opened from "Mis reservas" with the customer's session (D130). */
export function AccountTicketPage() {
  const { id = "" } = useParams();
  const account = useAccount();
  if (!account)
    return <Navigate to={`/entrar?volver=/mis-reservas/${id}`} replace />;
  return <TicketView bookingRef={accountRef(Number(id))} slug="" />;
}

function TicketView({
  bookingRef,
  slug,
}: {
  bookingRef: BookingRef;
  slug: string;
}) {
  const fresh =
    (useLocation().state as { fresh?: boolean } | null)?.fresh === true;
  const queryClient = useQueryClient();
  const key = bookingKey(bookingRef);

  const booking = useBooking(bookingRef);
  const business = useBusiness(booking.data?.business.slug ?? slug);
  useAccent(business.data?.accent);

  const timeZone = business.data?.timezone ?? DEFAULT_TIME_ZONE;

  // Opening a ticket link on a new device adds it to that device's list. One opened with the session is the
  // account's already, and has no link to keep.
  useEffect(() => {
    if (!booking.data || bookingRef.kind !== "link") return;
    saveBooking({
      slug: booking.data.business.slug,
      token: bookingRef.token,
      code: booking.data.code,
      businessName: booking.data.business.name,
      timeZone: business.data?.timezone,
    });
  }, [booking.data, business.data?.timezone, bookingRef]);

  // "I am coming": it only tells the business, so it needs no question first.
  const attend = useMutation({
    mutationFn: () => api.confirmAttendanceAt(bookingRef),
    onSuccess: (updated) => queryClient.setQueryData(key, updated),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });

  const [confirming, setConfirming] = useState(false);
  // Only on this screen: it shows the right number and completes the message with the receipt.
  const [payWith, setPayWith] = useState<PayWith | null>(null);
  const cancel = useMutation({
    mutationFn: () => api.cancelBookingAt(bookingRef),
    meta: { done: "Reserva cancelada" },
    onSuccess: (updated) => {
      queryClient.setQueryData(key, updated);
      setConfirming(false);
    },
    onError: () => setConfirming(false),
    // The server may also have moved the booking on its own (for example it expired).
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });

  if (booking.isPending || (booking.isSuccess && business.isPending)) {
    return (
      <div
        className="mx-auto grid max-w-[28rem] gap-6 pt-4"
        aria-busy="true"
        aria-label="Cargando"
      >
        <Skeleton className="h-12" />
        <Skeleton className="h-[460px]" />
      </div>
    );
  }

  if (booking.isError) {
    const missing =
      booking.error instanceof ApiError && booking.error.status === 404;
    return (
      <NotFoundPage
        title={
          missing
            ? "No encontramos esta reserva"
            : "No pudimos cargar tu reserva"
        }
        hint={
          missing
            ? "Revisa que el link esté completo."
            : booking.error instanceof Error
              ? booking.error.message
              : undefined
        }
      />
    );
  }

  const data = booking.data;
  const note = statusNote(data, timeZone);
  const chat = business.data
    ? whatsappLink(
        business.data.whatsapp,
        `Hola ${data.business.name}, soy ${data.customer_name}. Reservé ${data.service.name} ` +
          `el ${formatLongDate(data.starts_at, timeZone)} a las ${formatTime(data.starts_at, timeZone)}. ` +
          `Código ${formatCode(data.code)}.`,
      )
    : null;
  const live = data.status === "pending" || data.status === "confirmed";
  const cancelError = cancel.error instanceof ApiError ? cancel.error : null;
  // The receipt goes to the business while something is owed and there is something to pay (D124).
  const owes =
    data.payment_status !== "paid" &&
    (Boolean(data.price) ||
      Boolean(data.payment_instructions) ||
      hasMethods(data.payment_methods));
  const receipt =
    live && owes && business.data && payWith !== "cash"
      ? receiptLink(data, business.data.whatsapp, timeZone, payWith)
      : null;
  const share = live ? shareLink(data, timeZone, window.location.origin) : null;

  return (
    // One column on a phone, the ticket kept narrow like a real one; on a computer, what to do sits beside it.
    <div className="mx-auto grid max-w-[28rem] gap-6 pt-4 lg:max-w-[62rem] lg:grid-cols-[28rem_minmax(0,1fr)] lg:items-start lg:gap-x-12">
      <div className="grid gap-6">
        <Link
          to={`/${data.business.slug}`}
          className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4"
        >
          <ArrowLeft aria-hidden="true" />
          {data.business.name}
        </Link>

        <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">
          {data.status === "confirmed" && (business.data?.category === "psicologia" || business.data?.business_type === "psychologist") ? "Confirmación de cita" : STATUS_HEADLINE[data.status]}
        </h1>

        <motion.div
          initial={fresh ? { opacity: 0, y: -60, rotate: -3 } : false}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{
            type: "spring",
            stiffness: 160,
            damping: 14,
            delay: 0.1,
          }}
        >
          <Ticket
            booking={data}
            timeZone={timeZone}
            logo={business.data?.logo_url}
            category={business.data ? categoryLabel(business.data) : null}
            payWith={payWith}
            onPayWith={setPayWith}
          />
        </motion.div>
      </div>

      <div className="grid content-start gap-6 lg:pt-[6.5rem]">
        <p
          className="flex items-start gap-3 text-lg leading-snug"
          role="status"
        >
          {data.status === "pending" && (
            <Clock aria-hidden="true" className="mt-1 shrink-0" size={22} />
          )}
          {note}
        </p>

        {/* After a visit, telling how it went is what is left to do: it comes first. */}
        <ReviewBox booking={data} bookingRef={bookingRef} />

        {data.status === "confirmed" && data.attendance_confirmed && (
          <p
            role="status"
            className="flex items-start gap-3 rounded-box border border-edge bg-surface p-4 text-lg font-semibold"
          >
            <CheckCircle
              aria-hidden="true"
              className="mt-0.5 shrink-0"
              size={24}
              weight="bold"
            />
            Avisaste que vas. {data.business.name} te espera a las{" "}
            {formatTime(data.starts_at, timeZone)}.
          </p>
        )}

        <div className="grid gap-3">
          {data.can_confirm_attendance && !data.attendance_confirmed && (
            <Button onClick={() => attend.mutate()} busy={attend.isPending} busyLabel="Avisando">
              <CheckCircle aria-hidden="true" />
              Confirmo que voy
            </Button>
          )}

          {chat && (
            <ButtonLink
              href={chat}
              target="_blank"
              rel="noreferrer"
              variant={data.status === "pending" ? "primary" : "plain"}
            >
              <WhatsappLogo aria-hidden="true" />
              Avisar por WhatsApp
            </ButtonLink>
          )}

          {(live || data.status === "completed") && (
            <ShareTicket booking={data} timeZone={timeZone} category={business.data ? categoryLabel(business.data) : null} />
          )}

          {live && <TicketPush bookingRef={bookingRef} pending={data.status === "pending"} />}

          {receipt && (
            <div className="grid gap-1.5">
              <ButtonLink
                href={receipt}
                target="_blank"
                rel="noreferrer"
                variant="plain"
              >
                <Receipt aria-hidden="true" />
                Enviar comprobante
              </ButtonLink>
              <p className="text-center text-sm text-muted">
                Se abre WhatsApp con el mensaje listo. Adjunta ahí la foto de tu
                comprobante.
              </p>
            </div>
          )}

          {share && (
            <ButtonLink
              href={share}
              target="_blank"
              rel="noreferrer"
              variant="plain"
            >
              <ShareNetwork aria-hidden="true" />
              Compartir negocio por WhatsApp
            </ButtonLink>
          )}

          {live && data.can_cancel && !confirming && (
            <Button variant="plain" onClick={() => setConfirming(true)}>
              Cancelar reserva
            </Button>
          )}

          {live && !data.can_cancel && data.status === "confirmed" && (
            <p className="rounded-box border border-dashed border-edge p-4 text-sm">
              Ya pasó el plazo para cancelar por aquí. Si no puedes ir, avísale
              al negocio por WhatsApp.
            </p>
          )}

          {!live && (
            <Link
              to={`/${data.business.slug}`}
              className={buttonClass("primary")}
            >
              Reservar de nuevo
            </Link>
          )}

          <Link
            to="/mis-reservas"
            className="mx-auto inline-flex min-h-[44px] items-center font-display font-bold underline decoration-2 underline-offset-4"
          >
            Ver mis reservas
          </Link>
        </div>

        {confirming && (
          <Box className="grid gap-4 p-5">
            <p className="font-display text-xl font-bold leading-tight">
              ¿Cancelar esta reserva?
            </p>
            <p className="text-muted">
              El horario se libera para otra persona.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="ink"
                onClick={() => cancel.mutate()}
                busy={cancel.isPending}
                busyLabel="Cancelando"
              >
                Sí, cancelar
              </Button>
              <Button variant="plain" onClick={() => setConfirming(false)}>
                Mantenerla
              </Button>
            </div>
          </Box>
        )}

        {attend.error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger"
          >
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {attend.error.message}
          </p>
        )}

        {cancelError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger"
          >
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {cancelError.message}
          </p>
        )}
      </div>
    </div>
  );
}
