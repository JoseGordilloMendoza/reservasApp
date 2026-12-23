import { ArrowLeft, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { CATEGORY_LOOK, categoryOf } from "../../lib/categories";
import { ApiError } from "../../lib/http";
import { emptyBranch, toNewBranch, validateBranch } from "../../lib/newBusiness";
import type { NewBranchErrors, NewBranchValues } from "../../lib/newBusiness";
import { useBusiness, useCreateBranch } from "../../lib/platformQueries";
import type { CreatedBusiness, PlatformBusiness } from "../../lib/platformTypes";
import { Done } from "./NewBusinessPage";

const FIELD: Record<string, keyof NewBranchValues> = {
  name: "name",
  slug: "slug",
  address: "address",
  "subscription.plan_name": "plan",
  "subscription.price": "price",
  "subscription.trial_days": "trialDays",
  "subscription.valid_until": "validUntil",
};

function Form({ origin }: { origin: PlatformBusiness }) {
  const create = useCreateBranch(origin.slug);
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<NewBranchValues>(() => emptyBranch(origin.subscription?.plan_name ?? "", origin.subscription?.price ?? ""));
  const [errors, setErrors] = useState<NewBranchErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedBusiness | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  useEffect(() => {
    if (focusTick === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [focusTick]);

  const set = (changes: Partial<NewBranchValues>) => setValues((current) => ({ ...current, ...changes }));

  if (created) {
    return (
      <Done
        business={created}
        delivery="credentials"
        ownerName=""
        title="Sede abierta"
        onAnother={() => {
          setCreated(null);
          setValues(emptyBranch(values.plan, values.price));
        }}
      />
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = validateBranch(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusTick((tick) => tick + 1);
      return;
    }
    create.mutate(toNewBranch(values), {
      onSuccess: setCreated,
      onError: (error) => {
        if (error instanceof ApiError && error.code === "invalid") {
          const fromServer: NewBranchErrors = {};
          for (const [field, message] of Object.entries(error.fields)) {
            const key = FIELD[field];
            if (key) fromServer[key] = message;
          }
          setErrors(fromServer);
          setFormError(Object.keys(fromServer).length ? null : (Object.values(error.fields)[0] ?? error.message));
          if (Object.keys(fromServer).length) setFocusTick((tick) => tick + 1);
        } else {
          setFormError(error.message);
        }
      },
    });
  }

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <Link to={`/plataforma/negocios/${origin.slug}`} className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        {origin.name}
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Nueva sede de {origin.name}</h1>

      <div className="grid gap-2 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
        <p className="font-display text-lg font-bold">Lo que se toma de {origin.name}</p>
        <ul className="grid list-disc gap-1 pl-5 text-sm">
          <li>
            <strong>El mismo dueño.</strong> Entra con su cuenta de siempre y elige la sede arriba en su panel. No se le envía nada.
          </li>
          <li>La categoría ({CATEGORY_LOOK[categoryOf(origin)].label}), las reglas de reserva, las formas de pago, el WhatsApp y qué tiene el lugar.</li>
          <li>Las fotos no: cada sede sube las suyas.</li>
        </ul>
      </div>

      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-8">
        <section aria-labelledby="sede" className="grid gap-4">
          <h2 id="sede" className="font-display text-2xl font-bold">
            La sede
          </h2>
          <Field label="Nombre de la sede" autoComplete="off" placeholder={`${origin.name} Miraflores`} value={values.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
          <Field
            label="Link (opcional)"
            autoComplete="off"
            placeholder={`${origin.slug}-miraflores`}
            hint="Déjalo vacío y se arma con el nombre."
            value={values.slug}
            error={errors.slug}
            onChange={(event) => set({ slug: event.target.value })}
          />
          <Field label="Dirección (opcional)" autoComplete="off" placeholder="Miraflores, Arequipa" value={values.address} error={errors.address} onChange={(event) => set({ address: event.target.value })} />
          <label className="flex min-h-[44px] items-start gap-3 rounded-box border border-edge bg-surface p-4">
            <input
              type="checkbox"
              checked={values.copyCatalog}
              onChange={(event) => set({ copyCatalog: event.target.checked })}
              className="mt-1 size-5 shrink-0 accent-[var(--accent)]"
            />
            <span>
              <span className="block font-semibold">Empezar con los mismos espacios, horarios y servicios</span>
              <span className="block text-sm text-muted">Después se cambian los precios o lo que sea distinto. Nunca se copian reservas ni clientes.</span>
            </span>
          </label>
        </section>

        <section aria-labelledby="suscripcionsede" className="grid gap-4">
          <h2 id="suscripcionsede" className="font-display text-2xl font-bold">
            La suscripción de esta sede
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Plan (opcional)" autoComplete="off" value={values.plan} error={errors.plan} onChange={(event) => set({ plan: event.target.value })} />
            <Field label="Precio al mes (S/)" inputMode="decimal" autoComplete="off" value={values.price} error={errors.price} onChange={(event) => set({ price: event.target.value })} />
          </div>
          <div role="radiogroup" aria-label="Vigencia" className="grid gap-3">
            {(
              [
                { id: "trial", label: "Prueba de unos días desde hoy" },
                { id: "date", label: "Hasta un día en concreto" },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={values.term === id}
                onClick={() => set({ term: id })}
                className={
                  "press min-h-[52px] rounded-box border border-edge px-4 py-3 text-left font-display text-lg font-bold " +
                  (values.term === id ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
                }
              >
                {label}
              </button>
            ))}
          </div>
          {values.term === "trial" ? (
            <Field label="Días de prueba" inputMode="numeric" autoComplete="off" value={values.trialDays} error={errors.trialDays} onChange={(event) => set({ trialDays: event.target.value })} />
          ) : (
            <Field label="Vale hasta el" type="date" value={values.validUntil} error={errors.validUntil} onChange={(event) => set({ validUntil: event.target.value })} />
          )}
        </section>

        {formError && (
          <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-4 font-semibold text-danger">
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {formError}
          </p>
        )}

        <Button type="submit" busy={create.isPending} busyLabel="Abriendo">
          Abrir sede
        </Button>
      </form>
    </div>
  );
}

/** Another branch of a business, opened from its page (D150). */
export function NewBranchForm({ origin }: { origin: string }) {
  const business = useBusiness(origin);
  if (business.isPending) return <Skeleton className="h-[420px] max-w-3xl" />;
  if (business.isError) {
    return (
      <p role="alert" className="font-semibold text-danger">
        No encontramos el negocio {origin}. {business.error.message}
      </p>
    );
  }
  return <Form origin={business.data} />;
}
