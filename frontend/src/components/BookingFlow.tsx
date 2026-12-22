import { ArrowLeft, CalendarX, WarningCircle, X } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";

import { ApiError, api } from "../lib/api";
import { validateCustomer } from "../lib/customer";
import { useAccount } from "../lib/customerSession";
import { forgetRemembered, readRemembered, saveRemembered } from "../lib/remembered";
import type { CustomerErrors, CustomerValues } from "../lib/customer";
import { formatShortDate, formatTime, groupSlotsByDay, upcomingDays } from "../lib/dates";
import { formatDuration, formatPrice } from "../lib/format";
import { readGoogleProfile } from "../lib/google";
import type { GoogleProfile } from "../lib/google";
import { useAvailability, useRentalDay } from "../lib/queries";
import { saveBooking } from "../lib/storage";
import type { PublicBusiness } from "../lib/types";
import { whatsappLink } from "../lib/whatsapp";
import { chosenEnd, isRental, minutesBetween } from "../lib/rental";
import type { RentalChoice } from "../lib/rental";
import { Box } from "./Box";
import { Button, ButtonLink } from "./Button";
import { DateStrip } from "./DateStrip";
import { CheckField, Field } from "./Field";
import { GoogleSignInButton, googleClientId } from "./GoogleSignInButton";
import { Picture } from "./Picture";
import { RentalGrid } from "./RentalGrid";
import { RentalPrices } from "./RentalPrices";
import { ServiceDetails } from "./ServiceDetails";
import { ServicePicker, bookableOptions, optionId, optionTitle, Place, placeOf } from "./ServicePicker";
import type { BookableOption } from "./ServicePicker";
import { Skeleton } from "./Skeleton";
import { Spinner } from "./Spinner";
import { TextAreaField } from "./TextAreaField";
import { SlotGrid } from "./SlotGrid";

const DAYS_SHOWN = 14;

/** Where a message could easily carry health data, which is better not written down here. */
const HEALTH = new Set(["psicologia", "salud", "odontologia"]);

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`step-${number}`} className="flex flex-col gap-4">
      <h2 id={`step-${number}`} className="flex items-center gap-3 font-display text-2xl font-bold leading-none">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-line text-lg text-paper"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const EMPTY_FORM: CustomerValues = { name: "", phone: "", email: "", accepted: false };

/** Server field names -> form field names. */
const SERVER_FIELDS: Record<string, keyof CustomerValues> = {
  "customer.name": "name",
  "customer.phone": "phone",
  "customer.email": "email",
  accepted_terms: "accepted",
};

/** Lets the booking button, drawn outside the form on a phone, still send it. */
const FORM_ID = "reserva-form";

/** The steps of booking on a phone: what, when, and who. */
type StepKey = "que" | "cuando" | "datos";

const STEP_TITLE: Record<StepKey, string> = {
  que: "¿Qué reservas?",
  cuando: "¿Cuándo?",
  datos: "¿A nombre de quién?",
};

/**
 * Organized service rows on a phone, each with a rounded thumbnail, title, duration/rate and a "Reservar" CTA.
 */
