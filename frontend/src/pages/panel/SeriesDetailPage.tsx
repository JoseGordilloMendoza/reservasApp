import { ArrowLeft, Check, WarningCircle, WhatsappLogo } from "@phosphor-icons/react";
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { Button, ButtonLink } from "../../components/Button";
import { ConfirmAction } from "../../components/ConfirmAction";
import { CheckField, Field } from "../../components/Field";
import { DateChoice, UntilField } from "../../components/panel/SeriesFields";
import { SelectField } from "../../components/SelectField";
import { Skeleton } from "../../components/Skeleton";
import { StatusBadge } from "../../components/StatusBadge";
import { addDays, formatDayKey, formatShortDate, formatTime, todayKey } from "../../lib/dates";
import { formatPrice } from "../../lib/format";
import { ApiError } from "../../lib/http";
import { panelApi } from "../../lib/panelApi";
import type { PaymentMethod, SeriesDetail, SeriesMonth } from "../../lib/panelTypes";
import { usePanelBusiness, useSeriesChange, useSeriesDetail, useSeriesPlan } from "../../lib/panelQueries";
import { METHOD_LABEL, METHODS, owesSomething } from "../../lib/payment";
import { datesText, dealMessage, dealPrice, dealWhen, monthName, monthsFrom, renewalMessage } from "../../lib/series";
import { NotFoundPage } from "../NotFoundPage";

