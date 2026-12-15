import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { StatusBadge } from "../../components/StatusBadge";
import { addDays, formatTime, todayKey } from "../../lib/dates";
import { useAgendaBlocks, useBookingList, usePanelBusiness, useResources, useServices } from "../../lib/panelQueries";
import { useAvailability } from "../../lib/queries";
import { zonedToUtc } from "../../lib/time";

export function AgendaPage() {
  const business = usePanelBusiness();
  if (business.isError) return <p role="alert">No pudimos cargar el negocio.</p>;
  if (!business.data) return <p role="status">Cargando negocio…</p>;
  return <Agenda key={business.data.slug} slug={business.data.slug} zone={business.data.timezone} />;
}

function Agenda({ slug, zone }: { slug: string; zone: string }) {
  const [date, setDate] = useState(() => todayKey(zone));
  const [space, setSpace] = useState("");
  const [serviceId, setServiceId] = useState("");
  const resources = useResources();
  const services = useServices();
  const bookings = useBookingList({ dateFrom: addDays(date, -1), dateTo: date, ordering: "starts_at" });
  const blocks = useAgendaBlocks();
  const serviceOptions = (services.data?.results ?? []).filter((item) => item.is_active && (!space || String(item.resource.id) === space));
  const service = serviceOptions.find((item) => String(item.id) === serviceId);
  const availability = useAvailability(slug, service ? { resource: service.resource.id, service: service.id, from: date, to: date } : null);
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = bookings;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetching, isFetchNextPageError]);

  const dayStart = zonedToUtc(date, "00:00", zone).getTime();
  const dayEnd = zonedToUtc(addDays(date, 1), "00:00", zone).getTime();
  const overlaps = (item: { starts_at: string; ends_at: string }) =>
    Date.parse(item.starts_at) < dayEnd && Date.parse(item.ends_at) > dayStart;
  const range = (item: { starts_at: string; ends_at: string }) =>
    `${Date.parse(item.starts_at) < dayStart ? "00:00" : formatTime(item.starts_at, zone)}–${Date.parse(item.ends_at) >= dayEnd ? "24:00" : formatTime(item.ends_at, zone)}`;
  const visible = (bookings.data?.pages.flatMap((page) => page.results) ?? []).filter(
    (item) => overlaps(item) && item.status !== "expired" && item.status !== "cancelled",
  );
  const columns = new Map(resources.data?.results.map((item) => [item.id, item]));
  for (const item of visible) if (!columns.has(item.resource.id)) columns.set(item.resource.id, { ...item.resource, is_active: false, position: 0 });
  const spaces = [...columns.values()].filter((item) => !space || String(item.id) === space);

  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Agenda</h1>
        <Link to="/panel/reservas" className={buttonClass("plain")}>Lista de reservas</Link>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Fecha
          <input type="date" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value); }} className="min-h-12 w-full min-w-0 rounded-xl border border-edge-strong bg-surface px-3" />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <Button variant="plain" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>‹</Button>
          <Button variant="plain" onClick={() => setDate(todayKey(zone))}>Hoy</Button>
          <Button variant="plain" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>›</Button>
        </div>
        <label className="grid gap-1 text-sm font-semibold">Espacio
          <select value={space} onChange={(event) => { setSpace(event.target.value); setServiceId(""); }} className="min-h-12 w-full min-w-0 rounded-xl border border-edge-strong bg-surface px-3">
            <option value="">Todos los espacios</option>
            {[...columns.values()].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Consultar horarios de un servicio
          <select value={serviceId} onChange={(event) => setServiceId(event.target.value)} className="min-h-12 w-full min-w-0 rounded-xl border border-edge-strong bg-surface px-3">
            <option value="">Elige un servicio</option>
            {serviceOptions.map((item) => <option key={item.id} value={item.id}>{item.resource.name} · {item.name}</option>)}
          </select>
        </label>
      </div>
      <Link to="/panel/reservas/nueva" className={buttonClass("primary", "justify-self-start")}>Anotar reserva</Link>
      {(resources.isPending || bookings.isPending || blocks.isPending || bookings.isFetchingNextPage) && <p role="status">Cargando agenda…</p>}
      {(resources.isError || bookings.isError || blocks.isError || services.isError) && (
        <div role="alert">
          <p>No pudimos cargar toda la agenda.</p>
          <Button variant="plain" onClick={() => {
            if (resources.isError) void resources.refetch();
            if (bookings.isFetchNextPageError) void bookings.fetchNextPage();
            else if (bookings.isError) void bookings.refetch();
            if (blocks.isError) void blocks.refetch();
            if (services.isError) void services.refetch();
          }}>Reintentar</Button>
        </div>
      )}
      {service && (
        <section aria-label="Horarios disponibles" className="grid gap-2">
          <h2 className="text-xl font-bold">Horarios disponibles · {service.name}</h2>
          {availability.isFetching && <p role="status">Consultando horarios…</p>}
          {availability.isError && <p role="alert">No pudimos consultar los horarios públicos. Puedes seguir usando el alta manual.</p>}
          {availability.isSuccess && !availability.isFetching && availability.data.slots.length === 0 && <p>No hay horarios públicos disponibles para este día.</p>}
          {availability.isSuccess && !availability.isFetching && (
            <ul className="flex flex-wrap gap-2">
              {availability.data.slots.map((slot) => (
                <li key={slot.starts_at}>
                  <Link className={buttonClass("plain")} to={`/panel/reservas/nueva?${new URLSearchParams({ business: slug, service: serviceId, start: slot.starts_at })}`}>
                    {range(slot)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {resources.isSuccess && columns.size === 0 && <p>Aún no hay espacios en este negocio.</p>}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {spaces.map((item) => {
          const entries = [
            ...visible.filter((booking) => booking.resource.id === item.id).map((booking) => ({ kind: "booking" as const, booking, start: booking.starts_at })),
            ...(blocks.data ?? []).filter((block) => (!block.resource || block.resource.id === item.id) && overlaps(block)).map((block) => ({ kind: "block" as const, block, start: block.starts_at })),
          ].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
          return (
            <section key={item.id} className="min-w-0 rounded-box border border-edge bg-surface p-3">
              <h2 className="mb-3 border-b border-edge pb-2 text-xl font-bold">{item.name}</h2>
              {entries.length === 0 && bookings.isSuccess && blocks.isSuccess && !hasNextPage && <p className="text-muted">Sin reservas ni bloqueos.</p>}
              <ul className="grid gap-2">
                {entries.map((entry) => entry.kind === "booking" ? (
                  <li key={`booking-${entry.booking.id}`}>
                    <Link to={`/panel/reservas/${entry.booking.id}`} className="grid min-h-12 gap-1 break-words rounded-xl border border-edge bg-tint p-3 hover:border-accent">
                      <span className="font-mono text-sm">{range(entry.booking)}</span>
                      <span className="font-bold">{entry.booking.service.name}</span>
                      <span>{entry.booking.customer.name}</span>
                      <span><StatusBadge status={entry.booking.status} /></span>
                    </Link>
                  </li>
                ) : (
                  <li key={`block-${entry.block.id}`} className="grid gap-1 break-words rounded-xl border border-dashed border-edge-strong p-3">
                    <span className="font-mono text-sm">{range(entry.block)}</span>
                    <span className="font-bold">{entry.block.resource ? "Espacio bloqueado" : "Bloqueo general"}</span>
                    {entry.block.reason && <span>{entry.block.reason}</span>}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
