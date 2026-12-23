import { ArrowLeft, Check, Copy, EnvelopeSimple, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { Field } from "../../components/Field";
import { CredentialsCard } from "../../components/platform/CredentialsCard";
import { DeliveryChoice } from "../../components/platform/DeliveryChoice";
import { SelectField } from "../../components/SelectField";
import { formatDayKey } from "../../lib/dates";
import { CATEGORIES, CATEGORY_LOOK, categoryOf } from "../../lib/categories";
import type { Category } from "../../lib/categories";
import { ApiError } from "../../lib/http";
import { SERVER_FIELD, emptyBusiness, toNewBusiness, validateNewBusiness } from "../../lib/newBusiness";
import type { NewBusinessErrors, NewBusinessValues } from "../../lib/newBusiness";
import { useCreateBusiness, useOwnerBusinesses } from "../../lib/platformQueries";
import type { CreatedBusiness, Delivery } from "../../lib/platformTypes";
import { NewBranchForm } from "./NewBranchForm";

export function Done({
  business,
  delivery,
  ownerName,
  onAnother,
  title = "Negocio abierto",
}: {
  business: CreatedBusiness;
  delivery: Delivery;
  ownerName: string;
  onAnother: () => void;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/${business.slug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard access can be refused; the link stays visible to copy by hand.
    }
  }

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">{title}</h1>

      <div className="grid gap-2 rounded-box border border-edge bg-surface p-5 text-text shadow-card">
        <p className="font-display text-3xl font-bold leading-tight">{business.name}</p>
        <p className="text-muted">
          {CATEGORY_LOOK[categoryOf(business)].label}
          {business.standing.valid_until ? ` · vigente hasta el ${formatDayKey(business.standing.valid_until)}` : ""}
        </p>
      </div>

      <section aria-labelledby="dueno" className="grid gap-3">
        <h2 id="dueno" className="flex items-center gap-2 font-display text-xl font-bold">
          <EnvelopeSimple aria-hidden="true" />
          El dueño
        </h2>
        {business.owner.temporary_password ? (
          <p role="status">
            Abrimos la cuenta de <strong className="break-all">{business.owner.email}</strong> con una contraseña temporal. No enviamos ningún correo.
          </p>
        ) : (
          <p role="status">
            {business.owner.account_created ? (
              <>
                Le enviamos un correo a <strong className="break-all">{business.owner.email}</strong> para que elija su contraseña. El enlace
                vale una hora; si vence, puedes reenviarlo desde la ficha del negocio.
              </>
            ) : delivery === "credentials" ? (
              <>
                <strong className="break-all">{business.owner.email}</strong> ya tenía cuenta: entra con su contraseña de siempre. No
                enviamos ningún correo.
              </>
            ) : (
              <>
                <strong className="break-all">{business.owner.email}</strong> ya tenía cuenta: la conserva tal como estaba, y le avisamos
                por correo que ahora también administra este negocio.
              </>
            )}
          </p>
        )}
      </section>

      {business.owner.temporary_password && (
        <CredentialsCard email={business.owner.email} password={business.owner.temporary_password} name={ownerName} />
      )}

      <section aria-labelledby="enlace" className="grid gap-3">
        <h2 id="enlace" className="font-display text-xl font-bold">
          Su enlace para reservar
        </h2>
        <textarea
          readOnly
          rows={2}
          value={link}
          aria-label="Enlace del negocio"
          onFocus={(event) => event.currentTarget.select()}
          className="w-full resize-none break-all rounded-box border border-edge bg-paper px-4 py-3 font-mono text-sm text-text"
        />
        <Button variant="plain" onClick={() => void copy()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? "Copiado" : "Copiar enlace"}
        </Button>
      </section>

      <div className="grid gap-3">
        <Link to={`/plataforma/negocios/${business.slug}`} className={buttonClass("ink")}>
          Ver el negocio
        </Link>
        <Button variant="plain" onClick={onAnother}>
          Abrir otro
        </Button>
      </div>
    </div>
  );
}

/** A new business, or, from a business's page, another branch of it (D150). */
export function NewBusinessPage() {
  const [params] = useSearchParams();
  const origin = params.get("sede");
  return origin ? <NewBranchForm origin={origin} /> : <NewBusinessForm />;
}

/** Says, while the email is typed, that this owner already has businesses: the new one joins their account (D150). */
function OwnerAlready({ email }: { email: string }) {
  const owned = useOwnerBusinesses(email);
  const businesses = owned.data?.businesses ?? [];
  if (businesses.length === 0) return null;
  const first = businesses[0]!;
  return (
    <div role="status" className="grid gap-1 rounded-box border border-dashed border-edge-strong p-4 text-sm">
      <p className="font-semibold">
        Este correo ya administra {businesses.map((business) => business.name).join(", ")}. El negocio nuevo se sumará a su cuenta: entra con la
        misma contraseña y elige el negocio arriba en su panel.
      </p>
      <p className="text-muted">
        ¿Es otra sede?{" "}
        <Link to={`/plataforma/negocios/nuevo?sede=${encodeURIComponent(first.slug)}`} className="font-semibold text-text underline underline-offset-4">
          Ábrela desde {first.name}
        </Link>{" "}
        y empieza con sus reglas, canchas y servicios.
      </p>
    </div>
  );
}

