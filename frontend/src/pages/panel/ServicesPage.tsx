import { ArrowLeft, Check, ImageSquare, PencilSimple, Plus, SquaresFour, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { ConfirmAction } from "../../components/ConfirmAction";
import { Field } from "../../components/Field";
import { Picture } from "../../components/Picture";
import { SelectField } from "../../components/SelectField";
import { Skeleton } from "../../components/Skeleton";
import { TextAreaField } from "../../components/TextAreaField";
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
import { MAX_INCLUDES, includesOf, priceText, serviceInput, validateService } from "../../lib/services";
import type { ServiceErrors, ServiceValues } from "../../lib/services";
import { examplesFor } from "../../lib/setupGuide";
import type { KindExamples } from "../../lib/setupGuide";

const FIELD_OF_SERVER: Record<string, keyof ServiceValues> = {
  name: "name",
  duration_minutes: "duration",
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
function Preview({ values }: { values: ServiceValues }) {
  const price = formatPrice(values.price.trim() ? Number(values.price.replace(",", ".")).toFixed(2) : null);
  const minutes = Number(values.duration);
  const items = includesOf(values.includes);
  return (
    <div aria-hidden="true" className="grid gap-2 rounded-box border border-dashed border-edge-strong bg-paper p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">Así lo verá tu cliente</p>
      <div className="flex items-start justify-between gap-3">
        <span className="grid">
          <span className="font-display text-lg font-bold leading-tight">{values.name.trim() || "Nombre del servicio"}</span>
          <span className="text-sm text-muted">{Number.isFinite(minutes) && minutes > 0 ? formatDuration(minutes) : "Duración"}</span>
        </span>
        {price && <span className="font-mono font-bold">{price}</span>}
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
          <Button variant="plain" disabled={busy} onClick={() => input.current?.click()}>
            {upload.isPending ? "Subiendo" : service.image_url ? "Cambiar foto" : "Subir foto"}
          </Button>
          {service.image_url && (
            <Button variant="plain" disabled={busy} onClick={discard}>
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

interface FormProps {
  initial: ServiceValues;
  /** Present when editing: the space is shown but cannot be changed. */
  space?: string;
  isBlocksMode?: boolean;
  examples: KindExamples;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  /** Called with values that passed the checks; reports the server's complaint through `fail`. */
  onSubmit: (values: ServiceValues, fail: (error: Error) => void) => void;
  onCancel: () => void;
}

function ServiceForm({ initial, space, isBlocksMode = false, examples, submitLabel, busyLabel, busy, onSubmit, onCancel }: FormProps) {
  const resources = useResources();
  const creating = space === undefined;
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ServiceErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (changes: Partial<ServiceValues>) => setValues((current) => ({ ...current, ...changes }));
  const active = (resources.data?.results ?? []).filter((resource) => resource.is_active);
  // With a single space there is nothing to choose, however late the spaces arrive.
  const resource = values.resource || (creating && active.length === 1 ? String(active[0]!.id) : "");
  const example = examples.services.find((each) => each.includes) ?? examples.services[0]!;

  function fail(error: Error) {
    if (error instanceof ApiError && error.code === "invalid") {
      const fromServer: ServiceErrors = {};
      for (const [field, message] of Object.entries(error.fields)) {
        const key = FIELD_OF_SERVER[field];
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
      <Field
        label="Nombre"
        autoComplete="off"
        placeholder={examples.services[0]!.name}
        hint="Como lo diría tu cliente."
        value={values.name}
        error={errors.name}
        onChange={(event) => set({ name: event.target.value })}
      />
      <div className="grid grid-cols-2 gap-4">
        <Field
          label={isBlocksMode ? "Duración base (min)" : "Duración (minutos)"}
          inputMode="numeric"
          autoComplete="off"
          hint={isBlocksMode ? "Mínimo por bloque (el cliente elige cuántos)." : "El tiempo que ocupa el espacio."}
          value={values.duration}
          error={errors.duration}
          onChange={(event) => set({ duration: event.target.value })}
        />
        <Field
          label={isBlocksMode ? "Precio por hora (S/)" : "Precio (S/)"}
          inputMode="decimal"
          autoComplete="off"
          placeholder="Opcional"
          hint={isBlocksMode ? "Referencia por hora; el total suma los bloques." : "Una referencia; el pago lo acuerdas tú."}
          value={values.price}
          error={errors.price}
          onChange={(event) => set({ price: event.target.value })}
        />
      </div>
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
      <Preview values={values} />
      {formError && <Problem message={formError} />}
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? busyLabel : submitLabel}
        </Button>
        <Button variant="plain" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function ServiceRow({ service, examples, isBlocksMode }: { service: PanelService; examples: KindExamples; isBlocksMode: boolean }) {
  const update = useUpdateService();
  const remove = useDeleteService();
  const [editing, setEditing] = useState(false);
  const price = formatPrice(service.reference_price);
  const items = includesOf(service.includes ?? "");

  return (
    <li className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-display text-2xl font-bold leading-tight">{service.name}</p>
          <p className="mt-1 text-sm text-muted">
            {service.resource.name}
            {!isBlocksMode && ` · ${formatDuration(service.duration_minutes)}`}
            {price ? ` · ${price}${isBlocksMode ? "/h" : ""}` : ""}
          </p>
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
            initial={{
              resource: String(service.resource.id),
              name: service.name,
              duration: String(service.duration_minutes),
              price: priceText(service.reference_price),
              description: service.description ?? "",
              includes: service.includes ?? "",
            }}
            space={service.resource.name}
            isBlocksMode={isBlocksMode}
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

      {service.is_active ? (
        <ConfirmAction
          label="Desactivar"
          question="¿Desactivar este servicio? Tus clientes dejan de verlo, pero conservas su historial."
          confirmLabel="Sí, desactivar"
          busy={update.isPending}
          onConfirm={() => update.mutate({ id: service.id, is_active: false })}
        />
      ) : (
        <Button variant="plain" disabled={update.isPending} onClick={() => update.mutate({ id: service.id, is_active: true })}>
          Activar
        </Button>
      )}
      {!editing && update.error && <Problem message={update.error.message} />}

      <ConfirmAction
        label="Eliminar"
        question="¿Eliminar este servicio para siempre?"
        confirmLabel="Sí, eliminar"
        busy={remove.isPending}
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
  isBlocksMode,
  examples,
  space,
  onClose,
}: {
  suggestedDuration: number | undefined;
  isBlocksMode: boolean;
  examples: KindExamples;
  /** The space it was asked for from the spaces page, already chosen. */
  space: string;
  onClose: () => void;
}) {
  const create = useCreateService();
  const [open, setOpen] = useState(Boolean(space));
  const ref = useRef<HTMLElement>(null);

  // Arriving from "Agregar un servicio en ..." the form is open: bring it into view.
  useEffect(() => {
    if (space) ref.current?.scrollIntoView?.({ block: "start" });
  }, [space]);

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
        Nuevo servicio
      </h2>
      <ServiceForm
        initial={{ resource: space, name: "", duration: String(suggestedDuration ?? 60), price: "", description: "", includes: "" }}
        isBlocksMode={isBlocksMode}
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
  isBlocksMode,
}: {
  space: PanelResource | null;
  services: PanelService[];
  examples: KindExamples;
  isBlocksMode: boolean;
}) {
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
          <ServiceRow key={service.id} service={service} examples={examples} isBlocksMode={isBlocksMode || service.kind === "rental"} />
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
  const examples = examplesFor(business.data?.business_type);
  const isBlocksMode = business.data?.settings?.booking_mode === "blocks";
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
      <Link to="/panel/ajustes" className="inline-flex w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Ajustes
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Servicios</h1>
      <p className="max-w-[65ch] text-muted">
        Un servicio es lo que tu cliente reserva: cómo se llama, cuánto dura y cuánto cuesta. Cada uno se atiende en un
        espacio; si lo ofreces en dos canchas, agrégalo en cada una.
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
          key={params.get("espacio") ?? ""}
          suggestedDuration={
            isBlocksMode
              ? Number(business.data?.settings?.default_block_minutes ?? 30)
              : business.data?.suggested_service_duration_minutes
          }
          isBlocksMode={isBlocksMode}
          examples={examples}
          space={params.get("espacio") ?? ""}
          onClose={() => {
            if (params.has("espacio")) setParams({}, { replace: true });
          }}
        />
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
            isBlocksMode={isBlocksMode}
          />
        ))}
    </div>
  );
}
