import { Link } from "react-router-dom";

import { CATEGORY_LOOK } from "../lib/categories";
import type { Category } from "../lib/categories";

/**
 * The categories as a grid of big round icons, as in the app mockups (D133): one touch leads to the businesses of
 * that category. Only the ones that have businesses are given, so none leads to an empty list.
 */
export function CategoryGrid({ categories, current }: { categories: Category[]; current?: Category | null }) {
  return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-3">
      {categories.map((category) => {
        const { label, icon: Glyph, accent } = CATEGORY_LOOK[category];
        const here = category === current;
        return (
          <li key={category}>
            <Link
              to={here ? "/buscar" : `/buscar?categoria=${category}`}
              aria-current={here ? "page" : undefined}
              data-accent={accent}
              className="press grid justify-items-center gap-1.5 text-center sm:w-24"
            >
              <span
                aria-hidden="true"
                className={`grid size-14 place-items-center rounded-2xl shadow-card-sm ${here ? "bg-line text-paper" : "bg-accent text-on-accent"}`}
              >
                <Glyph size={28} weight="bold" />
              </span>
              <span className={`text-xs leading-tight max-[350px]:text-[11px] ${here ? "font-bold" : "font-semibold"}`}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
