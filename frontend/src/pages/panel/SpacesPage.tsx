import { ArrowLeft, CheckCircle, Clock, PencilSimple, Plus, Tag, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { ConfirmAction } from "../../components/ConfirmAction";
import { Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { ApiError } from "../../lib/http";
import { SetupGuide } from "../../components/panel/SetupGuide";
import { formatDuration } from "../../lib/format";
import type { PanelResource, PanelService } from "../../lib/panelTypes";
import {
  useCreateResource,
  useDeleteResource,
  usePanelBusiness,
  useResources,
  useServices,
  useUpdateResource,
} from "../../lib/panelQueries";
import { examplesFor } from "../../lib/setupGuide";

function Problem({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-3 font-semibold text-danger">
      <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

/** The reason a field was refused, in the server's words when it has them. */
const reasonOf = (error: Error) => (error instanceof ApiError ? (error.fields.name ?? error.message) : error.message);

function SpaceRow({ space, services }: { space: PanelResource; services: PanelService[] }) {
  const update = useUpdateResource();
  const remove = useDeleteResource();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(space.name);

  function rename(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    update.mutate({ id: space.id, name: name.trim() }, { onSuccess: () => setEditing(false) });
  }

  return (
    <li className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words font-display text-2xl font-bold leading-tight">{space.name}</p>
        {!space.is_active && (
          <span className="shrink-0 whitespace-nowrap rounded-xl border border-dashed border-current px-2 py-1 font-display text-sm font-bold leading-none tracking-wide text-muted">
            Inactivo
          </span>
        )}
      </div>

      {/* What this space has, so the owner sees how it all fits: its hours and the services offered in it. */}
      {space.is_active && (
        <dl className="grid gap-3 rounded-box border border-edge bg-paper p-3 text-sm">
          <div className="grid gap-1">
            <dt className="font-display font-bold">Horario</dt>
            <dd className="flex items-center gap-1.5">
              {space.has_hours === false ? (
                <>
                  <WarningCircle aria-hidden="true" className="shrink-0" />
                  Sin horario: nadie puede reservarlo todavía.
                </>
              ) : (
                <>
                  <CheckCircle aria-hidden="true" weight="fill" className="shrink-0" />
                  Tiene horario.
                </>
              )}
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="font-display font-bold">Servicios que se reservan aquí</dt>
            <dd>
              {services.length === 0 ? (
                <span className="flex items-center gap-1.5">
                  <WarningCircle aria-hidden="true" className="shrink-0" />
                  Ninguno todavía: tus clientes no lo ven.
                </span>
              ) : (
                <ul className="grid gap-1">
                  {services.map((service) => (
                    <li key={service.id} className="inline-flex items-center gap-1.5">
                      <Tag aria-hidden="true" />
                      {service.name} · {formatDuration(service.duration_minutes)}
                    </li>
                  ))}
                </ul>
              )}
              <Link
                to={`/panel/ajustes/servicios?espacio=${space.id}`}
                className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 font-display font-bold underline decoration-2 underline-offset-4"
              >
                <Plus aria-hidden="true" />
                Agregar un servicio en {space.name}
              </Link>
            </dd>
          </div>
        </dl>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          to={`/panel/ajustes/espacios/${space.id}/horario`}
          className={buttonClass(space.is_active && space.has_hours === false ? "primary" : "plain")}
        >
          <Clock aria-hidden="true" />
          {space.has_hours === false ? "Poner horario" : "Horario"}
        </Link>
        {!editing && (
          <Button
            variant="plain"
            onClick={() => {
              setName(space.name);
              setEditing(true);
            }}
          >
            <PencilSimple aria-hidden="true" />
            Cambiar nombre
          </Button>
        )}
      </div>

      {editing && (
        <form onSubmit={rename} noValidate className="grid gap-3 rounded-box border border-edge p-3">
          <Field label="Nombre" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
          {update.error && <Problem message={reasonOf(update.error)} />}
          <div className="grid grid-cols-2 gap-3">
            <Button type="submit" busy={update.isPending} disabled={!name.trim()}>
              {update.isPending ? "Guardando" : "Guardar"}
            </Button>
            <Button variant="plain" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {/* The rarer actions side by side when there is room; each opens its own question below itself. */}
      <div className="grid items-start gap-3 sm:grid-cols-2">
        {space.is_active ? (
          <ConfirmAction
            label="Desactivar"
            question="¿Desactivar este espacio? Deja de recibir reservas, pero conservas su historial."
            confirmLabel="Sí, desactivar"
            busy={update.isPending} busyLabel="Desactivando"
            onConfirm={() => update.mutate({ id: space.id, is_active: false })}
          />
        ) : (
          <Button variant="plain" busy={update.isPending} onClick={() => update.mutate({ id: space.id, is_active: true })}>
            Activar
          </Button>
        )}

        <ConfirmAction
          label="Eliminar"
          question="¿Eliminar este espacio para siempre?"
          confirmLabel="Sí, eliminar"
          busy={remove.isPending} busyLabel="Eliminando"
          onConfirm={() => remove.mutate(space.id)}
        />
      </div>
      {remove.error && (
        <Problem
          message={
            remove.error instanceof ApiError && remove.error.status === 409
              ? "Este espacio tiene reservas, así que no se puede eliminar. Desactívalo para que deje de recibir reservas."
              : remove.error.message
          }
        />
      )}
    </li>
  );
}

function NewSpace({ placeholder, hint }: { placeholder: string; hint: string }) {
  const create = useCreateResource();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    create.mutate(name.trim(), {
      onSuccess: () => {
        setName("");
        setOpen(false);
      },
    });
  }

  if (!open) {
    return (
      <Button className="sm:justify-self-start sm:px-8" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Nuevo espacio
      </Button>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card">
      <h2 className="font-display text-2xl font-bold">Nuevo espacio</h2>
      <Field
        label="Nombre"
        autoComplete="off"
        placeholder={placeholder}
        hint={hint}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {create.error && <Problem message={reasonOf(create.error)} />}
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" busy={create.isPending} disabled={!name.trim()}>
          {create.isPending ? "Agregando" : "Agregar"}
        </Button>
        <Button variant="plain" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function SpacesPage() {
  const resources = useResources();
  const services = useServices();
  const business = usePanelBusiness();
  const examples = examplesFor(business.data);
  const servicesOf = (space: PanelResource) =>
    (services.data?.results ?? []).filter((service) => service.resource.id === space.id && service.is_active);

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link to="/panel/ajustes" className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4">
        <ArrowLeft aria-hidden="true" />
        Ajustes
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Espacios</h1>
      <p className="max-w-[65ch] text-muted">
        Un espacio es dónde atiendes: {examples.space}. Cada uno tiene su propio horario y recibe una reserva a la vez. Por
        ejemplo, {examples.spaces.join(" y ")} son dos espacios.
      </p>

      {business.data?.category === "canchas" && (
        <p className="max-w-[65ch] rounded-box border border-edge bg-tint p-4 text-sm">
          <span className="font-bold">¿Tienes una cancha que se divide en dos?</span> Créala de una sola forma: o la grande, o
          las dos chicas. Si creas las tres, podrían reservar el mismo piso dos veces. El día que la uses de la otra forma,
          anota tú la reserva y bloquea el resto.
        </p>
      )}

      <SetupGuide current="spaces" />

      <NewSpace
        placeholder={examples.spaces[0]!}
        hint={`Un nombre que tu cliente reconozca, por ejemplo: ${examples.spaces.join(" o ")}.`}
      />

      {resources.isPending && (
        <div className="grid gap-3" aria-busy="true" aria-label="Cargando">
          <Skeleton className="h-[200px]" />
          <Skeleton className="h-[200px]" />
        </div>
      )}

      {resources.isError && (
        <div role="alert" className="grid gap-3 rounded-box border border-danger p-4">
          <p className="font-semibold text-danger">No pudimos cargar los espacios. {resources.error.message}</p>
          <Button variant="plain" onClick={() => void resources.refetch()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {resources.isSuccess && resources.data.results.length === 0 && (
        <p className="rounded-box border border-dashed border-edge p-5 font-display text-xl font-bold leading-tight">
          Todavía no tienes espacios. Agrega el primero para empezar a recibir reservas.
        </p>
      )}

      {resources.isSuccess && resources.data.results.length > 0 && (
        <ul className="grid items-start gap-4 xl:grid-cols-2">
          {resources.data.results.map((space) => (
            <SpaceRow key={space.id} space={space} services={servicesOf(space)} />
          ))}
        </ul>
      )}
    </div>
  );
}
