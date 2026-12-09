import { MagnifyingGlass } from "@phosphor-icons/react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { categoryLabel } from "../lib/categories";
import { useBusinessSearch } from "../lib/queries";
import { isSearchable } from "../lib/search";
import { useDebounced } from "../lib/useDebounced";
import { Skeleton } from "./Skeleton";

/** Finds a business by its name or by a service it offers (D131), among the ones that chose to appear. Everything else needs its link. */
export function BusinessSearch({ autoFocus = false }: { autoFocus?: boolean } = {}) {
  const [typed, setTyped] = useState("");
  const settled = useDebounced(typed, 300);
  const search = useBusinessSearch(settled);

  const ready = isSearchable(typed);
  const results = ready ? (search.data?.results ?? []) : [];
  const waiting = ready && (search.isPending || typed.trim() !== settled.trim());

  return (
    <div className="grid grid-cols-1 gap-3">
      <label className="relative block">
        <span className="sr-only">Busca un negocio por su nombre o por un servicio</span>
        <MagnifyingGlass aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" size={22} />
        <input
          type="search"
          // Only on the search page, where typing is the one thing to do.
          autoFocus={autoFocus}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          placeholder="Negocio o servicio: cancha, masaje..."
          className="min-h-[52px] w-full rounded-box border border-edge-strong bg-paper pl-12 pr-4 text-lg text-text placeholder:text-muted/70 focus:border-accent-deep focus:ring-4 focus:ring-accent/25 focus:outline-none"
        />
      </label>

      <div aria-live="polite">
        {!ready && <p className="text-sm text-muted">Escribe al menos 2 letras.</p>}

        {waiting && results.length === 0 && (
          <div aria-busy="true" aria-label="Buscando" className="grid gap-2">
            <Skeleton className="h-[64px]" />
          </div>
        )}

        {ready && !waiting && search.isError && (
          <p role="alert" className="font-semibold text-danger">
            No pudimos buscar ahora. {search.error.message}
          </p>
        )}

        {ready && !waiting && search.isSuccess && results.length === 0 && (
          <p className="rounded-box border border-dashed border-edge p-4 font-semibold">
            No encontramos ese negocio ni ese servicio.
          </p>
        )}

        {results.length > 0 && (
          <ul className="grid gap-2">
            {results.map((business) => (
              <li key={business.slug}>
                <Link
                  to={`/${business.slug}`}
                  className="press grid gap-0.5 rounded-box border border-edge bg-surface p-3 text-text shadow-card-sm"
                >
                  <span className="truncate font-display text-lg font-bold leading-tight">{business.name}</span>
                  {business.matched_service && (
                    <span className="truncate text-sm font-semibold">Ofrece: {business.matched_service}</span>
                  )}
                  <span className="truncate text-sm text-muted">
                    {categoryLabel(business) ?? "Negocio"}
                    {business.address ? ` · ${business.address}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
