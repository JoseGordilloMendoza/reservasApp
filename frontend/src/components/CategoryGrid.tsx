import { Link } from "react-router-dom";

import { CATEGORY_LOOK } from "../lib/categories";
import type { Category } from "../lib/categories";

/**
 * The rubros as a grid of big round icons, as in the app mockups (D133): one touch leads to the businesses of
 * that rubro. Only the rubros that have businesses are given, so none leads to an empty list.
 */
export function CategoryGrid({ categories, current }: { categories: Category[]; current?: Category | null }) {
  return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-4">
      {categories.map((category) => {
        const { label, icon: Glyph, accent } = CATEGORY_LOOK[category];
        const here = category === current;
        return (
          <li key={category}>
            <Link
              to={here ? "/buscar" : `/buscar?rubro=${category}`}
              aria-current={here ? "page" : undefined}
              data-accent={accent}
              className="press grid justify-items-center gap-1.5 text-center"
            >
              <span
                aria-hidden="true"
                className={`grid size-14 place-items-center rounded-2xl shadow-card-sm ${here ? "bg-line text-paper" : "bg-accent text-on-accent"}`}
              >
                <Glyph size={28} weight="bold" />
              </span>
              <span className={`text-xs leading-tight ${here ? "font-bold" : "font-semibold"}`}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