function ServiceList({ options, onBook }: { options: BookableOption[]; onBook: (key: string) => void }) {
  return (
    <ul className="grid gap-3">
      {options.map((option) => {
        const key = optionId(option);
        const price = formatPrice(option.service.reference_price);
        const name = optionTitle(option, options);
        return (
          <li
            key={key}
            className="flex items-center gap-3.5 rounded-box border border-edge bg-paper p-3 max-[350px]:flex-wrap"
          >
            {option.service.image_url && (
              <Picture src={option.service.image_url} className="size-16 shrink-0 rounded-xl border border-edge object-cover" />
            )}

            <div className="min-w-0 flex-1">
              <p className="break-words font-display text-lg font-bold leading-tight">{name}</p>
              <Place name={placeOf(option, options)} className="mt-0.5 text-muted" />
              {isRental(option.service) ? (
                <RentalPrices service={option.service} className="mt-0.5 text-muted" />
              ) : (
                <p className="mt-0.5 text-sm text-muted">
                  {formatDuration(option.service.duration_minutes)}
                  {price ? ` · ${price}` : ""}
                </p>
              )}
              {option.service.description && (
                <p className="mt-0.5 line-clamp-2 text-sm text-muted">{option.service.description}</p>
              )}
            </div>

            <Button onClick={() => onBook(key)} aria-label={`Reservar ${name}`} className="shrink-0 max-[350px]:w-full">
              Reservar
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function BookingFlow({ business }: { business: PublicBusiness }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const timeZone = business.timezone;

  const options = useMemo(() => bookableOptions(business.resources), [business.resources]);
  const [optionKey, setOptionKey] = useState(() => (options[0] ? optionId(options[0]) : ""));
  const option = options.find((candidate) => optionId(candidate) === optionKey) ?? options[0];

  // By time (D135): the customer picks where it starts and how long it lasts, instead of a fixed slot.
  const byTime = Boolean(option && isRental(option.service));

  const days = useMemo(() => upcomingDays(timeZone, DAYS_SHOWN), [timeZone]);
  const availability = useAvailability(
    business.slug,
    option
      ? { resource: option.resource.id, service: option.service.id, from: days[0]!, to: days[days.length - 1]! }
      : null,
  );

  const slotsByDay = useMemo(
    () => groupSlotsByDay(availability.data?.slots ?? [], timeZone),
    [availability.data, timeZone],
  );
  const availableDays = useMemo(() => new Set(slotsByDay.keys()), [slotsByDay]);
  const firstDay = days.find((day) => availableDays.has(day)) ?? null;

  // Until the customer touches anything, the nearest free slot is already chosen. By time nothing is: how long
  // it lasts is theirs to say.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<RentalChoice | null>(null);
  const day = pickedDay && availableDays.has(pickedDay) ? pickedDay : firstDay;
  const daySlots = (day && slotsByDay.get(day)) || [];
  const nearest = firstDay ? (slotsByDay.get(firstDay)?.[0]?.starts_at ?? null) : null;
  const slot =
    pickedSlot && daySlots.some((candidate) => candidate.starts_at === pickedSlot)
      ? pickedSlot
      : pickedDay
        ? null
        : nearest;

  const rentalDay = useRentalDay(
    business.slug,
    byTime && option && day
      ? { resource: option.resource.id, service: option.service.id, date: day }
      : null,
  );

  // Only what the server still offers counts as chosen: a block someone else took drops the choice.
  const end = chosenEnd(rentalDay.data, pickedTime);
  const time = end && pickedTime ? pickedTime : null;
  const hasTimeSelection = byTime ? time !== null : Boolean(slot);

  // What this person typed on an earlier booking, if they asked to keep it. The terms are never kept.
  const account = useAccount();
  const wide = useWide();

  // On a phone or a tablet the booking goes in full-screen steps (D133). The step is in the address (?paso=), so
  // the phone's own "back" goes to the previous step, and nothing typed is lost on the way.
  const [params, setParams] = useSearchParams();
  const flowSteps: StepKey[] = options.length > 1 ? ["que", "cuando", "datos"] : ["cuando", "datos"];
  const asked = params.get("paso") as StepKey | null;
  const current = !wide && asked && flowSteps.includes(asked) ? asked : null;
  // The last step needs an hour: without one (it was taken, or the address was typed), back to choosing it.
  const shown: StepKey | null = current === "datos" && !hasTimeSelection ? "cuando" : current;
  // Where the steps were opened, to close them with as many "backs" as steps were walked.
  const openedAt = useRef<number | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const open = shown !== null;

  useEffect(() => {
    if (!shown) {
      openedAt.current = null;
      return;
    }
    // Each step is a new screen: a screen reader starts at its title.
    titleRef.current?.focus();
  }, [shown]);

  useEffect(() => {
    if (!open) return;
    // The page behind does not scroll while the steps cover it.
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [open]);

  function setStep(step: StepKey | null, replace = false) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (step) next.set("paso", step);
        else next.delete("paso");
        return next;
      },
      { replace },
    );
  }

  function openAt(step: StepKey) {
    openedAt.current = flowSteps.indexOf(step);
    setStep(step);
  }

  function closeFlow() {
    const opened = openedAt.current;
    const index = shown ? flowSteps.indexOf(shown) : 0;
    openedAt.current = null;
    if (opened === null) setStep(null, true);
    else navigate(-(index - opened + 1));
  }

  function goTo(target: StepKey) {
    const index = shown ? flowSteps.indexOf(shown) : 0;
    const wanted = flowSteps.indexOf(target);
    const opened = openedAt.current;
    // A step before where they started (the service, chosen on the page) is on the page: close to it.
    if (wanted === -1 || (opened !== null && wanted < opened)) closeFlow();
    else if (opened === null) setStep(target, true);
    else if (wanted < index) navigate(wanted - index);
  }

  function stepBack() {
    const index = shown ? flowSteps.indexOf(shown) : 0;
    const opened = openedAt.current;
    if (opened !== null && index > opened) navigate(-1);
    else if (opened === null && index > 0) setStep(flowSteps[index - 1]!, true);
    else closeFlow();
  }

  function stepForward() {
    const index = shown ? flowSteps.indexOf(shown) : 0;
    const next = flowSteps[index + 1];
    if (next) setStep(next);
  }
  const [remembered, setRemembered] = useState(readRemembered);
  const [remember, setRemember] = useState(true);
  // About this booking only, so it is never remembered for the next one.
  const [note, setNote] = useState("");
  const [form, setForm] = useState<CustomerValues>(() =>
    remembered ? { ...EMPTY_FORM, name: remembered.name, phone: remembered.phone, email: remembered.email } : EMPTY_FORM,
  );
  // Set when the customer signs in with Google: the server verifies the token, so the booking counts as verified.
  const [google, setGoogle] = useState<{ credential: string; profile: GoogleProfile | null } | null>(null);
  const [errors, setErrors] = useState<CustomerErrors>({});
  const sending = useRef(false);
  const [slotConflict, setSlotConflict] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [focusTick, setFocusTick] = useState(0);

  // Runs after the errors are painted, when the invalid fields can be found.
  useEffect(() => {
    if (focusTick === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [focusTick]);

  function chooseOption(key: string) {
    setOptionKey(key);
    setPickedDay(null);
    setPickedSlot(null);
    setPickedTime(null);
  }

  const create = useMutation({
    retry: false,
    networkMode: "always",
    onSettled: () => { sending.current = false; },
    mutationFn: () =>
      api.createBooking(business.slug, {
        ...(google ? { google_credential: google.credential } : {}),
        service: option!.service.id,
        ...(time ? { starts_at: time.start, ends_at: time.end } : { starts_at: slot! }),
        customer: { name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() },
        accepted_terms: form.accepted,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (booking) => {
      if (remember) saveRemembered(form);
      else forgetRemembered();
      saveBooking({
        slug: business.slug,
        token: booking.manage_token,
        businessName: business.name,
        timeZone: business.timezone,
      });
      queryClient.setQueryData(["booking", booking.manage_token], booking);
      navigate(`/${business.slug}/reserva/${booking.manage_token}`, { state: { fresh: true } });
    },
    onError: (error) => {
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
        setUncertain(true);
        return;
      }
      if (error.code === "invalid") {
        const fromServer: CustomerErrors = {};
        for (const [field, message] of Object.entries(error.fields)) {
          const key = SERVER_FIELDS[field];
          if (key) fromServer[key] = message;
        }
        setErrors(fromServer);
        setFormError(Object.keys(fromServer).length ? null : error.message);
        return;
      }
      setFormError(error.message);
      // A token Google or the server did not accept is dropped, so the customer can try again or book without it.
      if (error.code.includes("google")) setGoogle(null);
      if (error.code === "slot_unavailable") {
        setSlotConflict(true);
        // Someone else took it: forget the choice and show what is free now.
        setPickedSlot(null);
        setPickedTime(null);
        void queryClient.invalidateQueries({ queryKey: ["availability", business.slug] });
        void queryClient.invalidateQueries({ queryKey: ["rentalDay", business.slug] });
        // In steps, back to the hours, where the message is read next to what is free now.
        if (current === "datos" && openedAt.current !== null) navigate(-1);
      }
    },
  });

  // Errors make no sense once the booking being described changes.
  useEffect(() => setFormError(null), [slot, pickedTime, optionKey]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || uncertain || !hasTimeSelection) return;
    if (!navigator.onLine) {
      setFormError("Conéctate a internet para enviar la reserva.");
      return;
    }
    const found = validateCustomer(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      setFocusTick((tick) => tick + 1);
      return;
    }
    sending.current = true;
    create.mutate();
  }

  if (!option) {
    return (
      <Box className="p-5 sm:p-6">
        <p className="font-display text-xl font-bold">Este negocio todavía no tiene nada para reservar.</p>
      </Box>
    );
  }

  const optionDisplayName = optionTitle(option, options);
  const place = placeOf(option, options);
  // By time there is a price only once there is a stretch of time to put a price on.
  const price = byTime
    ? formatPrice(end?.price)
    : formatPrice(option.service.reference_price);
  const contact = whatsappLink(business.whatsapp, `Hola, quisiera reservar ${optionDisplayName}.`);
  const noSlotsAtAll = availability.isSuccess && availableDays.size === 0;

  // --- The pieces, the same on every screen. ---

  const serviceStep = (
    <>
      <ServicePicker options={options} selected={optionId(option)} onSelect={chooseOption} />
      {(option.service.includes?.length ?? 0) > 0 && (
        <section aria-label={`Sobre ${optionDisplayName}`} className="rounded-box border border-edge bg-paper p-4">
          <ServiceDetails service={{ ...option.service, description: "" }} />
        </section>
      )}
    </>
  );

  const whenStep = (
    <>
      {availability.isPending && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-[88px] w-[68px] shrink-0" />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-[60px]" />
            ))}
          </div>
        </div>
      )}

      {availability.isError && (
        <div role="alert" className="flex flex-col gap-3 rounded-box border border-danger p-4">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <WarningCircle aria-hidden="true" />
            No pudimos cargar los horarios.
          </p>
          <Button variant="plain" onClick={() => void availability.refetch()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {noSlotsAtAll && (
        <div className="flex flex-col items-start gap-4 rounded-box border border-dashed border-edge p-5">
          <CalendarX size={36} aria-hidden="true" />
          <p className="font-display text-xl font-bold leading-tight">No hay horarios libres en los próximos {DAYS_SHOWN} días.</p>
          {contact && (
            <ButtonLink href={contact} target="_blank" rel="noreferrer" variant="plain">
              Preguntar por WhatsApp
            </ButtonLink>
          )}
        </div>
      )}

      {availability.isSuccess && !noSlotsAtAll && (
        <>
          <DateStrip
            days={days}
            available={availableDays}
            selected={day}
            onSelect={(next) => {
              setPickedDay(next);
              setPickedSlot(null);
              setPickedTime(null);
            }}
          />
          {byTime ? (
            <>
              {rentalDay.isPending && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} className="h-[54px]" />
                  ))}
                </div>
              )}
              {rentalDay.isError && (
                <div role="alert" className="flex flex-col gap-3 rounded-box border border-danger p-4">
                  <p className="flex items-center gap-2 font-semibold text-danger">
                    <WarningCircle aria-hidden="true" />
                    No pudimos cargar las horas de ese día.
                  </p>
                  <Button variant="plain" onClick={() => void rentalDay.refetch()}>
                    Intentar otra vez
                  </Button>
                </div>
              )}
              {rentalDay.isSuccess && (
                <RentalGrid
                  day={rentalDay.data}
                  shortest={option.service.duration_minutes}
                  longest={option.service.max_duration_minutes}
                  timeZone={timeZone}
                  choice={time}
                  onChange={(next) => {
                    setPickedDay(day);
                    setSlotConflict(false);
                    setPickedTime(next);
                  }}
                />
              )}
            </>
          ) : (
            <>
            <p className="text-sm text-muted">Toca la hora en que quieres empezar. Solo ves las que están libres.</p>
            <SlotGrid
              slots={daySlots}
              timeZone={timeZone}
              selected={slot}
              nearest={nearest}
              onSelect={(startsAt) => {
                setPickedDay(day);
                setSlotConflict(false);
                setPickedSlot(startsAt);
              }}
            />
            </>
          )}
        </>
      )}
    </>
  );

  const selectedSlot = byTime ? undefined : daySlots.find((item) => item.starts_at === slot);
  const whoStep = (
    <div className="grid gap-5">
      {(time || selectedSlot) && (
        <section aria-label="Resumen de la reserva" className="grid gap-1 rounded-box border border-edge bg-tint p-4">
          <h3 className="text-sm font-semibold text-muted">Revisa tu reserva</h3>
          <p className="font-display text-lg font-bold leading-tight">{business.name}</p>
          <p className="font-semibold">{optionDisplayName}</p>
          <Place name={place} />
          {time ? (
            <>
              <p>{formatShortDate(time.start, timeZone)} · {formatTime(time.start, timeZone)} a {formatTime(time.end, timeZone)}</p>
              <p className="font-semibold">Total: {formatDuration(minutesBetween(time.start, time.end))}{price ? ` · ${price}` : ""}</p>
            </>
          ) : (
            selectedSlot && (
              <>
                <p>{formatShortDate(selectedSlot.starts_at, timeZone)} · {formatTime(selectedSlot.starts_at, timeZone)} a {formatTime(selectedSlot.ends_at, timeZone)}</p>
                {price && <p className="font-semibold">Precio de referencia: {price}</p>}
              </>
            )
          )}
          <p className="text-sm text-muted">Al enviar, te mostraremos si quedó confirmada o pendiente.</p>
        </section>
      )}
      {!account && !remembered && <p className="text-muted">No necesitas crear una cuenta: solo tu nombre y tu celular.</p>}
      {remembered && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box border border-dashed border-edge p-3">
          <p className="text-sm font-semibold">
            {account ? "Usamos los datos de tu cuenta." : "Usamos los datos que guardaste en este celular."}
          </p>
          <button
            type="button"
            onClick={() => {
              // Signed in, the account keeps its data: this booking just starts empty.
              if (!account) forgetRemembered();
              setRemembered(null);
              setForm((current) => ({ ...current, name: "", phone: "", email: "" }));
            }}
            className="min-h-[44px] px-1 text-sm font-semibold underline underline-offset-4"
          >
            Usar otros datos
          </button>
        </div>
      )}
      {account && (
        // Signed in on the site (D130): the booking is verified without asking Google again.
        <p role="status" className="rounded-box border border-dashed border-edge p-4 font-semibold">
          Reservas con tu cuenta ({account.email}). Tu reserva queda verificada.
        </p>
      )}
      {!account && googleClientId() && (
        <div className="grid gap-3 rounded-box border border-dashed border-edge p-4">
          {google ? (
            <>
              <p role="status" className="font-semibold">
                Entraste con Google{google.profile ? ` como ${google.profile.email}` : ""}. Tu reserva queda verificada.
              </p>
              <Button variant="plain" onClick={() => setGoogle(null)}>
                Quitar
              </Button>
            </>
          ) : (
            <>
              <GoogleSignInButton
                onCredential={(credential) => {
                  const profile = readGoogleProfile(credential);
                  setGoogle({ credential, profile });
                  if (profile) setForm((current) => ({ ...current, name: current.name || profile.name, email: profile.email }));
                }}
                onError={setFormError}
              />
              <p className="text-sm text-muted">Opcional. Con Google, el negocio sabe que eres tú y puede confirmarte más rápido.</p>
            </>
          )}
        </div>
      )}
      <Field
        label="Tu nombre"
        autoComplete="name"
        value={form.name}
        error={errors.name}
        onChange={(event) => setForm({ ...form, name: event.target.value })}
      />
      <Field
        label="Tu celular"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="987 654 321"
        hint="Para avisarte si algo cambia."
        value={form.phone}
        error={errors.phone}
        onChange={(event) => setForm({ ...form, phone: event.target.value })}
      />
      <Field
        label="Correo (opcional)"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={form.email}
        error={errors.email}
        readOnly={Boolean(google?.profile) || Boolean(account)}
        hint={google?.profile || account ? "Es el de tu cuenta de Google." : undefined}
        onChange={(event) => setForm({ ...form, email: event.target.value })}
      />
      <TextAreaField
        label="¿Algo que deba saber el negocio? (opcional)"
        rows={2}
        maxLength={300}
        placeholder="Por ejemplo: es para mi hijo, somos 10, llego justo."
        hint={
          HEALTH.has(business.category ?? "")
            ? "Solo lo ve el negocio. No cuentes detalles de tu salud aquí: eso, mejor en la cita."
            : "Solo lo ve el negocio."
        }
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <CheckField
        label={
          account
            ? "Guardar mis datos en mi cuenta, para no escribirlos otra vez."
            : "Recordar mis datos en este celular, para no escribirlos otra vez."
        }
        checked={remember}
        onChange={(event) => setRemember(event.target.checked)}
      />
      <CheckField
        label={`Acepto que ${business.name} use mis datos para gestionar esta reserva.`}
        checked={form.accepted}
        error={errors.accepted}
        onChange={(event) => setForm({ ...form, accepted: event.target.checked })}
      />
    </div>
  );

  const errorBox = (formError || uncertain || slotConflict) && (
    <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
      <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
      {uncertain ? "No pudimos verificar si se registró. Revisa Mis reservas o tu correo si lo dejaste. Si no encuentras el boleto, consulta al negocio antes de volver a reservar." : slotConflict ? "Ese horario ya no está disponible. Elige otro." : formError}
    </p>
  );

  const bookLabel = create.isPending ? "Reservando" : price ? `Reservar ${price}` : "Reservar";
  const chosenWhen = byTime
    ? time
      ? `${formatShortDate(time.start, timeZone)} ${formatTime(time.start, timeZone)} a ${formatTime(time.end, timeZone)}`
      : null
    : slot
      ? `${formatShortDate(slot, timeZone)} ${formatTime(slot, timeZone)}`
      : null;

  const sendingNow = create.isPending && (
    <Sending what={`${business.name} · ${optionDisplayName}`} when={chosenWhen} />
  );

  // --- A computer: everything in view, one form with its steps one under the other. ---

  if (wide) {
    return (
      <Box className="p-5 sm:p-6">
        <form id={FORM_ID} ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-8">
          {options.length > 1 && (
            <Step number={1} title="¿Qué reservas?">
              {serviceStep}
            </Step>
          )}

          {/* With a single service there is nothing to choose, but what it is and includes is still worth saying. */}
          {options.length === 1 && (
            <section aria-label={`Sobre ${optionDisplayName}`} className="grid gap-2 rounded-box border border-edge bg-paper p-4">
              <p className="font-display text-xl font-bold leading-tight">{optionDisplayName}</p>
              <Place name={place} className="text-muted" />
              {byTime && <RentalPrices service={option.service} className="text-muted" />}
              <ServiceDetails service={option.service} />
            </section>
          )}

          <Step number={options.length > 1 ? 2 : 1} title="¿Cuándo?">
            {whenStep}
          </Step>

          {hasTimeSelection && (
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 200, damping: 24 }}>
              <Step number={options.length > 1 ? 3 : 2} title="¿A nombre de quién?">
                {whoStep}
              </Step>
            </motion.div>
          )}

          {errorBox}
          {sendingNow}

          <div className="flex items-center justify-between gap-4">
            <p className="min-w-0 text-sm leading-tight">
              {chosenWhen ? (
                <>
                  <span className="block truncate font-display text-base font-bold">{optionDisplayName}</span>
                  <span className="font-mono text-sm">{chosenWhen}</span>
                </>
              ) : (
                <span className="text-muted">Elige un horario para continuar.</span>
              )}
            </p>
            <Button type="submit" busy={create.isPending} disabled={!hasTimeSelection || uncertain} className="shrink-0 lg:min-w-[200px]">
              {bookLabel}
            </Button>
          </div>
        </form>
      </Box>
    );
  }

  // --- A phone or a tablet (D133): the services on the page, and the booking in full-screen steps. ---

  const stepIndex = shown ? flowSteps.indexOf(shown) : -1;

  return (
    <>
      <Box className="grid gap-4 p-5 sm:p-6">
        <h2 className="font-display text-2xl font-bold leading-none">{options.length > 1 ? "¿Qué reservas?" : "Reservar"}</h2>
        {options.length > 1 ? (
          <ServiceList
            options={options}
            onBook={(key) => {
              chooseOption(key);
              openAt("cuando");
            }}
          />
        ) : (
          <div className="grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-xl font-bold leading-tight">{optionDisplayName}</p>
              {!byTime && price && <p className="shrink-0 font-mono text-lg font-bold">{price}</p>}
            </div>
            <Place name={place} className="text-muted" />
            {byTime && <RentalPrices service={option.service} className="text-muted" />}
            <ServiceDetails service={option.service} />
            <Button onClick={() => openAt("cuando")}>Elegir día y hora</Button>
          </div>
        )}
      </Box>

      {/* The bar at the bottom of the page: drawn at the end of it, so the sticky tabs never cover it. */}
      {createPortal(
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-paper px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
            <p className="min-w-0 text-sm leading-tight">
              <span className="block truncate font-display text-base font-bold">{optionDisplayName}</span>
              <span className="text-muted">
                {!byTime && price ? price : "Elige día y hora"}
              </span>
            </p>
            <Button onClick={() => openAt(flowSteps[0]!)} className="shrink-0">
              Reservar
            </Button>
          </div>
        </div>,
        document.body,
      )}

      {shown &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="paso-titulo"
            className="fixed inset-0 z-40 flex flex-col bg-paper text-text"
            onKeyDown={(event) => {
              if (event.key === "Escape") closeFlow();
            }}
          >
            <header className="border-b border-edge bg-surface">
              <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-2">
                <button type="button" onClick={stepBack} aria-label="Atrás" className="press grid size-11 shrink-0 place-items-center rounded-full">
                  <ArrowLeft aria-hidden="true" size={22} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">
                    Paso {stepIndex + 1} de {flowSteps.length}
                  </p>
                  <h2 id="paso-titulo" ref={titleRef} tabIndex={-1} className="truncate font-display text-xl font-bold leading-tight outline-none">
                    {STEP_TITLE[shown]}
                  </h2>
                </div>
                <button type="button" onClick={closeFlow} aria-label="Cerrar la reserva" className="press grid size-11 shrink-0 place-items-center rounded-full">
                  <X aria-hidden="true" size={22} />
                </button>
              </div>
              {/* How far along: a thin line in the business's color. */}
              <div aria-hidden="true" className="h-1 bg-edge">
                <div className="h-full bg-accent motion-safe:transition-[width]" style={{ width: `${((stepIndex + 1) / flowSteps.length) * 100}%` }} />
              </div>
              {/* What is already chosen stays in view, and each piece can be changed with a touch. */}
              <div className="mx-auto flex max-w-2xl flex-wrap gap-2 px-4 py-2">
                <button
                  type="button"
                  onClick={() => goTo("que")}
                  className="press inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-edge bg-paper px-3 text-sm font-semibold"
                >
                  <span className="sr-only">Cambiar el servicio: </span>
                  {optionDisplayName}
                  {!byTime && price ? ` · ${price}` : ""}
                </button>
                {chosenWhen && shown !== "cuando" && (
                  <button
                    type="button"
                    onClick={() => goTo("cuando")}
                    className="press inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-edge bg-paper px-3 font-mono text-sm font-bold"
                  >
                    <span className="sr-only">Cambiar el día y la hora: </span>
                    {chosenWhen}
                  </button>
                )}
              </div>
            </header>

            <form id={FORM_ID} ref={formRef} onSubmit={submit} noValidate className="flex-1 overflow-y-auto">
              <div className="mx-auto grid max-w-2xl content-start gap-5 px-4 py-5">
                {shown === "que" && serviceStep}
                {shown === "cuando" && whenStep}
                {shown === "datos" && whoStep}
                {errorBox}
                {sendingNow}
              </div>
            </form>

            <footer className="border-t border-edge bg-paper px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="mx-auto grid max-w-2xl gap-2">
                {/* By time the grid is long: what was picked and its total stay in view above the button. */}
                {shown === "cuando" && time && (
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 font-semibold">
                    <span className="font-mono">
                      {formatTime(time.start, timeZone)} a {formatTime(time.end, timeZone)}
                    </span>
                    <span>
                      {formatDuration(minutesBetween(time.start, time.end))}
                      {price ? ` · ${price}` : ""}
                    </span>
                  </p>
                )}
                {shown === "datos" ? (
                  <Button type="submit" form={FORM_ID} busy={create.isPending} disabled={!hasTimeSelection || uncertain} className="w-full">
                    {bookLabel}
                  </Button>
                ) : (
                  <Button onClick={stepForward} disabled={shown === "cuando" && !hasTimeSelection} className="w-full">
                    {shown === "cuando" && !hasTimeSelection ? "Elige una hora" : "Continuar"}
                  </Button>
                )}
              </div>
            </footer>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Covers the screen while the booking is sent (D145): nothing can be touched twice, and what is sent stays in sight. */
function Sending({ what, when }: { what: string; when: string | null }) {
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-paper p-6 text-center text-text">
      <div role="status" className="grid max-w-sm justify-items-center gap-4">
        <span className="text-accent-deep">
          <Spinner size={56} />
        </span>
        <p className="font-display text-2xl font-bold">Enviando tu reserva</p>
        <p className="font-semibold">{what}</p>
        {when && <p className="font-mono">{when}</p>}
      </div>
    </div>,
    document.body,
  );
}

/** Whether the screen is 1024 px or wider, where the page has two columns and the bar sits in the form. */
function useWide(): boolean {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const change = () => setWide(media.matches);
    media.addEventListener?.("change", change);
    return () => media.removeEventListener?.("change", change);
  }, []);
  return wide;
}
