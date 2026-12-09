import { useSearchParams } from "react-router-dom";

import { BusinessCard, categoriesIn } from "../components/BusinessDirectory";
import { BusinessSearch } from "../components/BusinessSearch";
import { CategoryGrid } from "../components/CategoryGrid";
import { Skeleton } from "../components/Skeleton";
import { CATEGORY_LOOK, categoryOf } from "../lib/categories";
import type { Category } from "../lib/categories";
import { useDirectory } from "../lib/queries";

/**
 * Search on a screen of its own (D133): the box ready to type, the rubros as a shortcut, and the businesses of the
 * rubro chosen. On a computer it works the same, centered.
 */
export function SearchPage() {
  const [params] = useSearchParams();
  const directory = useDirectory();
  const businesses = directory.data?.results ?? [];
  const categories = categoriesIn(businesses);
  const wanted = params.get("rubro");
  const rubro = wanted && wanted in CATEGORY_LOOK ? (wanted as Category) : null;
  const inRubro = rubro ? businesses.filter((business) => categoryOf(business) === rubro) : [];

  return (
    <div className="mx-auto grid max-w-[40rem] gap-6 pt-4">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Buscar</h1>

      <BusinessSearch autoFocus={!rubro} />

      {directory.isPending && <Skeleton className="h-24" />}
      {categories.length > 0 && (
        <section aria-labelledby="rubros" className="grid gap-3">
          <h2 id="rubros" className="font-display text-xl font-bold">
            Por rubro
          </h2>
          <CategoryGrid categories={categories} current={rubro} />
        </section>
      )}

      {rubro && directory.isSuccess && (
        <section aria-labelledby="en-rubro" className="grid gap-4">
          <h2 id="en-rubro" className="font-display text-2xl font-bold">
            {CATEGORY_LOOK[rubro].label}
          </h2>
          {inRubro.length === 0 ? (
            <p className="text-muted">Todavía no hay negocios de este rubro en MiReserva.</p>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2">
              {inRubro.map((business, index) => (
                <li key={business.slug}>
                  <BusinessCard business={business} index={index} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="text-sm text-muted">
        ¿No aparece? Cada negocio tiene su propia página: pídele su link y reserva en menos de un minuto.
      </p>
    </div>
  );
}
