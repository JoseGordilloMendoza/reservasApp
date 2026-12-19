import { ArrowRight, MapPin, SquaresFour } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { CATEGORIES, CATEGORY_LOOK, categoryLabel, categoryOf } from "../lib/categories";
import type { Category } from "../lib/categories";
import { useDirectory } from "../lib/queries";
import type { Accent, DirectoryEntry } from "../lib/types";
import { BusinessShape, TONES } from "./BusinessShape";
import { Picture } from "./Picture";
import { Skeleton } from "./Skeleton";

/** Only the categories that have businesses, in the order of the list, so no button leads to an empty list (D129). */
export function categoriesIn(entries: DirectoryEntry[]): Category[] {
  const present = new Set(entries.map(categoryOf));
  return CATEGORIES.filter((category) => present.has(category));
}

function CategoryButton({
  label,
  icon: Glyph,
  accent,
  pressed,
  onPress,
}: {
  label: string;
  icon: Icon;
  accent: Accent;
  pressed: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onPress}
      data-accent={accent}
      className={
        "press flex min-h-[52px] shrink-0 items-center gap-2.5 rounded-box border py-2 pl-2 pr-4 font-display font-semibold " +
        (pressed ? "border-line bg-line text-paper shadow-card-sm" : "border-edge bg-accent-soft text-text")
      }
    >
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-accent text-on-accent">
        <Glyph size={20} weight="bold" />
      </span>
      {label}
    </button>
  );
}

export function BusinessCard({ business, index }: { business: DirectoryEntry; index: number }) {
  const tone = TONES[index % TONES.length]!;
  const label = categoryLabel(business);
  const category = categoryOf(business);
  const Glyph = CATEGORY_LOOK[category].icon;
  const drawn = category === "canchas" || category === "psicologia";
  const initial = business.name.trim().charAt(0).toUpperCase();

  return (
    <Link
      to={`/${business.slug}`}
      data-accent={business.accent}
      className="press group grid h-full grid-rows-[auto_1fr] overflow-hidden rounded-box border border-edge bg-surface text-text shadow-card motion-safe:transition-transform motion-safe:hover:-translate-y-1"
    >
      <span className="relative block">
        <Picture
          src={business.cover_url}
          className="aspect-[2/1] w-full object-cover"
          fallback={
            // As tall as a photo, so the cards of a row line up. With no drawing of its own, the category's icon.
            <span className={`grid aspect-[2/1] w-full place-items-center ${drawn ? tone.panel : "bg-accent-soft"}`}>
              {drawn ? (
                <BusinessShape kind={business.business_type} tone={tone} className={`h-24 w-full max-w-[200px] ${index % 2 ? "-scale-x-100" : ""}`} />
              ) : (
                <span className="grid size-20 place-items-center rounded-3xl bg-surface text-text shadow-card-sm">
                  <Glyph aria-hidden="true" size={44} />
                </span>
              )}
            </span>
          }
        />
        {/* The logo sits on the edge of the picture, like a profile; without one, the business's initial in its color. */}
        <span className="absolute -bottom-7 left-4 grid size-14 place-items-center overflow-hidden rounded-xl border-[3px] border-surface bg-surface shadow-card-sm">
          <Picture
            src={business.logo_url}
            className="size-full object-contain p-0.5"
            fallback={
              <span aria-hidden="true" className="grid size-full place-items-center bg-accent font-display text-2xl font-bold text-on-accent">
                {initial}
              </span>
            }
          />
        </span>
      </span>

      <span className="flex flex-col gap-1.5 px-4 pb-4 pt-9">
        {label && (
          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted">
            <Glyph aria-hidden="true" size={16} weight="bold" />
            {label}
          </span>
        )}
        <span className="font-display text-2xl font-bold leading-tight">{business.name}</span>
        {business.description && <span className="line-clamp-2 text-muted">{business.description}</span>}
        {business.address && (
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <MapPin aria-hidden="true" className="shrink-0" />
            <span className="truncate">{business.address}</span>
          </span>
        )}
        <span className="mt-auto pt-2">
          <span className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 font-display font-semibold text-on-accent">
            Ver horarios
            <ArrowRight aria-hidden="true" className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </span>
        </span>
      </span>
    </Link>
  );
}

/** The businesses that chose to appear, as cards, with a filter by category (D129). It stays out of the way when there are none. */
export function BusinessDirectory() {
  const directory = useDirectory();
  const [category, setCategory] = useState<Category | null>(null);

  if (directory.isPending) {
    return (
      <section aria-label="Negocios" aria-busy="true" className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((slot) => (
          <Skeleton key={slot} className="h-[320px]" />
        ))}
      </section>
    );
  }

  const businesses = directory.data?.results ?? [];
  if (businesses.length === 0) return null;

  const categories = categoriesIn(businesses);
  const shown = category ? businesses.filter((entry) => categoryOf(entry) === category) : businesses;

  return (
    <section aria-labelledby="directory-title" className="mt-16 max-md:mt-10">
      <h2 id="directory-title" className="font-display text-2xl font-bold leading-none tracking-[-0.02em] sm:text-4xl md:text-5xl">
        Reserva en un toque
      </h2>
      <p className="mt-3 max-w-[40ch] text-lg text-muted">Estos negocios ya reciben reservas por MiReserva. Elige uno.</p>

      {/* On a phone the categories are a grid of their own, above (MobileHome); here they are chips for wider screens. */}
      {categories.length > 1 && (
        <div role="group" aria-label="Ver por categoría" className="mt-6 flex flex-wrap gap-3 max-md:hidden">
          <CategoryButton label="Todos" icon={SquaresFour} accent="brand" pressed={category === null} onPress={() => setCategory(null)} />
          {categories.map((each) => (
            <CategoryButton
              key={each}
              label={CATEGORY_LOOK[each].label}
              icon={CATEGORY_LOOK[each].icon}
              accent={CATEGORY_LOOK[each].accent}
              pressed={category === each}
              onPress={() => setCategory(each)}
            />
          ))}
        </div>
      )}

      <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((business, index) => (
          <li key={business.slug}>
            <BusinessCard business={business} index={index} />
          </li>
        ))}
      </ul>
    </section>
  );
}
