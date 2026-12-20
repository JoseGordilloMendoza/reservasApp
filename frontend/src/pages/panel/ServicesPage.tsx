import { ArrowLeft, Check, Copy, ImageSquare, PencilSimple, Plus, SquaresFour, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { ConfirmAction } from "../../components/ConfirmAction";
import { CheckField, Field } from "../../components/Field";
import { Picture } from "../../components/Picture";
import { RentalPrices } from "../../components/RentalPrices";
import { SelectField } from "../../components/SelectField";
import { Skeleton } from "../../components/Skeleton";
import { TextAreaField } from "../../components/TextAreaField";
import { RestAdvice } from "../../components/panel/RestAdvice";
import { RateEditor } from "../../components/panel/RateEditor";
import { SetupGuide } from "../../components/panel/SetupGuide";
import { formatDuration, formatPrice } from "../../lib/format";
import { ApiError } from "../../lib/http";
import type { PanelResource, PanelService } from "../../lib/panelTypes";
import {
  useCreateService,
  useDeleteService,
  usePanelBusiness,
  useRemoveServiceImage,
  useResources,
  useServices,
  useUpdateService,
  useUploadServiceImage,
} from "../../lib/panelQueries";
import { isRental } from "../../lib/rental";
import type { ServiceKind } from "../../lib/types";
import {
  MAX_INCLUDES,
  fitToBlocks,
  includesOf,
  lengthsFor,
  priceText,
  rateValues,
  serviceInput,
  soundsLikeRental,
  validateService,
} from "../../lib/services";
import type { ServiceErrors, ServiceValues } from "../../lib/services";
import { examplesFor } from "../../lib/setupGuide";
import type { KindExamples } from "../../lib/setupGuide";

const FIELD_OF_SERVER: Record<string, keyof ServiceValues> = {
  name: "name",
  duration_minutes: "duration",
  max_duration_minutes: "longest",
  reference_price: "price",
  resource_id: "resource",
  description: "description",
  includes: "includes",
};

function Problem({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-3 font-semibold text-danger">
      <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

/** What the customer will see, as the owner types: the same order and words as the booking page. */
function Preview({ values, space }: { values: ServiceValues; space: string }) {
  const byTime = values.kind === "rental";
  const price = formatPrice(values.price.trim() ? Number(values.price.replace(",", ".")).toFixed(2) : null);
  const minutes = Number(values.duration);
  const items = includesOf(values.includes);
  return (
    <div aria-hidden="true" className="grid gap-2 rounded-box border border-dashed border-edge-strong bg-paper p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">Así lo verá tu cliente</p>
      <div className="flex items-start justify-between gap-3">
        <span className="grid">
          <span className="font-display text-lg font-bold leading-tight">
            {(byTime && space) || values.name.trim() || "Nombre del servicio"}
          </span>
          <span className="text-sm text-muted">
            {byTime
              ? `De ${formatDuration(minutes)} a ${formatDuration(Number(values.longest))}, lo que tu cliente elija`
              : Number.isFinite(minutes) && minutes > 0
                ? formatDuration(minutes)
                : "Duración"}
          </span>
        </span>
        {price && (
          <span className="shrink-0 font-mono font-bold">
            {price}
            {byTime && <span className="font-sans text-sm font-semibold"> la hora</span>}
          </span>
        )}
      </div>
      {values.description.trim() && <p className="text-sm">{values.description.trim()}</p>}
      {items.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {items.map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <Check weight="bold" className="shrink-0" />
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ACCEPT_IMAGE = "image/jpeg,image/png,image/webp";

function serviceImageProblem(file: File): string | null {
  if (!ACCEPT_IMAGE.split(",").includes(file.type)) return "Usa una imagen JPG, PNG o WebP.";
  if (file.size > MAX_IMAGE_BYTES) return "La imagen pesa más de 8 MB. Prueba con una más liviana.";
  return null;
}

function ServiceImageControl({ service }: { service: PanelService }) {
  const upload = useUploadServiceImage();
  const remove = useRemoveServiceImage();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const busy = upload.isPending || remove.isPending;

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = serviceImageProblem(file);
    if (problem) {
      setMessage({ tone: "error", text: problem });
      return;
    }
    setMessage(null);
    upload.mutate(
      { id: service.id, file },
      {
        onSuccess: () => setMessage({ tone: "ok", text: "Imagen guardada" }),
        onError: (err) => setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "No pudimos guardar la imagen." }),
      },
    );
  }

  function discard() {
    setMessage(null);
    remove.mutate(service.id, {
      onSuccess: () => setMessage({ tone: "ok", text: "Imagen quitada" }),
      onError: (err) => setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "No pudimos quitar la imagen." }),
    });
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-edge-strong bg-paper">
          <Picture
            src={service.image_url}
            alt={service.image_url ? `Foto de ${service.name}` : ""}
            className="size-full object-cover"
            fallback={<ImageSquare aria-hidden="true" size={24} className="text-muted" />}
          />
        </div>
        <input
          ref={input}
          type="file"
          accept={ACCEPT_IMAGE}
          hidden
          aria-label={`Imagen de ${service.name}`}
          onChange={choose}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="plain" busy={upload.isPending} disabled={busy} onClick={() => input.current?.click()}>
            {upload.isPending ? "Subiendo" : service.image_url ? "Cambiar foto" : "Subir foto"}
          </Button>
          {service.image_url && (
            <Button variant="plain" busy={remove.isPending} disabled={busy} onClick={discard}>
              {remove.isPending ? "Quitando" : "Quitar foto"}
            </Button>
          )}
        </div>
      </div>
      {message?.tone === "ok" && <p className="text-sm font-semibold">{message.text}</p>}
      {message?.tone === "error" && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {message.text}
        </p>
      )}
    </div>
  );
}

const KINDS: { id: ServiceKind; label: string; hint: string }[] = [
  { id: "fixed", label: "Por cita", hint: "Duración y precio fijos, como una consulta o una clase." },
  { id: "rental", label: "Por tiempo", hint: "El cliente elige cuánto tiempo, como al alquilar un espacio." },
];

/** The form's values for a saved service. */
const valuesOf = (service: PanelService): ServiceValues => ({
  resource: String(service.resource.id),
  alsoIn: [],
  name: service.name,
  kind: service.kind ?? "fixed",
  duration: String(service.duration_minutes),
  longest: String(service.max_duration_minutes ?? ""),
  block: service.block_minutes === 60 ? "60" : "30",
  rates: rateValues(service.rates),
  price: priceText(service.reference_price),
  description: service.description ?? "",
  includes: service.includes ?? "",
});

interface FormProps {
  /** What the category usually does: with "rental", a name like "Alquiler 1 hora" gets a hint. */
  usualKind: ServiceKind;
  initial: ServiceValues;
  /** Present when editing: the space is shown but cannot be changed. */
  space?: string;
  examples: KindExamples;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  /** Called with values that passed the checks; reports the server's complaint through `fail`. */
  onSubmit: (values: ServiceValues, fail: (error: Error) => void) => void;
  onCancel: () => void;
}

function ServiceForm({ usualKind, initial, space, examples, submitLabel, busyLabel, busy, onSubmit, onCancel }: FormProps) {
  const resources = useResources();
  const services = useServices();
  const kindId = useId();
  const creating = space === undefined;
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ServiceErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (changes: Partial<ServiceValues>) => setValues((current) => ({ ...current, ...changes }));
  const active = (resources.data?.results ?? []).filter((resource) => resource.is_active);
  // With a single space there is nothing to choose, however late the spaces arrive.
  const resource = values.resource || (creating && active.length === 1 ? String(active[0]!.id) : "");
  const byTime = values.kind === "rental";
  const others = creating ? active.filter((each) => String(each.id) !== resource) : [];
  // Said, not forbidden: the same name may be there on purpose.
  const alreadyIn = (id: number) =>
    (services.data?.results ?? []).some(
      (each) => each.resource.id === id && each.is_active && each.name.trim().toLowerCase() === values.name.trim().toLowerCase(),
    );
  const suggestsTime = usualKind === "rental" && !byTime && soundsLikeRental(values.name);
  const spaceName = space ?? active.find((each) => String(each.id) === resource)?.name ?? "";
  const block = Number(values.block);
  const example = examples.services.find((each) => each.includes) ?? examples.services[0]!;

  function chooseKind(kind: ServiceKind) {
    if (kind === values.kind) return;
    setErrors({});
    setValues((current) => {
      // "S/ 90 for an hour and a half" is not "S/ 90 an hour": a saved price is asked again when its meaning changes.
      const price = creating ? current.price : kind === initial.kind ? initial.price : "";
      const next = { ...current, kind, price };
      return kind === "rental" ? fitToBlocks(next) : next;
    });
  }

  function fail(error: Error) {
    if (error instanceof ApiError && error.code === "invalid") {
      const fromServer: ServiceErrors = {};
      for (const [field, message] of Object.entries(error.fields)) {
        const key = field.startsWith("rates") ? "rates" : FIELD_OF_SERVER[field];
        if (key) fromServer[key] = message;
      }
      setErrors(fromServer);
      setFormError(Object.keys(fromServer).length ? null : error.message);
    } else {
      setFormError(error.message);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const complete = { ...values, resource };
    const found = validateService(complete, { creating });
    setErrors(found);
    if (Object.keys(found).length === 0) onSubmit(complete, fail);
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {creating ? (
        <SelectField
          label="Espacio"
          value={resource}
          error={errors.resource}
          hint="Dónde se atiende. Sus horas libres son las que verá tu cliente."
          onChange={(event) => set({ resource: event.target.value })}
        >
          <option value="">Elige un espacio</option>
          {active.map((resource) => (
            <option key={resource.id} value={resource.id}>
              {resource.name}
            </option>
          ))}
        </SelectField>
      ) : (
        <p className="text-muted">
          Espacio: <span className="font-semibold text-text">{space}</span>
        </p>
      )}
      <div className="grid gap-2">
        <p id={kindId} className="font-display text-base font-bold">
          ¿Cómo se reserva?
        </p>
        <div role="radiogroup" aria-labelledby={kindId} className="grid gap-3 sm:grid-cols-2">
          {KINDS.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={values.kind === id}
              onClick={() => chooseKind(id)}
              className={
                "press grid content-start gap-1 rounded-box border border-edge px-4 py-3 text-left " +
                (values.kind === id ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
              }
            >
              <span className="font-display text-lg font-bold leading-tight">{label}</span>
              <span className="text-sm">{hint}</span>
            </button>
          ))}
        </div>
        {!creating && values.kind !== initial.kind && (
          <p role="status" className="text-sm font-semibold">
            {byTime ? "Ahora el precio es por hora: escríbelo otra vez." : "Ahora el precio es por la cita completa: escríbelo otra vez."}
          </p>
        )}
      </div>
      <Field
        label="Nombre"
        autoComplete="off"
        placeholder={(examples.services.find((each) => Boolean(each.byTime) === byTime) ?? examples.services[0]!).name}
        hint={byTime ? "Tu cliente verá sobre todo el nombre del espacio." : "Como lo diría tu cliente."}
        value={values.name}
        error={errors.name}
        onChange={(event) => set({ name: event.target.value })}
      />
      {suggestsTime && (
        <div role="status" className="grid gap-2 rounded-box border border-edge bg-tint p-3 text-sm">
          <p>
            <span className="font-bold">¿Lo alquilas por horas?</span> Con “Por tiempo” basta un servicio: tu cliente elige si
            quiere 1 hora, 2 o la que necesite, y el total se calcula solo.
          </p>
          <button
            type="button"
            onClick={() => chooseKind("rental")}
            className="min-h-[44px] w-fit font-semibold underline underline-offset-4"
          >
            Cambiar a Por tiempo
          </button>
        </div>
      )}
      {byTime ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField
              label="Bloques de"
              value={values.block}
              hint="Cómo se divide el día."
              onChange={(event) =>
                setValues((current) => fitToBlocks({ ...current, block: event.target.value === "60" ? "60" : "30" }))
              }
            >
              <option value="30">30 min</option>
              <option value="60">60 min</option>
            </SelectField>
            <SelectField
              label="Mínimo"
              value={values.duration}
              error={errors.duration}
              hint="Lo más corto que aceptas."
              onChange={(event) => setValues((current) => fitToBlocks({ ...current, duration: event.target.value }))}
            >
              {lengthsFor(block, 240, values.duration).map((minutes) => (
                <option key={minutes} value={minutes}>
                  {formatDuration(minutes)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Máximo"
              value={values.longest}
              error={errors.longest}
              hint="Lo más largo en una reserva."
              onChange={(event) => set({ longest: event.target.value })}
            >
              {lengthsFor(block, 720, values.longest)
                .filter((minutes) => minutes >= Number(values.duration))
                .map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {formatDuration(minutes)}
                  </option>
                ))}
            </SelectField>
          </div>
          <Field
            label="Precio por hora (S/)"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Opcional"
            hint="El total se calcula solo, según el tiempo. El pago lo acuerdas tú."
            value={values.price}
            error={errors.price}
            onChange={(event) => set({ price: event.target.value })}
          />
          <RateEditor rates={values.rates} error={errors.rates} onChange={(rates) => set({ rates })} />
        </>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Duración (minutos)"
            inputMode="numeric"
            autoComplete="off"
            hint="El tiempo que ocupa el espacio."
            value={values.duration}
            error={errors.duration}
            onChange={(event) => set({ duration: event.target.value })}
          />
          <Field
            label="Precio (S/)"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Opcional"
            hint="Tus clientes lo ven. El pago lo acuerdas tú."
            value={values.price}
            error={errors.price}
            onChange={(event) => set({ price: event.target.value })}
          />
        </div>
      )}
      <TextAreaField
        label="Descripción (opcional)"
        rows={2}
        maxLength={300}
        placeholder={example.description ?? "En pocas palabras, qué es."}
        hint="Una o dos frases para que tu cliente sepa qué elige."
        value={values.description}
        error={errors.description}
        onChange={(event) => set({ description: event.target.value })}
      />
      <TextAreaField
        label="Qué incluye (opcional)"
        rows={3}
        placeholder={(example.includes ?? ["Lo primero", "Lo segundo"]).join("\n")}
        hint={`Una cosa por línea, hasta ${MAX_INCLUDES}.`}
        value={values.includes}
        error={errors.includes}
        onChange={(event) => set({ includes: event.target.value })}
      />
      {others.length > 0 && resource && (
        <div role="group" aria-labelledby={`${kindId}-mas`} className="grid gap-3 rounded-box border border-edge bg-paper p-3">
          <div>
            <p id={`${kindId}-mas`} className="font-display text-base font-bold">
              Crear también en
            </p>
            <p className="text-sm text-muted">Queda igual en cada uno. Después puedes cambiar el precio de cualquiera por separado.</p>
          </div>
          {others.map((each) => (
            <CheckField
              key={each.id}
              label={alreadyIn(each.id) ? `${each.name} (ya tiene “${values.name.trim()}”)` : each.name}
              checked={values.alsoIn.includes(each.id)}
              onChange={(event) =>
                set({ alsoIn: event.target.checked ? [...values.alsoIn, each.id] : values.alsoIn.filter((id) => id !== each.id) })
              }
            />
          ))}
        </div>
      )}
      <Preview values={values} space={spaceName} />
      {formError && <Problem message={formError} />}
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" busy={busy}>
          {busy ? busyLabel : submitLabel}
        </Button>
        <Button variant="plain" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

interface RowProps {
  service: PanelService;
  examples: KindExamples;
  usualKind: ServiceKind;
  /** Opens the form with this service's data for other spaces; missing when there is no other. */
  onCopy?: (service: PanelService) => void;
}

function ServiceRow({ service, examples, usualKind, onCopy }: RowProps) {
  const update = useUpdateService();
  const remove = useDeleteService();
  const [editing, setEditing] = useState(false);
  const price = formatPrice(service.reference_price);
  const byTime = isRental(service);
  const items = includesOf(service.includes ?? "");

  return (
    <li className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-display text-2xl font-bold leading-tight">{service.name}</p>
          <p className="mt-1 text-sm text-muted">
            {service.resource.name}
            {byTime
              ? ` · Por tiempo, de ${formatDuration(service.duration_minutes)} a ${formatDuration(service.max_duration_minutes ?? service.duration_minutes)}`
              : ` · ${formatDuration(service.duration_minutes)}${price ? ` · ${price}` : ""}`}
          </p>
          {byTime && <RentalPrices service={service} className="mt-1" />}
          {service.description && <p className="mt-2 text-sm">{service.description}</p>}
          {items.length > 0 && <p className="mt-1 text-sm text-muted">Incluye: {items.join(", ")}.</p>}
        </div>
        {!service.is_active && (
          <span className="shrink-0 whitespace-nowrap rounded-xl border border-dashed border-current px-2 py-1 font-display text-sm font-bold leading-none tracking-wide text-muted">
            Inactivo
          </span>
        )}
      </div>

      <ServiceImageControl service={service} />

      {editing ? (
        <div className="rounded-box border border-edge p-3">
          <ServiceForm
            usualKind={usualKind}
            initial={valuesOf(service)}
            space={service.resource.name}
            examples={examples}
            submitLabel="Guardar"
            busyLabel="Guardando"
            busy={update.isPending}
            onCancel={() => setEditing(false)}
            onSubmit={(values, fail) =>
              update.mutate(
                { id: service.id, ...serviceInput(values, { creating: false }) },
                { onSuccess: () => setEditing(false), onError: fail },
              )
            }
          />
        </div>
      ) : (
        <Button variant="plain" onClick={() => setEditing(true)}>
          <PencilSimple aria-hidden="true" />
          Editar
        </Button>
      )}
      {!editing && onCopy && (
        <Button variant="plain" onClick={() => onCopy(service)}>
          <Copy aria-hidden="true" />
          Copiar a otro espacio
        </Button>
      )}

      {service.is_active ? (
        <ConfirmAction
          label="Desactivar"
          question="¿Desactivar este servicio? Tus clientes dejan de verlo, pero conservas su historial."
          confirmLabel="Sí, desactivar"
          busy={update.isPending} busyLabel="Desactivando"
          onConfirm={() => update.mutate({ id: service.id, is_active: false })}
        />
      ) : (
        <Button variant="plain" busy={update.isPending} onClick={() => update.mutate({ id: service.id, is_active: true })}>
          Activar
        </Button>
      )}
      {!editing && update.error && <Problem message={update.error.message} />}

      <ConfirmAction
        label="Eliminar"
        question="¿Eliminar este servicio para siempre?"
        confirmLabel="Sí, eliminar"
        busy={remove.isPending} busyLabel="Eliminando"
        onConfirm={() => remove.mutate(service.id)}
      />
      {remove.error && (
        <Problem
          message={
            remove.error instanceof ApiError && remove.error.status === 409
              ? "Este servicio tiene reservas, así que no se puede eliminar. Desactívalo para que deje de aparecer."
              : remove.error.message
          }
        />
      )}
    </li>
  );
}

function NewService({
  suggestedDuration,
  suggestedKind,
  examples,
  space,
  copied,
  onClose,
}: {
  suggestedDuration: number | undefined;
  suggestedKind: ServiceKind;
  examples: KindExamples;
  /** The space it was asked for from the spaces page, already chosen. */
  space: string;
  /** The service whose data it starts with, to have it in another space (D143). */
  copied: PanelService | null;
  onClose: () => void;
}) {
  const create = useCreateService();
  const [open, setOpen] = useState(Boolean(space) || copied !== null);
  const ref = useRef<HTMLElement>(null);

  // Arriving from "Agregar un servicio en ..." the form is open: bring it into view.
  useEffect(() => {
    if (space || copied) ref.current?.scrollIntoView?.({ block: "start" });
  }, [space, copied]);

  const close = () => {
    setOpen(false);
    onClose();
  };

  if (!open) {
    return (
      <Button className="sm:justify-self-start sm:px-8" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Nuevo servicio
      </Button>
    );
  }

  return (
    <section ref={ref} aria-labelledby="nuevo" className="grid scroll-mt-4 gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card">
      <h2 id="nuevo" className="font-display text-2xl font-bold">
        {copied ? `Copiar “${copied.name}” de ${copied.resource.name}` : "Nuevo servicio"}
      </h2>
      {copied && <p className="text-sm text-muted">Elige el espacio y cambia lo que sea distinto, como el precio. La foto se sube aparte.</p>}
      <ServiceForm
        usualKind={suggestedKind}
        initial={copied ? { ...valuesOf(copied), resource: "" } : {
          resource: space,
          alsoIn: [],
          name: "",
          kind: suggestedKind,
          duration: String(suggestedDuration ?? 60),
          longest: "180",
          block: "30",
          rates: [],
          price: "",
          description: "",
          includes: "",
        }}
        examples={examples}
        submitLabel="Agregar"
        busyLabel="Agregando"
        busy={create.isPending}
        onCancel={close}
        onSubmit={(values, fail) => create.mutate(serviceInput(values, { creating: true }), { onSuccess: close, onError: fail })}
      />
    </section>
  );
}

/** The services of one space, under its name, so where each one is offered is plain to see. */
function SpaceGroup({
  space,
  services,
  examples,
  usualKind,
  onCopy,
}: {
  space: PanelResource | null;
  services: PanelService[];
} & Omit<RowProps, "service">) {
  const name = space?.name ?? services[0]?.resource.name ?? "";
  return (
    <section aria-label={`Servicios en ${name}`} className="grid gap-3">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold">
        <SquaresFour aria-hidden="true" />
        En {name}
        {space && !space.is_active && <span className="text-sm font-semibold text-muted">(espacio inactivo)</span>}
      </h2>
      <ul className="grid items-start gap-4 xl:grid-cols-2">
        {services.map((service) => (
          <ServiceRow key={service.id} service={service} examples={examples} usualKind={usualKind} onCopy={onCopy} />
        ))}
      </ul>
    </section>
  );
}

export function ServicesPage() {
  const business = usePanelBusiness();
  const services = useServices();
  const resources = useResources();
  const [params, setParams] = useSearchParams();
  const [copied, setCopied] = useState<PanelService | null>(null);
  const usualKind = business.data?.suggested_service_kind ?? "fixed";
  const examples = examplesFor(business.data);
  const spaces = resources.data?.results ?? [];
  const noSpaces = resources.isSuccess && spaces.filter((space) => space.is_active).length === 0;

  // Services grouped by the space they are offered in, in the order of the spaces.
  const all = services.data?.results ?? [];
  const spaceIds = [...new Set(all.map((service) => service.resource.id))].sort((a, b) => {
    const order = (id: number) => {
      const index = spaces.findIndex((space) => space.id === id);
      return index === -1 ? Number.MAX_SAFE_INTEGER : index;
    };
    return order(a) - order(b);
  });

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link to="/panel/ajustes" className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Ajustes
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Servicios</h1>
      <p className="max-w-[65ch] text-muted">
        Un servicio es lo que tu cliente reserva: cómo se llama, cuánto dura y cuánto cuesta. Cada uno se atiende en un
        espacio; si lo ofreces en dos espacios, agrégalo en cada uno.
      </p>

      <SetupGuide current="services" />

      {noSpaces ? (
        <div className="grid gap-3 rounded-box border border-dashed border-edge p-5">
          <p className="font-display text-xl font-bold leading-tight">Primero agrega un espacio</p>
          <p className="text-muted">Un servicio necesita un lugar donde atenderse, con su horario.</p>
          <Link to="/panel/ajustes/espacios" className={buttonClass("primary")}>
            Ir a espacios
          </Link>
        </div>
      ) : (
        <NewService
          key={copied ? `copia-${copied.id}` : (params.get("espacio") ?? "")}
          suggestedDuration={business.data?.suggested_service_duration_minutes}
          suggestedKind={usualKind}
          copied={copied}
          examples={examples}
          space={params.get("espacio") ?? ""}
          onClose={() => {
            setCopied(null);
            if (params.has("espacio")) setParams({}, { replace: true });
          }}
        />
      )}

      {business.data && all.some((service) => service.is_active && !isRental(service)) && (
        <RestAdvice key={business.data.slug} slug={business.data.slug} rest={business.data.settings.buffer_minutes} />
      )}

      {services.isPending && (
        <div className="grid gap-3" aria-busy="true" aria-label="Cargando">
          <Skeleton className="h-[200px]" />
          <Skeleton className="h-[200px]" />
        </div>
      )}

      {services.isError && (
        <div role="alert" className="grid gap-3 rounded-box border border-danger p-4">
          <p className="font-semibold text-danger">No pudimos cargar los servicios. {services.error.message}</p>
          <Button variant="plain" onClick={() => void services.refetch()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {services.isSuccess && all.length === 0 && (
        <p className="rounded-box border border-dashed border-edge p-5 font-display text-xl font-bold leading-tight">
          Todavía no tienes servicios. Agrega el primero para que tus clientes puedan reservar.
        </p>
      )}

      {services.isSuccess &&
        spaceIds.map((id) => (
          <SpaceGroup
            key={id}
            space={spaces.find((space) => space.id === id) ?? null}
            services={all.filter((service) => service.resource.id === id)}
            examples={examples}
            usualKind={usualKind}
            onCopy={spaces.filter((space) => space.is_active).length > 1 ? setCopied : undefined}
          />
        ))}
    </div>
  );
}
