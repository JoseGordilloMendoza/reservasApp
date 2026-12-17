import { ArrowLeft, Check, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { ApiError } from "../../lib/http";
import type { PanelBusiness } from "../../lib/panelTypes";
import { usePanelBusiness, useUpdateBusiness } from "../../lib/panelQueries";
import { RULES, describeValue, ruleError } from "../../lib/rules";

type Mode = "manual" | "automatic" | "trusted";
type BookingMode = "fixed" | "blocks";

const BOOKING_MODES: { id: BookingMode; label: string; hint: string }[] = [
  {
    id: "fixed",
    label: "Por cita fija",
    hint: "Cada servicio tiene su duración y precio fijos. El cliente elige una hora de inicio.",
  },
  {
    id: "blocks",
    label: "Por bloques de tiempo",
    hint: "El cliente elige el espacio y luego marca uno o varios bloques (seguidos o separados) en el día.",
  },
];

const BLOCK_SIZES = [30, 60] as const;

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "manual", label: "Yo confirmo cada reserva", hint: "Llega como pendiente y tú decides." },
  {
    id: "trusted",
    label: "Solo se confirman solas las de clientes de confianza",
    hint: "Quien entra con Google o ya vino antes queda listo al instante. Los demás llegan pendientes para que decidas.",
  },
  { id: "automatic", label: "Se confirman todas solas", hint: "Quedan listas al instante, sin que hagas nada. Cualquiera puede reservar." },
];

const textOf = (business: PanelBusiness) =>
  Object.fromEntries(RULES.map((rule) => [rule.key, String(business.settings[rule.key] ?? "")]));

function RulesForm({ business }: { business: PanelBusiness }) {
  const update = useUpdateBusiness();
  const [bookingMode, setBookingMode] = useState<BookingMode>(
    business.settings.booking_mode === "blocks" ? "blocks" : "fixed",
  );
  const [blockMinutes, setBlockMinutes] = useState<30 | 60>(
    business.settings.default_block_minutes === 60 ? 60 : 30,
  );
  const [mode, setMode] = useState<Mode>(
    business.settings.confirmation_mode === "automatic" || business.settings.confirmation_mode === "trusted"
      ? business.settings.confirmation_mode
      : "manual",
  );
  const [texts, setTexts] = useState(() => textOf(business));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // The hold only matters when some bookings wait for the owner, so it is not asked when all are confirmed alone.
  const shown = RULES.filter((rule) => !rule.manualOnly || mode !== "automatic");

  function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSaved(false);

    const found: Record<string, string> = {};
    for (const rule of shown) {
      const problem = ruleError(rule, texts[rule.key] ?? "");
      if (problem) found[rule.key] = problem;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    // Only what changed is sent; the server keeps the other options as they are.
    const changes: Record<string, number | string> = {};
    if (bookingMode !== (business.settings.booking_mode ?? "fixed")) changes.booking_mode = bookingMode;
    if (blockMinutes !== (business.settings.default_block_minutes ?? 30)) changes.default_block_minutes = blockMinutes;
    if (mode !== business.settings.confirmation_mode) changes.confirmation_mode = mode;
    for (const rule of shown) {
      const value = Number(texts[rule.key]);
      if (value !== business.settings[rule.key]) changes[rule.key] = value;
    }

    if (Object.keys(changes).length === 0) {
      setSaved(true);
      return;
    }

    update.mutate(
      { settings: changes },
      {
        onSuccess: () => setSaved(true),
        onError: (error) => {
          const detail = error instanceof ApiError ? Object.values(error.fields)[0] : undefined;
          setFormError(detail ?? error.message);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <section aria-labelledby="modo-reserva" className="grid gap-3">
        <h2 id="modo-reserva" className="font-display text-xl font-bold">
          ¿Cómo reservan tus clientes?
        </h2>
        <div role="radiogroup" aria-labelledby="modo-reserva" className="grid gap-3 sm:grid-cols-2">
          {BOOKING_MODES.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={bookingMode === id}
              onClick={() => {
                setSaved(false);
                setBookingMode(id);
              }}
              className={
                "press grid min-h-[60px] content-start gap-1 rounded-box border border-edge px-4 py-3 text-left " +
                (bookingMode === id ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
              }
            >
              <span className="font-display text-lg font-bold leading-tight">{label}</span>
              <span className="text-sm">{hint}</span>
            </button>
          ))}
        </div>

        {bookingMode === "blocks" && (
          <div className="grid gap-2 rounded-box border border-edge bg-surface p-4">
            <p className="font-display text-base font-bold">Duración de cada bloque</p>
            <div role="radiogroup" aria-label="Duración de cada bloque" className="grid grid-cols-2 gap-3">
              {BLOCK_SIZES.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  role="radio"
                  aria-checked={blockMinutes === mins}
                  onClick={() => {
                    setSaved(false);
                    setBlockMinutes(mins);
                  }}
                  className={
                    "press min-h-[48px] rounded-box border border-edge px-4 py-2 font-mono text-base font-bold " +
                    (blockMinutes === mins ? "bg-accent text-on-accent shadow-card" : "bg-paper text-text")
                  }
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="confirmacion" className="grid gap-3">
        <h2 id="confirmacion" className="font-display text-xl font-bold">
          ¿Cómo se confirman las reservas?
        </h2>
        <div role="radiogroup" aria-labelledby="confirmacion" className="grid gap-3">
          {MODES.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => {
                setSaved(false);
                setMode(id);
              }}
              className={
                "press grid min-h-[60px] gap-1 rounded-box border border-edge px-4 py-3 text-left " +
                (mode === id ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
              }
            >
              <span className="font-display text-lg font-bold leading-tight">{label}</span>
              <span className="text-sm">{hint}</span>
            </button>
          ))}
        </div>
      </section>

      {shown.map((rule) => {
        const echo = describeValue(rule, texts[rule.key] ?? "");
        return (
          <Field
            key={rule.key}
            label={rule.label}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={texts[rule.key] ?? ""}
            error={errors[rule.key]}
            hint={echo ? `${echo}. ${rule.hint}` : rule.hint}
            onChange={(event) => {
              setSaved(false);
              setTexts((current) => ({ ...current, [rule.key]: event.target.value }));
            }}
          />
        );
      })}

      {formError && (
        <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
          <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
          {formError}
        </p>
      )}
      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-box border border-edge bg-surface p-4 font-semibold">
          <Check aria-hidden="true" />
          Cambios guardados
        </p>
      )}

      <Button type="submit" disabled={update.isPending}>
        {update.isPending ? "Guardando" : "Guardar cambios"}
      </Button>
    </form>
  );
}

export function RulesSettingsPage() {
  const business = usePanelBusiness();

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link to="/panel/ajustes" className="inline-flex w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Ajustes
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Reglas de reserva</h1>
      <p className="max-w-[65ch] text-muted">Valen para todo tu negocio. Los cambios no afectan a las reservas que ya existen.</p>

      {business.isPending && (
        <div className="grid gap-4" aria-busy="true" aria-label="Cargando">
          <Skeleton className="h-[140px]" />
          <Skeleton className="h-[80px]" />
          <Skeleton className="h-[80px]" />
        </div>
      )}
      {business.isError && (
        <p role="alert" className="font-semibold text-danger">
          No pudimos cargar tu negocio. {business.error.message}
        </p>
      )}
      {business.isSuccess && <RulesForm business={business.data} />}
    </div>
  );
}
