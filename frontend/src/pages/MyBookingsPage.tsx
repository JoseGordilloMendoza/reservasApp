import { TicketIcon, Trash, UserCircle } from "@phosphor-icons/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { BookingTile, splitByTime } from "../components/BookingTile";
import { Box } from "../components/Box";
import { buttonClass } from "../components/Button";
import { Skeleton } from "../components/Skeleton";
import { ApiError, api } from "../lib/api";

import { forgetRemembered, readRemembered } from "../lib/remembered";
import { LIVE_STATUSES } from "../lib/status";
import { DEFAULT_TIME_ZONE, forgetBooking, listSavedBookings } from "../lib/storage";
import type { SavedBooking } from "../lib/storage";
import type { AccountBooking, BookingDetails } from "../lib/types";
import { useAccount } from "../lib/customerSession";

interface Entry {
  saved: SavedBooking;
  booking: BookingDetails | undefined;
  loading: boolean;
  gone: boolean;
}

/** Upcoming live bookings first (soonest on top), then everything else, newest first. */
function order(entries: Entry[], now = Date.now()): Entry[] {
  const upcoming = (entry: Entry) =>
    !!entry.booking &&
    LIVE_STATUSES.includes(entry.booking.status) &&
    new Date(entry.booking.ends_at).getTime() >= now;

  const time = (entry: Entry) => (entry.booking ? new Date(entry.booking.starts_at).getTime() : 0);
  return [
    ...entries.filter(upcoming).sort((a, b) => time(a) - time(b)),
    ...entries.filter((entry) => !upcoming(entry)).sort((a, b) => time(b) - time(a)),
  ];
}

/** The bookings of the signed-in account, from any business and device (D130). */
function AccountBookings({ onLoaded }: { onLoaded: (bookings: AccountBooking[]) => void }) {
  const bookings = useQuery({ queryKey: ["account", "bookings"], queryFn: api.myBookings });
  useEffect(() => {
    if (bookings.data) onLoaded(bookings.data);
  }, [bookings.data, onLoaded]);

  if (bookings.isPending) return <Skeleton className="h-[104px]" />;
  if (bookings.isError) return <p className="text-muted">No pudimos traer las reservas de tu cuenta ahora.</p>;
  if (bookings.data.length === 0) {
    return <p className="text-muted">Todavía no reservaste con tu cuenta. Cuando reserves con la sesión iniciada, aparecen aquí en cualquier celular.</p>;
  }

  const { upcoming, past } = splitByTime(
    bookings.data,
    (item) => item.starts_at,
    (item) => item.ends_at,
    (item) => LIVE_STATUSES.includes(item.status),
  );
  const list = (items: AccountBooking[]) => (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <li key={item.id}>
          <BookingTile
            to={`/mis-reservas/${item.id}`}
            business={item.business.name}
            service={item.service.name}
            startsAt={item.starts_at}
            timeZone={item.timezone}
            status={item.status}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid gap-5">
      {upcoming.length > 0 && <TimeGroup title="Próximas">{list(upcoming)}</TimeGroup>}
      {past.length > 0 && <TimeGroup title="Anteriores">{list(past)}</TimeGroup>}
    </div>
  );
}

/** "Próximas" or "Anteriores", as a small heading over its cards. */
function TimeGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}

