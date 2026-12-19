import { ArrowLeft, Check, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { CheckField, Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { ApiError } from "../../lib/http";
import type { PanelBusiness } from "../../lib/panelTypes";
import { usePanelBusiness, useServices, useUpdateBusiness } from "../../lib/panelQueries";
import { isRental } from "../../lib/rental";
import { RULES, describeValue, ruleError } from "../../lib/rules";

type Mode = "manual" | "automatic" | "trusted";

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
  // The gap rule (RN-108) is only about what is booked by time, so it is asked only where there is some.
  const services = useServices();
  const byTime = (services.data?.results ?? []).some(isRental);
  const [avoidGaps, setAvoidGaps] = useState(business.settings.rental_gaps !== "allow");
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
    if (mode !== business.settings.confirmation_mode) changes.confirmation_mode = mode;
    const gaps = avoidGaps ? "avoid" : "allow";
    if (byTime && gaps !== (business.settings.rental_gaps ?? "avoid")) changes.rental_gaps = gaps;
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

      {byTime && (
        <section aria-labelledby="huecos" className="grid gap-3 rounded-box border border-edge bg-surface p-4 text-text">
          <h2 id="huecos" className="font-display text-xl font-bold">
            Servicios por tiempo
          </h2>
          <CheckField
            label="No dejar huecos que nadie pueda reservar"
            checked={avoidGaps}
            onChange={(event) => {
              setSaved(false);
              setAvoidGaps(event.target.checked);
            }}
          />
          <p className="text-sm text-muted">
            Si tu mínimo es 1 hora, nadie podrá reservar dejando media hora suelta antes o después. Tú siempre puedes
            anotar cualquier horario.
          </p>
        </section>
      )}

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
      <Link to="/panel/ajustes" className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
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
