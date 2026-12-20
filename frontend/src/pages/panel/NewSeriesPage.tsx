import { ArrowLeft, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { Field } from "../../components/Field";
import { DateChoice, UntilField } from "../../components/panel/SeriesFields";
import { Skeleton } from "../../components/Skeleton";
import { validateCustomer } from "../../lib/customer";
import { addDays, todayKey } from "../../lib/dates";
import { formatPrice } from "../../lib/format";
import { ApiError } from "../../lib/http";
import { panelApi } from "../../lib/panelApi";
import type { PanelBusiness, PanelService, SeriesBilling, SeriesPlan } from "../../lib/panelTypes";
import { usePanelBusiness, useSeriesChange, useSeriesPlan, useServices } from "../../lib/panelQueries";
import { isRental } from "../../lib/rental";
import { WEEKDAYS } from "../../lib/schedule";
import { monthsFrom } from "../../lib/series";
import { ServiceChoice } from "./NewBookingPage";

const PRICE = /^\d{1,6}([.,]\d{1,2})?$/;

const BILLINGS: { id: SeriesBilling; label: string; hint: string }[] = [
  { id: "each", label: "Por fecha", hint: "Cada vez que viene. El pago se anota en cada reserva." },
  { id: "month", label: "Por mes", hint: "Un monto fijo al mes, venga las veces que venga." },
];

const SERVER_FIELDS: Record<string, string> = {
  "customer.name": "name",
  "customer.phone": "phone",
  price: "price",
  end_time: "end",
};

/** "18:00" + 60 -> "19:00", around midnight too. */
function later(time: string, minutes: number): string {
  const [hours = 0, rest = 0] = time.split(":").map(Number);
  const total = (hours * 60 + rest + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function NewSeriesPage() {
  const business = usePanelBusiness();
  const services = useServices();
  const active = (services.data?.results ?? []).filter((service) => service.is_active);

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link
        to="/panel/fijos"
        className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4"
      >
        <ArrowLeft aria-hidden="true" />
        Clientes fijos
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Nuevo cliente fijo</h1>

      {business.data && services.data ? (
        active.length > 0 ? (
          <SeriesForm business={business.data} services={active} />
        ) : (
          <div className="grid gap-3 rounded-box border border-dashed border-edge p-5">
            <p className="font-display text-xl font-bold leading-tight">Primero agrega un servicio</p>
            <Link to="/panel/ajustes/servicios" className={buttonClass("primary")}>
              Ir a servicios
            </Link>
          </div>
        )
      ) : business.isError || services.isError ? (
        <p role="alert" className="font-semibold text-danger">
          No pudimos cargar tus servicios. Recarga la página.
        </p>
      ) : (
        <Skeleton className="h-[420px]" />
      )}
    </div>
  );
}

function SeriesForm({ business, services }: { business: PanelBusiness; services: PanelService[] }) {
  const navigate = useNavigate();
  const tomorrow = addDays(todayKey(business.timezone), 1);
  const [serviceId, setServiceId] = useState(services[0]!.id);
  const service = services.find((each) => each.id === serviceId) ?? services[0]!;
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [start, setStart] = useState("18:00");
  // Untouched, it ends when the service usually does.
  const [typedEnd, setTypedEnd] = useState<string | null>(null);
  const end = typedEnd ?? (start ? later(start, service.duration_minutes) : "");
  const [from, setFrom] = useState(tomorrow);
  const [typedUntil, setTypedUntil] = useState<string | null>(null);
  const until = typedUntil ?? (from ? monthsFrom(from, 3) : "");
  const [customer, setCustomer] = useState({ name: "", phone: "", email: "" });
  const [billing, setBilling] = useState<SeriesBilling>("each");
  const [price, setPrice] = useState("");
  const [left, setLeft] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const create = useSeriesChange(panelApi.createSeries);

  const ready = weekdays.length > 0 && start && end && start !== end && from && until && until >= from;
  const plan: SeriesPlan | null = ready
    ? { service: service.id, weekdays, start_time: start, end_time: end, starts_on: from, ends_on: until }
    : null;
  const dates = useSeriesPlan(plan);
  const found = (plan && dates.data) || [];
  const booked = found.filter((each) => each.state === "free" && !left.includes(each.date));
  const typed = PRICE.test(price.trim()) ? Number(price.trim().replace(",", ".")) : null;
  const usual = booked[0]?.price ?? (isRental(service) ? null : service.reference_price);
  const total =
    billing === "month" || booked.length === 0
      ? null
      : typed !== null
        ? typed * booked.length
        : booked.every((each) => each.price !== null)
          ? booked.reduce((sum, each) => sum + Number(each.price), 0)
          : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const wrong: Record<string, string | undefined> = { ...validateCustomer({ ...customer, accepted: true }) };
    delete wrong.accepted;
    if (weekdays.length === 0) wrong.weekdays = "Elige al menos un día.";
    if (!start || !end) wrong.end = "Pon desde y hasta qué hora.";
    else if (start === end) wrong.end = "Debe terminar después de empezar.";
    if (!from) wrong.from = "Elige desde cuándo.";
    else if (!until || until < from) wrong.until = "Debe ser después de la fecha en que empieza.";
    if (price.trim() && typed === null) wrong.price = "Escribe el precio en soles, por ejemplo 45 o 45.50.";
    else if (billing === "month" && typed === null) wrong.price = "Escribe cuánto paga al mes.";
    setErrors(wrong);
    if (Object.values(wrong).some(Boolean) || !plan || booked.length === 0) return;

    create.mutate(
      {
        ...plan,
        customer: { name: customer.name.trim(), phone: customer.phone.trim(), email: customer.email.trim() },
        billing,
        price: typed === null ? null : typed.toFixed(2),
        skip: found.filter((each) => each.state !== "free" || left.includes(each.date)).map((each) => each.date),
      },
      {
        onSuccess: (series) => navigate(`/panel/fijos/${series.id}`, { replace: true, state: { fresh: true } }),
        onError: (error) => {
          if (!(error instanceof ApiError)) return;
          const fields: Record<string, string> = {};
          for (const [field, message] of Object.entries(error.fields)) {
            const key = SERVER_FIELDS[field];
            if (key) fields[key] = message;
          }
          setErrors(fields);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-8">
      {services.length > 1 && (
        <section aria-labelledby="que" className="grid gap-3">
          <h2 id="que" className="font-display text-2xl font-bold">
            ¿Qué reserva?
          </h2>
          <ServiceChoice services={services} selected={service.id} onSelect={setServiceId} />
        </section>
      )}

      <section aria-labelledby="cuando" className="grid gap-4">
        <h2 id="cuando" className="font-display text-2xl font-bold">
          ¿Qué días y a qué hora?
        </h2>
        <div className="grid gap-2">
          <div role="group" aria-label="Días de la semana" className="grid grid-cols-7 gap-1.5 sm:max-w-md">
            {WEEKDAYS.map((name, weekday) => {
              const on = weekdays.includes(weekday);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  aria-label={name}
                  onClick={() => setWeekdays((current) => (on ? current.filter((day) => day !== weekday) : [...current, weekday].sort()))}
                  className={
                    "press min-h-[48px] rounded-xl border text-sm font-bold " +
                    (on ? "border-accent bg-accent text-on-accent" : "border-edge-strong bg-surface text-text")
                  }
                >
                  {name.slice(0, 2)}
                </button>
              );
            })}
          </div>
          {errors.weekdays && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {errors.weekdays}
            </p>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2">
          <Field label="Desde" type="time" step={300} value={start} onChange={(event) => setStart(event.target.value)} />
          <Field
            label="Hasta"
            type="time"
            step={300}
            value={end}
            error={errors.end}
            hint={end && start && end < start ? "Termina al día siguiente." : undefined}
            onChange={(event) => setTypedEnd(event.target.value)}
          />
          <Field label="Empieza el" type="date" value={from} error={errors.from} onChange={(event) => setFrom(event.target.value)} />
          {from && <UntilField from={from} value={until} error={errors.until} onChange={setTypedUntil} />}
        </div>

        {plan && dates.isPending && <Skeleton className="h-[160px]" />}
        {plan && dates.isError && (
          <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {dates.error.message}
          </p>
        )}
        {found.length > 0 && (
          <DateChoice
            dates={found}
            left={left}
            onToggle={(day) => setLeft((current) => (current.includes(day) ? current.filter((each) => each !== day) : [...current, day]))}
          />
        )}
      </section>

      <section aria-labelledby="pago" className="grid gap-4">
        <h2 id="pago" className="font-display text-2xl font-bold">
          ¿Cómo quedaron con el pago?
        </h2>
        <div role="radiogroup" aria-labelledby="pago" className="grid gap-3 sm:grid-cols-2">
          {BILLINGS.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={billing === id}
              onClick={() => {
                // "45 each time" is not "45 a month": the amount is asked again.
                if (billing !== id) setPrice("");
                setBilling(id);
              }}
              className={
                "press grid content-start gap-1 rounded-box border border-edge px-4 py-3 text-left " +
                (billing === id ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
              }
            >
              <span className="font-display text-lg font-bold leading-tight">{label}</span>
              <span className="text-sm">{hint}</span>
            </button>
          ))}
        </div>
        <Field
          label={billing === "month" ? "Cuánto paga al mes (S/)" : "Precio especial por fecha (S/)"}
          inputMode="decimal"
          autoComplete="off"
          placeholder={billing === "month" ? "200" : "Opcional"}
          hint={
            billing === "month"
              ? "Lo que acordaron. Después marcas cada mes cuando te pague."
              : `Déjalo vacío para cobrar lo de siempre${formatPrice(usual) ? ` (${formatPrice(usual)})` : ""}.`
          }
          value={price}
          error={errors.price}
          onChange={(event) => setPrice(event.target.value)}
        />
        {total !== null && <p className="font-semibold">En total: {formatPrice(total.toFixed(2))}</p>}
      </section>

      <section aria-labelledby="quien" className="grid gap-4">
        <h2 id="quien" className="font-display text-2xl font-bold">
          ¿Quién es?
        </h2>
        <Field
          label="Nombre"
          autoComplete="off"
          value={customer.name}
          error={errors.name}
          onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
        />
        <Field
          label="Celular"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="987 654 321"
          value={customer.phone}
          error={errors.phone}
          onChange={(event) => setCustomer({ ...customer, phone: event.target.value })}
        />
      </section>

      {create.error && Object.values(errors).every((each) => !each) && (
        <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
          <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
          {create.error instanceof ApiError && create.error.code === "series_conflict"
            ? "Alguien reservó una de esas fechas mientras llenabas esto. Mira la lista otra vez y guarda."
            : create.error.message}
        </p>
      )}

      <Button type="submit" busy={create.isPending} disabled={(plan !== null && booked.length === 0)}>
        {create.isPending ? "Reservando" : booked.length > 0 ? `Reservar ${booked.length === 1 ? "1 fecha" : `${booked.length} fechas`}` : "Reservar"}
      </Button>
    </form>
  );
}