export function MyBookingsPage() {
  const account = useAccount();
  const [inAccount, setInAccount] = useState<AccountBooking[]>([]);
  const [allSaved, setSaved] = useState(listSavedBookings);
  // Read on every render: signing in or out, or forgetting, changes it.
  const [, redraw] = useState(0);
  const me = readRemembered();
  // A ticket on this device that the account already lists is shown once, from the account.
  const accountCodes = new Set(account ? inAccount.map((item) => `${item.business.slug}/${item.code}`) : []);
  const saved = allSaved.filter((item) => !item.code || !accountCodes.has(`${item.slug}/${item.code}`));

  const results = useQueries({
    queries: saved.map((item) => ({
      queryKey: ["booking", item.token],
      queryFn: () => api.booking(item.token),
      staleTime: 15_000,
    })),
  });

  const entries = order(
    saved.map((item, index) => {
      const result = results[index];
      return {
        saved: item,
        booking: result?.data,
        loading: result?.isPending ?? true,
        gone: result?.error instanceof ApiError && result.error.status === 404,
      };
    }),
  );

  function remove(token: string) {
    forgetBooking(token);
    setSaved(listSavedBookings());
  }

  return (
    <div className="mx-auto grid max-w-[40rem] gap-6 pt-4 lg:max-w-[60rem]">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">
        Mis reservas
      </h1>

      {account && (
        <section aria-labelledby="in-account" className="grid gap-4">
          <h2 id="in-account" className="font-display text-xl font-bold">
            En tu cuenta
          </h2>
          <AccountBookings onLoaded={setInAccount} />
        </section>
      )}

      {!account && entries.length === 0 && (
        <Box className="grid gap-4 p-6">
          <TicketIcon size={40} weight="bold" aria-hidden="true" />
          <p className="font-display text-2xl font-bold leading-tight">Aquí aparecerán tus boletos.</p>
          <p className="text-muted">
            Sin cuenta, se guardan solo en este celular. Si cambias de dispositivo, abre el enlace privado del boleto. Si dejaste tu correo, busca allí el mensaje de la reserva.
          </p>
          <Link to="/buscar" className={buttonClass("primary", "w-fit")}>
            Buscar un negocio
          </Link>
        </Box>
      )}

      {account && entries.length > 0 && (
        <h2 className="font-display text-xl font-bold">Solo en este celular</h2>
      )}

      <ul className="grid gap-4 md:grid-cols-2">
        {entries.map(({ saved: item, booking, loading, gone }) => {
          const timeZone = item.timeZone ?? DEFAULT_TIME_ZONE;
          return (
            <li key={item.token} className="grid gap-2">
              {loading && <Skeleton className="h-[104px]" />}

              {!loading && booking && (
                <BookingTile
                  to={`/${item.slug}/reserva/${item.token}`}
                  business={booking.business.name}
                  service={booking.service.name}
                  startsAt={booking.starts_at}
                  timeZone={timeZone}
                  status={booking.status}
                />
              )}

              {!loading && !booking && (
                <Box flat className="p-4">
                  <p className="font-semibold">{item.businessName}</p>
                  <p className="text-sm text-muted">
                    {gone ? "Esta reserva ya no existe." : "No pudimos cargarla ahora."}
                  </p>
                </Box>
              )}

              <button
                type="button"
                onClick={() => remove(item.token)}
                className="inline-flex w-fit items-center gap-2 px-1 text-sm font-semibold text-muted underline underline-offset-4"
              >
                <Trash aria-hidden="true" size={16} />
                Quitar de este celular
              </button>
            </li>
          );
        })}
      </ul>

      {/* After the bookings, not before: whoever has some on this phone sees them first. */}
      {!account && (
        <Box className="grid gap-3 p-5">
          <p className="flex items-center gap-2 font-display text-lg font-bold">
            <UserCircle aria-hidden="true" size={26} />
            ¿Reservaste desde otro celular?
          </p>
          <p className="text-muted">
            Entra con Google y ves tus reservas, tus favoritos y tus datos en cualquier celular. Es opcional.
          </p>
          <Link to="/entrar?volver=/mis-reservas" className={buttonClass("plain", "w-fit")}>
            Entrar con Google
          </Link>
        </Box>
      )}

      {me && (
        <section aria-labelledby="my-data" className="grid gap-3 rounded-box border border-edge bg-surface p-5 shadow-card-sm">
          <h2 id="my-data" className="flex items-center gap-2 font-display text-xl font-bold">
            <UserCircle aria-hidden="true" size={26} />
            Mis datos
          </h2>
          <p className="text-muted">
            {account
              ? "Están en tu cuenta: tu próxima reserva empieza con ellos en cualquier celular."
              : "Los guardaste en este celular para no escribirlos en cada reserva. Solo se quedan aquí."}
          </p>
          <dl className="grid gap-1">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted">Nombre:</dt>
              <dd className="font-semibold">{me.name}</dd>
            </div>
            {me.phone && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">Celular:</dt>
                <dd className="font-semibold">{me.phone}</dd>
              </div>
            )}
            {me.email && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted">Correo:</dt>
                <dd className="break-all font-semibold">{me.email}</dd>
              </div>
            )}
          </dl>
          <button
            type="button"
            onClick={() => {
              forgetRemembered();
              redraw((count) => count + 1);
            }}
            className="inline-flex min-h-[44px] w-fit items-center gap-2 px-1 text-sm font-semibold underline underline-offset-4"
          >
            <Trash aria-hidden="true" size={16} />
            Olvidar mis datos
          </button>
        </section>
      )}
    </div>
  );
}
