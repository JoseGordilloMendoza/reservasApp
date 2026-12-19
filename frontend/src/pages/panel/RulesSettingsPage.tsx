import { ArrowLeft, CalendarX, CaretDown, Check, Clock, ShieldCheck, ThumbsUp, WarningCircle } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { CheckField, Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { ApiError } from "../../lib/http";
import type { PanelBusiness } from "../../lib/panelTypes";
import { usePanelBusiness, useServices, useUpdateBusiness } from "../../lib/panelQueries";
import { isRental } from "../../lib/rental";
import { RULES, RULE_GROUPS, describeValue, groupSummary, optionText, ruleError } from "../../lib/rules";
import type { Rule, RuleGroupId } from "../../lib/rules";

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

const GROUP_ICON: Record<RuleGroupId, Icon> = { confirm: ThumbsUp, times: Clock, cancel: CalendarX, limits: ShieldCheck };

/** One subject of the rules: what it says now, and its options when it is opened. */
function Group({ id, title, summary, open, onToggle, children }: {
  id: RuleGroupId;
  title: string;
  summary: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
}) {
  const Glyph = GROUP_ICON[id];
  return (
    <details
      open={open}
      onToggle={(event) => onToggle(event.currentTarget.open)}
      className="group rounded-box border border-edge bg-surface text-text shadow-card-sm"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3.5 rounded-box p-4 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
          <Glyph size={22} weight="bold" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-tight">{title}</span>
          <span className="mt-0.5 block text-sm text-muted">{summary}.</span>
        </span>
        <CaretDown aria-hidden="true" className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
      </summary>
      <div className="grid gap-6 border-t border-edge p-4">{children}</div>
    </details>
  );
}

/** A number with its usual values at hand. Typing another is still possible: every business is different. */
function RuleField({ rule, text, error, onChange }: { rule: Rule; text: string; error?: string; onChange: (text: string) => void }) {
  const echo = describeValue(rule, text);
  return (
    <div className="grid gap-2.5">
      <Field
        label={rule.label}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        error={error}
        hint={echo ? `${echo}. ${rule.hint}` : rule.hint}
        onChange={(event) => onChange(event.target.value)}
      />
      <div role="group" aria-label={`Valores usuales de ${rule.label.toLowerCase()}`} className="flex flex-wrap gap-2">
        {rule.options.map((value) => {
          const on = text.trim() === String(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(String(value))}
              className={
                "press min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold " +
                (on ? "border-accent bg-accent text-on-accent" : "border-edge-strong bg-paper text-text")
              }
            >
              {optionText(rule, value)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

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
  const [open, setOpen] = useState<Partial<Record<RuleGroupId, boolean>>>({});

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
    if (Object.keys(found).length > 0) {
      // What is wrong must be in sight, even inside a closed group.
      const wrong = RULE_GROUPS.filter((group) => group.keys.some((key) => found[key]));
      setOpen((current) => ({ ...current, ...Object.fromEntries(wrong.map((group) => [group.id, true])) }));
      return;
    }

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
    <form onSubmit={submit} noValidate className="grid gap-4">
      {RULE_GROUPS.map((group) => (
        <Group
          key={group.id}
          id={group.id}
          title={group.title}
          summary={groupSummary(group.id, texts, mode)}
          open={open[group.id] ?? false}
          onToggle={(next) => setOpen((current) => ({ ...current, [group.id]: next }))}
        >
          {group.id === "confirm" && (
            <div role="radiogroup" aria-label="¿Cómo se confirman las reservas?" className="grid gap-3">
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
                    (mode === id ? "bg-accent text-on-accent shadow-card" : "bg-paper text-text")
                  }
                >
                  <span className="font-display text-lg font-bold leading-tight">{label}</span>
                  <span className="text-sm">{hint}</span>
                </button>
              ))}
            </div>
          )}

          {shown
            .filter((rule) => group.keys.includes(rule.key))
            .map((rule) => (
              <RuleField
                key={rule.key}
                rule={rule}
                text={texts[rule.key] ?? ""}
                error={errors[rule.key]}
                onChange={(text) => {
                  setSaved(false);
                  setTexts((current) => ({ ...current, [rule.key]: text }));
                }}
              />
            ))}

          {group.id === "times" && byTime && (
            <div className="grid gap-2">
              <CheckField
                label="En lo que se alquila por tiempo, no dejar huecos que nadie pueda reservar"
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
            </div>
          )}
        </Group>
      ))}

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
      <p className="max-w-[65ch] text-muted">Así funciona tu negocio ahora. Toca un tema para cambiarlo. Los cambios no afectan a las reservas que ya existen.</p>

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
