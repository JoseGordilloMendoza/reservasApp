import { CalendarX, WarningCircle } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";

import { ApiError, api } from "../lib/api";
import { validateCustomer } from "../lib/customer";
import { useAccount } from "../lib/customerSession";
import { forgetRemembered, readRemembered, saveRemembered } from "../lib/remembered";
import type { CustomerErrors, CustomerValues } from "../lib/customer";
import { formatShortDate, formatTime, groupSlotsByDay, upcomingDays } from "../lib/dates";
import { formatPrice } from "../lib/format";
import { readGoogleProfile } from "../lib/google";
import type { GoogleProfile } from "../lib/google";
import { useAvailability } from "../lib/queries";
import { saveBooking } from "../lib/storage";
import type { PublicBusiness } from "../lib/types";
import { whatsappLink } from "../lib/whatsapp";
import { Box } from "./Box";
import { Button, ButtonLink } from "./Button";
import { DateStrip } from "./DateStrip";
import { CheckField, Field } from "./Field";
import { GoogleSignInButton, googleClientId } from "./GoogleSignInButton";
import { ServiceDetails, hasDetails } from "./ServiceDetails";
import { ServicePicker, bookableOptions, optionId } from "./ServicePicker";
import { Skeleton } from "./Skeleton";
import { SlotGrid } from "./SlotGrid";

const DAYS_SHOWN = 14;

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

export function BookingFlow({ business }: { business: PublicBusiness }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const timeZone = business.timezone;

  const options = useMemo(() => bookableOptions(business.resources), [business.resources]);
  const [optionKey, setOptionKey] = useState(() => (options[0] ? optionId(options[0]) : ""));
  const option = options.find((candidate) => optionId(candidate) === optionKey) ?? options[0];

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

  // Until the customer touches anything, the nearest free slot is already chosen.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);
  const day = pickedDay && availableDays.has(pickedDay) ? pickedDay : firstDay;
  const daySlots = (day && slotsByDay.get(day)) || [];
  const nearest = firstDay ? (slotsByDay.get(firstDay)?.[0]?.starts_at ?? null) : null;
  const slot =
    pickedSlot && daySlots.some((candidate) => candidate.starts_at === pickedSlot)
      ? pickedSlot
      : pickedDay
        ? null
        : nearest;

  // What this person typed on an earlier booking, if they asked to keep it. The terms are never kept.
  const account = useAccount();
  const wide = useWide();
  const [remembered, setRemembered] = useState(readRemembered);
  const [remember, setRemember] = useState(true);
  const [form, setForm] = useState<CustomerValues>(() =>
    remembered ? { ...EMPTY_FORM, name: remembered.name, phone: remembered.phone, email: remembered.email } : EMPTY_FORM,
  );
  // Set when the customer signs in with Google: the server verifies the token, so the booking counts as verified.
  const [google, setGoogle] = useState<{ credential: string; profile: GoogleProfile | null } | null>(null);
  const [errors, setErrors] = useState<CustomerErrors>({});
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
  }

  const create = useMutation({
    mutationFn: () =>
      api.createBooking(business.slug, {
        ...(google ? { google_credential: google.credential } : {}),
        service: option!.service.id,
        starts_at: slot!,
        customer: { name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() },
        accepted_terms: form.accepted,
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
      if (!(error instanceof ApiError)) {
        setFormError("Algo salió mal. Inténtalo de nuevo en un momento.");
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
        // Someone else took it: forget the choice and show what is free now.
        setPickedSlot(null);
        void queryClient.invalidateQueries({ queryKey: ["availability", business.slug] });
      }
    },
  });

  // Errors make no sense once the booking being described changes.
  useEffect(() => setFormError(null), [slot, optionKey]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateCustomer(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      setFocusTick((tick) => tick + 1);
      return;
    }
    create.mutate();
  }

  if (!option) {
    return (
      <Box className="p-5 sm:p-6">
        <p className="font-display text-xl font-bold">Este negocio todavía no tiene nada para reservar.</p>
      </Box>
    );
  }

  const price = formatPrice(option.service.reference_price);
  const contact = whatsappLink(business.whatsapp, `Hola, quisiera reservar ${option.service.name}.`);
  const noSlotsAtAll = availability.isSuccess && availableDays.size === 0;

  // What is chosen and the button to book: in the form on a wide screen, fixed at the bottom below that.
  const bar = (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-paper px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
      <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
        <p className="min-w-0 text-sm leading-tight">
          {slot ? (
            <>
              <span className="block truncate font-display text-base font-bold">{option.service.name}</span>
              <span className="font-mono text-sm">
                {formatShortDate(slot, timeZone)} {formatTime(slot, timeZone)}
              </span>
            </>
          ) : (
            <span className="text-muted">Elige un horario para continuar.</span>
          )}
        </p>
        <Button type="submit" form={FORM_ID} disabled={!slot || create.isPending} className="shrink-0 lg:min-w-[200px]">
          {create.isPending ? "Reservando" : price ? `Reservar ${price}` : "Reservar"}
        </Button>
      </div>
    </div>
  );

  return (
    <Box className="p-5 sm:p-6">
      <form id={FORM_ID} ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-8">
        {options.length > 1 && (
          <Step number={1} title="¿Qué reservas?">
            <ServicePicker options={options} selected={optionId(option)} onSelect={chooseOption} />
            {(option.service.includes?.length ?? 0) > 0 && (
              <section aria-label={`Sobre ${option.service.name}`} className="rounded-box border border-edge bg-paper p-4">
                <ServiceDetails service={{ ...option.service, description: "" }} />
              </section>
            )}
          </Step>
        )}

        {/* With a single service there is nothing to choose, but what it is and includes is still worth saying. */}
        {options.length === 1 && hasDetails(option.service) && (
          <section aria-label={`Sobre ${option.service.name}`} className="grid gap-2 rounded-box border border-edge bg-paper p-4">
            <p className="font-display text-xl font-bold leading-tight">{option.service.name}</p>
            <ServiceDetails service={option.service} />
          </section>
        )}

        <Step number={options.length > 1 ? 2 : 1} title="¿Cuándo?">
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
              <p className="font-display text-xl font-bold leading-tight">
                No hay horarios libres en los próximos {DAYS_SHOWN} días.
              </p>
              {contact && (
                <ButtonLink href={contact} target="_blank" rel="noreferrer" variant="plain">
                  Preguntar por WhatsApp
                </ButtonLink>
              )}
            </div>
          )}

          {availability.isSuccess && !noSlotsAtAll && (
            <>
              <DateStrip days={days} available={availableDays} selected={day} onSelect={(next) => {
                setPickedDay(next);
                setPickedSlot(null);
              }} />
              <SlotGrid
                slots={daySlots}
                timeZone={timeZone}
                selected={slot}
                nearest={nearest}
                onSelect={(startsAt) => {
                  setPickedDay(day);
                  setPickedSlot(startsAt);
                }}
              />
            </>
          )}
        </Step>

        {slot && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 200, damping: 24 }}>
            <Step number={options.length > 1 ? 3 : 2} title="¿A nombre de quién?">
              <div className="grid gap-5">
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
            </Step>
          </motion.div>
        )}

        {formError && (
          <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {formError}
          </p>
        )}

        {wide && bar}
      </form>
      {/* Below 1024 px the bar is fixed at the bottom of the screen. It is drawn at the end of the page, outside the
          animated column, so nothing on the page (the sticky tabs) can end up above it. Its button still sends the
          form, through the form's id. */}
      {!wide && createPortal(bar, document.body)}
    </Box>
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