function NewBusinessForm() {
  const create = useCreateBusiness();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<NewBusinessValues>(emptyBusiness);
  const [errors, setErrors] = useState<NewBusinessErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedBusiness | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  // Runs after the errors are painted, when the invalid fields can be found.
  useEffect(() => {
    if (focusTick === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [focusTick]);

  const set = (changes: Partial<NewBusinessValues>) => setValues((current) => ({ ...current, ...changes }));

  if (created) {
    return (
      <Done
        business={created}
        delivery={values.delivery}
        ownerName={values.ownerFirstName.trim()}
        onAnother={() => {
          setCreated(null);
          setValues(emptyBusiness());
          setErrors({});
        }}
      />
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const found = validateNewBusiness(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // Take the person to the first thing to fix: on a phone it may be off screen.
      setFocusTick((tick) => tick + 1);
      return;
    }

    create.mutate(toNewBusiness(values), {
      onSuccess: setCreated,
      onError: (error) => {
        if (error instanceof ApiError && error.code === "invalid") {
          const fromServer: NewBusinessErrors = {};
          for (const [field, message] of Object.entries(error.fields)) {
            const key = SERVER_FIELD[field];
            if (key) fromServer[key] = message;
          }
          setErrors(fromServer);
          // A complaint about a field that is not on screen (the other way of giving the term)
          // would go unseen, so it is also said in general.
          const hidden = values.term === "trial" ? "validUntil" : "trialDays";
          const unseen = fromServer[hidden];
          setFormError(unseen ?? (Object.keys(fromServer).length ? null : (Object.values(error.fields)[0] ?? error.message)));
          if (Object.keys(fromServer).length) setFocusTick((tick) => tick + 1);
        } else {
          setFormError(error.message);
        }
      },
    });
  }

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <Link to="/plataforma/negocios" className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Negocios
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Nuevo negocio</h1>
      <p className="text-muted">Crea el negocio, a su dueño y su suscripción de una vez. Tú decides cómo recibe su acceso el dueño: por correo o con una contraseña temporal que le envías tú.</p>

      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-8">
        <section aria-labelledby="negocio" className="grid gap-4">
          <h2 id="negocio" className="font-display text-2xl font-bold">
            El negocio
          </h2>
          <Field label="Nombre del negocio" autoComplete="off" value={values.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
          <SelectField
            label="Categoría"
            hint="Así lo encuentran los clientes. También pone las reglas con las que empieza; el dueño puede cambiarlas."
            value={values.category}
            error={errors.category}
            onChange={(event) => set({ category: event.target.value as Category | "" })}
          >
            <option value="">Elige una categoría</option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LOOK[category].label}
              </option>
            ))}
          </SelectField>
          <Field
            label="Link (opcional)"
            autoComplete="off"
            placeholder="mi-negocio"
            hint="Déjalo vacío y se arma con el nombre. Después no se cambia desde aquí."
            value={values.slug}
            error={errors.slug}
            onChange={(event) => set({ slug: event.target.value })}
          />
        </section>

        <section aria-labelledby="duenoform" className="grid gap-4">
          <h2 id="duenoform" className="font-display text-2xl font-bold">
            El dueño
          </h2>
          <Field
            label="Correo del dueño"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={values.ownerEmail}
            error={errors.ownerEmail}
            onChange={(event) => set({ ownerEmail: event.target.value })}
          />
          <OwnerAlready email={values.ownerEmail} />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Nombre del dueño" autoComplete="off" value={values.ownerFirstName} error={errors.ownerFirstName} onChange={(event) => set({ ownerFirstName: event.target.value })} />
            <Field label="Apellido del dueño" autoComplete="off" value={values.ownerLastName} error={errors.ownerLastName} onChange={(event) => set({ ownerLastName: event.target.value })} />
          </div>
          <DeliveryChoice value={values.delivery} onChange={(delivery) => set({ delivery })} />
        </section>

        <section aria-labelledby="suscripcion" className="grid gap-4">
          <h2 id="suscripcion" className="font-display text-2xl font-bold">
            La suscripción
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Plan (opcional)" autoComplete="off" placeholder="Mensual" value={values.plan} error={errors.plan} onChange={(event) => set({ plan: event.target.value })} />
            <Field
              label="Precio al mes (S/)"
              inputMode="decimal"
              autoComplete="off"
              value={values.price}
              error={errors.price}
              onChange={(event) => set({ price: event.target.value })}
            />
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
            <Field
              label="Días de prueba"
              inputMode="numeric"
              autoComplete="off"
              value={values.trialDays}
              error={errors.trialDays}
              hint="Cuando se acaben, el negocio tiene 5 días de gracia antes de dejar de recibir reservas."
              onChange={(event) => set({ trialDays: event.target.value })}
            />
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

        <Button type="submit" busy={create.isPending}>
          {create.isPending ? "Abriendo" : "Abrir negocio"}
        </Button>
      </form>
    </div>
  );
}
