import { MagnifyingGlass } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import { categoriesIn } from "./BusinessDirectory";
import { useAccount } from "../lib/customerSession";
import { greetingNow } from "../lib/greeting";
import { useDirectory } from "../lib/queries";
import { CategoryGrid } from "./CategoryGrid";

/**
 * The top of the home page on a phone, as in the app mockups (D133): a greeting, a search that opens the search
 * screen, and the categories within reach of the thumb. On a wider screen the big welcome block does this job.
 */
export function MobileHome() {
  const account = useAccount();
  const directory = useDirectory();
  const categories = categoriesIn(directory.data?.results ?? []);
  const name = account?.name.trim().split(/\s+/)[0] || undefined;

  return (
    <section aria-labelledby="mobile-hello" className="grid gap-5 pt-2 md:hidden">
      <div>
        <p id="mobile-hello" className="font-display text-3xl font-bold leading-tight tracking-[-0.02em]">
          {greetingNow(name)}
        </p>
        <p className="mt-1 text-base text-muted">
          {account ? "Encuentra tu próximo horario." : "Elige un lugar y separa tu hora en segundos. Sin crear cuenta."}
        </p>
      </div>

      <Link
        to="/buscar"
        className="press flex min-h-[56px] items-center gap-3 rounded-box border border-edge-strong bg-surface px-4 text-base text-muted shadow-card-sm"
      >
        <MagnifyingGlass aria-hidden="true" size={22} />
        ¿Qué quieres reservar?
      </Link>

      {categories.length > 0 && (
        <div className="grid gap-3">
          <h2 className="font-display text-xl font-bold">Categorías</h2>
          <CategoryGrid categories={categories} />
        </div>
      )}
    </section>
  );
}