function Problem({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-danger">
      <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

/** One month of a deal paid by the month: what was paid, or the touch that writes it down. */
function Month({ series, month }: { series: SeriesDetail; month: SeriesMonth }) {
  const pay = useSeriesChange((payment: { amount: string; method: PaymentMethod | ""; settled: boolean }) =>
    panelApi.paySeriesMonth(series.id, { month: month.month, ...payment }),
    "Pago actualizado",
  );
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">(month.method || "yape");
  const [settled, setSettled] = useState(false);
  const paid = Number(month.amount_paid) > 0 || month.settled;
  const owes = Number(month.balance) > 0;
  const name = monthName(month.month);

  return (
    <li className="grid gap-3 border-t border-dashed border-edge py-3 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <p className="font-display font-bold first-letter:uppercase">{name}</p>
          <p className="text-sm text-muted">
            {datesText(month.dates)}
            {paid && ` · pagó ${formatPrice(month.amount_paid)}${month.method ? ` por ${METHOD_LABEL[month.method]}` : ""}`}
            {paid && owes && <span className="font-semibold text-danger"> · falta {formatPrice(month.balance)}</span>}
          </p>
        </div>
        {owes && !open && (
          <Button variant="plain" className="min-h-[44px] px-4 text-base" onClick={() => setOpen(true)} aria-label={`Anotar el pago de ${name}`}>
            Anotar pago
          </Button>
        )}
        {!owes && paid && (
          <span className="inline-flex items-center gap-1.5 font-semibold text-success">
            <Check aria-hidden="true" weight="bold" />
            Pagado
          </span>
        )}
      </div>
      {open && owes && (
        <form
          className="grid gap-3 rounded-box border border-edge bg-paper p-3"
          onSubmit={(event) => {
            event.preventDefault();
            // Written as what was paid in all for the month, so a second payment adds to the first.
            const typed = amount.trim() === "" ? Number(month.balance) : Number(amount.trim().replace(",", "."));
            if (!Number.isFinite(typed) || typed < 0 || (typed === 0 && !settled)) return;
            pay.mutate({ amount: (Number(month.amount_paid) + typed).toFixed(2), method, settled }, { onSuccess: () => setOpen(false) });
          }}
        >
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            <Field
              label="Cuánto pagó (S/)"
              inputMode="decimal"
              autoComplete="off"
              placeholder={String(Number(month.balance))}
              hint="Vacío: pagó todo lo que faltaba."
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <SelectField label="Cómo" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
              {METHODS.map((id) => (
                <option key={id} value={id}>
                  {METHOD_LABEL[id]}
                </option>
              ))}
            </SelectField>
          </div>
          {amount.trim() !== "" && (
            <CheckField
              label="Con esto queda pagado el mes (acordamos menos)"
              checked={settled}
              onChange={(event) => setSettled(event.target.checked)}
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <Button type="submit" busy={pay.isPending}>
              {pay.isPending ? "Guardando" : "Guardar"}
            </Button>
            <Button variant="plain" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {paid && !open && (
        <button
          type="button"
          disabled={pay.isPending}
          onClick={() => pay.mutate({ amount: "0", method: "", settled: false })}
          className="min-h-[44px] w-fit text-sm font-semibold underline underline-offset-4"
          aria-label={`Quitar el pago de ${name}`}
        >
          Quitar el pago
        </button>
      )}
      {pay.error && <Problem message={pay.error.message} />}
    </li>
  );
}

/** Going on with the same deal: until when, and which dates. */
function Renew({ series, business, today }: { series: SeriesDetail; business: string; today: string }) {
  const next = addDays(series.ends_on, 1);
  // One that ended a while ago goes on from today, not from back then.
  const from = next > today ? next : today;
  const [until, setUntil] = useState(() => monthsFrom(from, 3));
  const [left, setLeft] = useState<string[]>([]);
  const dates = useSeriesPlan(
    until >= from
      ? {
          service: series.service.id,
          weekdays: series.weekdays,
          start_time: series.start_time,
          end_time: series.end_time,
          starts_on: from,
          ends_on: until,
        }
      : null,
  );
  const extend = useSeriesChange((skip: string[]) => panelApi.extendSeries(series.id, { ends_on: until, skip }), "Horario renovado");
  const stop = useSeriesChange(() => panelApi.stopRenewing(series.id), "No te lo recordaremos");
  const found = dates.data ?? [];
  const booked = found.filter((each) => each.state === "free" && !left.includes(each.date)).length;
  const ask = renewalMessage(series, business);

  return (
    <section aria-label="Renovar" className="grid gap-4 rounded-box border border-edge bg-tint p-4">
      {series.ending_soon && (
        <h2 className="font-display text-xl font-bold">
          {series.remaining === 1 ? "Le queda" : "Le quedan"} {datesText(series.remaining)}. ¿Renovamos?
        </h2>
      )}
      <p className="text-sm">Sigue igual: mismos días, misma hora y mismo precio, desde el {formatDayKey(from)}.</p>
      <UntilField from={from} value={until} onChange={setUntil} />
      {found.length > 0 && (
        <DateChoice
          dates={found}
          left={left}
          onToggle={(day) => setLeft((current) => (current.includes(day) ? current.filter((each) => each !== day) : [...current, day]))}
        />
      )}
      {(dates.error ?? extend.error ?? stop.error) && <Problem message={(dates.error ?? extend.error ?? stop.error)!.message} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          busy={extend.isPending} disabled={booked === 0}
          onClick={() => extend.mutate(found.filter((each) => each.state !== "free" || left.includes(each.date)).map((each) => each.date))}
        >
          {extend.isPending ? "Renovando" : `Renovar ${datesText(booked)}`}
        </Button>
        {ask && (
          <ButtonLink href={ask} target="_blank" rel="noreferrer" variant="plain">
            <WhatsappLogo aria-hidden="true" />
            Preguntarle si sigue
          </ButtonLink>
        )}
      </div>
      {series.ending_soon && (
        <button
          type="button"
          disabled={stop.isPending}
          onClick={() => stop.mutate(undefined)}
          className="min-h-[44px] w-fit text-sm font-semibold underline underline-offset-4"
        >
          No va a seguir, no me lo recuerdes
        </button>
      )}
    </section>
  );
}

function End({ series, today }: { series: SeriesDetail; today: string }) {
  const [from, setFrom] = useState(today);
  const end = useSeriesChange(() => panelApi.endSeries(series.id, from));
  return (
    <section aria-labelledby="terminar" className="grid gap-3">
      <h2 id="terminar" className="font-display text-xl font-bold">
        Terminar antes
      </h2>
      <p className="text-sm text-muted">Se cancelan sus fechas desde el día que elijas y quedan libres. Lo anterior se conserva.</p>
      <Field label="Desde el" type="date" min={today} value={from} onChange={(event) => setFrom(event.target.value)} />
      <ConfirmAction
        label="Terminar desde ese día"
        question="¿Cancelar todas sus fechas desde ese día?"
        confirmLabel="Sí, cancelarlas"
        busy={end.isPending}
        busyLabel="Cancelando"
        onConfirm={() => from && end.mutate(undefined)}
      />
      {end.isSuccess && (
        <p role="status" className="text-sm font-semibold">
          {end.data.cancelled === 0
            ? "No había fechas desde ese día."
            : `${end.data.cancelled === 1 ? "Se canceló 1 fecha" : `Se cancelaron ${end.data.cancelled} fechas`}. Avísale por WhatsApp.`}
        </p>
      )}
      {end.error && <Problem message={end.error.message} />}
    </section>
  );
}

const FIRST = 6;

function Dates({ series, timeZone }: { series: SeriesDetail; timeZone: string }) {
  const [all, setAll] = useState(false);
  const now = Date.now();
  const ahead = series.bookings.filter((each) => Date.parse(each.ends_at) >= now);
  // Closed, only what comes next; the rest is history and is a touch away.
  const shown = all ? series.bookings : ahead.slice(0, FIRST);

  return (
    <section aria-labelledby="fechas" className="grid gap-3">
      <h2 id="fechas" className="font-display text-2xl font-bold">
        {all ? "Todas sus fechas" : "Próximas fechas"}
      </h2>
      {shown.length === 0 && <p className="text-muted">No le quedan fechas.</p>}
      <ul className="grid gap-2 xl:grid-cols-2">
        {shown.map((booking) => (
          <li key={booking.id}>
            <Link
              to={`/panel/reservas/${booking.id}`}
              className="press flex min-h-[56px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-box border border-edge bg-surface px-4 py-2.5 text-text shadow-card-sm"
            >
              <span className="font-semibold first-letter:uppercase">
                {formatShortDate(booking.starts_at, timeZone)} <span className="font-mono">{formatTime(booking.starts_at, timeZone)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3">
                {Date.parse(booking.starts_at) <= now && owesSomething(booking) && (
                  <span className="text-sm font-semibold text-danger">Falta {formatPrice(booking.balance)}</span>
                )}
                <StatusBadge status={booking.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {(all || series.bookings.length > shown.length) && (
        <Button variant="plain" onClick={() => setAll(!all)}>
          {all ? "Ver solo las próximas" : `Ver todas (${series.bookings.length})`}
        </Button>
      )}
    </section>
  );
}

export function SeriesDetailPage() {
  const id = useParams().id ?? "";
  const fresh = Boolean((useLocation().state as { fresh?: boolean } | null)?.fresh);
  const business = usePanelBusiness();
  const detail = useSeriesDetail(id);

  if (detail.isError) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <NotFoundPage
        title={missing ? "No encontramos ese cliente fijo" : "No pudimos cargarlo"}
        hint={missing ? undefined : detail.error.message}
      />
    );
  }
  if (!detail.data || !business.data) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Cargando">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-[320px]" />
      </div>
    );
  }

  const series = detail.data;
  const { name, timezone } = business.data;
  const message = series.next_at ? dealMessage(series, name, timezone) : null;

  return (
    <div className="grid grid-cols-1 gap-8">
      <div className="grid gap-4">
        <Link
          to="/panel/fijos"
          className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4"
        >
          <ArrowLeft aria-hidden="true" />
          Clientes fijos
        </Link>
        {fresh && (
          <p role="status" className="flex items-center gap-2 rounded-box border border-edge bg-surface p-4 font-semibold">
            <Check aria-hidden="true" />
            Listo: {datesText(series.remaining)} reservadas.
          </p>
        )}
        <article className="grid gap-4 rounded-box border border-edge bg-surface p-5 text-text shadow-card">
          <div>
            <h1 className="break-words font-display text-3xl font-bold leading-[1.1]">{series.customer.name}</h1>
            <p className="mt-2 text-lg font-semibold first-letter:uppercase">{dealWhen(series)}</p>
            <p className="text-muted">
              {series.resource.name} · {series.service.name}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-muted">Pago</dt>
              <dd className="font-semibold">{dealPrice(series)}</dd>
            </div>
            <div>
              <dt className="text-muted">Hasta</dt>
              <dd className="font-semibold">{formatDayKey(series.ends_on)}</dd>
            </div>
            <div>
              <dt className="text-muted">Le quedan</dt>
              <dd className="font-semibold">{datesText(series.remaining)}</dd>
            </div>
            <div>
              <dt className="text-muted">Debe</dt>
              <dd className={`font-semibold ${Number(series.owed) > 0 ? "text-danger" : ""}`}>
                {Number(series.owed) > 0 ? formatPrice(series.owed) : "Nada"}
              </dd>
            </div>
          </dl>
          {message && (
            <ButtonLink href={message} target="_blank" rel="noreferrer" variant={fresh ? "primary" : "plain"}>
              <WhatsappLogo aria-hidden="true" />
              Enviarle su horario por WhatsApp
            </ButtonLink>
          )}
        </article>
      </div>

      {series.ending_soon && <Renew key={series.ends_on} series={series} business={name} today={todayKey(timezone)} />}

      {series.billing === "month" && (
        <section aria-labelledby="pagos" className="grid gap-3">
          <h2 id="pagos" className="font-display text-2xl font-bold">
            Pagos por mes
          </h2>
          <ul className="rounded-box border border-edge bg-surface px-4 text-text">
            {series.months.map((month) => (
              <Month key={`${month.month}-${month.amount_paid}-${month.settled}`} series={series} month={month} />
            ))}
          </ul>
        </section>
      )}

      <Dates series={series} timeZone={timezone} />

      {!series.ending_soon && (
        <details className="group rounded-box border border-edge bg-surface text-text">
          <summary className="cursor-pointer rounded-box p-4 font-display text-lg font-bold">Renovar</summary>
          <div className="p-4 pt-0">
            <Renew key={series.ends_on} series={series} business={name} today={todayKey(timezone)} />
          </div>
        </details>
      )}
      {series.remaining > 0 && <End series={series} today={todayKey(timezone)} />}
    </div>
  );
}
