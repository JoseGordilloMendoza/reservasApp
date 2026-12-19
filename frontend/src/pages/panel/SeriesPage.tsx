import { Plus, Repeat } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import { Button, buttonClass } from "../../components/Button";
import { Skeleton } from "../../components/Skeleton";
import { formatDayKey, relativeDay } from "../../lib/dates";
import { formatPrice } from "../../lib/format";
import type { Series } from "../../lib/panelTypes";
import { usePanelBusiness, useSeriesList } from "../../lib/panelQueries";
import { datesText, dealPrice, dealWhen } from "../../lib/series";

function Row({ deal, timeZone }: { deal: Series; timeZone: string }) {
  const owes = Number(deal.owed) > 0;
  return (
    <li>
      <Link to={`/panel/fijos/${deal.id}`} className="press grid gap-1 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm">
        <span className="font-display text-xl font-bold leading-tight">{deal.customer.name}</span>
        <span className="first-letter:uppercase">{dealWhen(deal)}</span>
        <span className="text-sm text-muted">
          {deal.resource.name} · {dealPrice(deal)}
        </span>
        <span className="flex flex-wrap gap-x-3 text-sm font-semibold">
          {deal.next_at ? (
            <span>
              Próxima: {relativeDay(deal.next_at, timeZone).toLowerCase()} · {deal.remaining === 1 ? "queda" : "quedan"} {datesText(deal.remaining)}
            </span>
          ) : (
            <span className="text-muted">Terminó el {formatDayKey(deal.ends_on)}</span>
          )}
          {owes && <span className="text-danger">Debe {formatPrice(deal.owed)}</span>}
        </span>
      </Link>
    </li>
  );
}

/** The customers who come every week (D141). */
export function SeriesPage() {
  const business = usePanelBusiness();
  const list = useSeriesList();
  const timeZone = business.data?.timezone;
  const current = (list.data ?? []).filter((deal) => deal.next_at);
  const ended = (list.data ?? []).filter((deal) => !deal.next_at);

  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Clientes fijos</h1>
      <p className="max-w-[65ch] text-muted">
        Los que vienen todas las semanas a la misma hora, como un profesor o un equipo. Tú acuerdas con ellos y aquí se
        reservan todas sus fechas de una vez.
      </p>
      <Link to="/panel/fijos/nuevo" className={buttonClass("primary", "sm:justify-self-start sm:px-8")}>
        <Plus aria-hidden="true" />
        Nuevo cliente fijo
      </Link>

      {(list.isPending || !timeZone) && !list.isError && (
        <div className="grid gap-3" aria-busy="true" aria-label="Cargando">
          <Skeleton className="h-[130px]" />
          <Skeleton className="h-[130px]" />
        </div>
      )}
      {list.isError && (
        <div role="alert" className="grid gap-3 rounded-box border border-danger p-4">
          <p className="font-semibold text-danger">No pudimos cargar tus clientes fijos. {list.error.message}</p>
          <Button variant="plain" onClick={() => void list.refetch()}>
            Intentar otra vez
          </Button>
        </div>
      )}
      {list.isSuccess && list.data.length === 0 && (
        <p className="flex items-center gap-3 rounded-box border border-dashed border-edge p-5 font-semibold">
          <Repeat aria-hidden="true" size={28} className="shrink-0" />
          Todavía no tienes. Cuando alguien te pida el mismo horario cada semana, anótalo aquí.
        </p>
      )}
      {timeZone && current.length > 0 && (
        <ul className="grid gap-3 xl:grid-cols-2">
          {current.map((deal) => (
            <Row key={deal.id} deal={deal} timeZone={timeZone} />
          ))}
        </ul>
      )}
      {timeZone && ended.length > 0 && (
        <section aria-labelledby="terminaron" className="grid gap-3">
          <h2 id="terminaron" className="font-display text-xl font-bold">
            Ya terminaron
          </h2>
          <ul className="grid gap-3 xl:grid-cols-2">
            {ended.map((deal) => (
              <Row key={deal.id} deal={deal} timeZone={timeZone} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
