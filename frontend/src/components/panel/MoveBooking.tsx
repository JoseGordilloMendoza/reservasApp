import { ArrowsClockwise, Check, WarningCircle, WhatsappLogo } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";

import { addDays, dateKey, formatTime, relativeDay } from "../../lib/dates";
import { formatDuration, formatPrice } from "../../lib/format";
import { useMoveBooking, useServices } from "../../lib/panelQueries";
import type { PanelBookingDetail } from "../../lib/panelTypes";
import { movedMessage } from "../../lib/quickMessages";
import { isRental, minutesBetween } from "../../lib/rental";
import { zonedToUtc } from "../../lib/time";
import { Button, ButtonLink } from "../Button";
import { CheckField, Field } from "../Field";
import { SelectField } from "../SelectField";

interface Props {
  booking: PanelBookingDetail;
  business: string;
  timeZone: string;
}

/** "Can you make it at six?", half an hour more, or the other court (D144), without cancelling and starting over. */
export function MoveBooking({ booking, business, timeZone }: Props) {
  const services = useServices();
  const move = useMoveBooking(booking.id);
  const [open, setOpen] = useState(false);
  const [serviceId, setServiceId] = useState(booking.service.id);
  const [day, setDay] = useState(() => dateKey(booking.starts_at, timeZone));
  const [start, setStart] = useState(() => formatTime(booking.starts_at, timeZone));
  // Until it is touched, the end follows the start: moving an hour-long booking keeps it an hour long.
  const [typedEnd, setTypedEnd] = useState<string | null>(null);
  const [keepPrice, setKeepPrice] = useState(false);

  const startsAt = day && start ? zonedToUtc(day, start, timeZone) : null;
  const end =
    typedEnd ??
    (startsAt ? formatTime(new Date(startsAt.getTime() + booking.duration_minutes * 60_000).toISOString(), timeZone) : "");
  const nextDay = end <= start;
  const endsAt = startsAt && end && end !== start ? zonedToUtc(nextDay ? addDays(day, 1) : day, end, timeZone) : null;

  const options = (services.data?.results ?? []).filter((each) => each.is_active || each.id === booking.service.id);
  const service = options.find((each) => each.id === serviceId);
  const price = formatPrice(booking.price);
  // Only then would the price change by itself; a weekly deal keeps the agreed one.
  const reprices = price !== null && !booking.series && service !== undefined && (isRental(service) || serviceId !== booking.service.id);

  if (move.isSuccess && !open) {
    const chat = movedMessage(move.data, { business, timeZone });
    return (
      <div role="status" className="grid gap-3 rounded-box border border-edge bg-tint p-4">
        <p className="flex items-start gap-2 font-semibold">
          <Check aria-hidden="true" className="mt-1 shrink-0" />
          <span>
            Ahora es {relativeDay(move.data.starts_at, timeZone).toLowerCase()} de {formatTime(move.data.starts_at, timeZone)} a{" "}
            {formatTime(move.data.ends_at, timeZone)}, en {move.data.resource.name}
            {move.data.price ? `. Precio: ${formatPrice(move.data.price)}` : ""}.
          </span>
        </p>
        {chat && (
          <ButtonLink href={chat} target="_blank" rel="noreferrer">
            <WhatsappLogo aria-hidden="true" />
            Avisarle el cambio por WhatsApp
          </ButtonLink>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="plain" onClick={() => setOpen(true)}>
        <ArrowsClockwise aria-hidden="true" />
        Cambiar hora o lugar
      </Button>
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!startsAt || !endsAt || move.isPending) return;
    move.mutate(
      { starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), service: serviceId, keep_price: reprices && keepPrice },
      { onSuccess: () => setOpen(false) },
    );
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Cambiar hora o lugar" className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
      <h2 className="font-display text-xl font-bold">Cambiar hora o lugar</h2>
      {options.length > 1 && (
        <SelectField label="Qué y dónde" value={serviceId} onChange={(event) => setServiceId(Number(event.target.value))}>
          {options.map((each) => (
            <option key={each.id} value={each.id}>
              {each.resource.name} · {each.name}
            </option>
          ))}
        </SelectField>
      )}
      <Field label="Día" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
      <div className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2">
        <Field label="Desde" type="time" step={300} value={start} onChange={(event) => setStart(event.target.value)} />
        <Field
          label="Hasta"
          type="time"
          step={300}
          value={end}
          error={startsAt && end && end === start ? "Debe terminar después de empezar." : undefined}
          hint={startsAt && endsAt ? `Son ${formatDuration(minutesBetween(startsAt.toISOString(), endsAt.toISOString()))}${nextDay ? ", hasta el día siguiente" : ""}.` : undefined}
          onChange={(event) => setTypedEnd(event.target.value)}
        />
      </div>
      {reprices && (
        <div className="grid gap-1">
          <CheckField label={`Mantener el precio de ${price}`} checked={keepPrice} onChange={(event) => setKeepPrice(event.target.checked)} />
          {!keepPrice && <p className="text-sm text-muted">Si no, se calcula de nuevo con tus tarifas.</p>}
        </div>
      )}
      {move.error && (
        <p role="alert" className="flex items-start gap-2 font-semibold text-danger">
          <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
          {move.error.message}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" busy={move.isPending} disabled={!endsAt}>
          {move.isPending ? "Guardando" : "Guardar cambio"}
        </Button>
        <Button variant="plain" onClick={() => setOpen(false)}>
          Dejarla igual
        </Button>
      </div>
    </form>
  );
}
