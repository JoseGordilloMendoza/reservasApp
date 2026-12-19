import { useSearchParams } from "react-router-dom";

import { BusinessCard, categoriesIn } from "../components/BusinessDirectory";
import { BusinessSearch } from "../components/BusinessSearch";
import { CategoryGrid } from "../components/CategoryGrid";
import { Skeleton } from "../components/Skeleton";
import { CATEGORY_LOOK, categoryOf } from "../lib/categories";
import type { Category } from "../lib/categories";
import { useDirectory } from "../lib/queries";

/**
 * Search on a screen of its own (D133): the box ready to type, the categories as a shortcut, and the businesses of the
 * one chosen. On a computer it works the same, centered.
 */
export function SearchPage() {
  const [params] = useSearchParams();
  const directory = useDirectory();
  const businesses = directory.data?.results ?? [];
  const categories = categoriesIn(businesses);
  // Links shared before say "rubro".
  const wanted = params.get("categoria") ?? params.get("rubro");
  const category = wanted && wanted in CATEGORY_LOOK ? (wanted as Category) : null;
  const inCategory = category ? businesses.filter((business) => categoryOf(business) === category) : [];

  return (
    <div className="mx-auto grid max-w-[40rem] gap-6 pt-4">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Buscar</h1>

      <BusinessSearch autoFocus={!category} />

      {directory.isPending && <Skeleton className="h-24" />}
      {categories.length > 0 && (
        <section aria-labelledby="categorias" className="grid gap-3">
          <h2 id="categorias" className="font-display text-xl font-bold">
            Por categoría
          </h2>
          <CategoryGrid categories={categories} current={category} />
        </section>
      )}

      {category && directory.isSuccess && (
        <section aria-labelledby="en-categoria" className="grid gap-4">
          <h2 id="en-categoria" className="font-display text-2xl font-bold">
            {CATEGORY_LOOK[category].label}
          </h2>
          {inCategory.length === 0 ? (
            <p className="text-muted">Todavía no hay negocios de esta categoría en MiReserva.</p>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2">
              {inCategory.map((business, index) => (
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
