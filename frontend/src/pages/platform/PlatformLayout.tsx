import { ThemeButton } from "../../components/ThemeButton";
import { ClockCounterClockwise, House, IconContext, Plus, SignOut, Storefront } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Logo } from "../../components/Logo";

import { useAuth } from "../../lib/auth";

interface Item {
  to: string;
  label: string;
  icon: Icon;
  end?: boolean;
  /** The main action of the area gets the loudest tab. */
  highlight?: boolean;
  /** Other sections that should light this tab up too. */
  covers?: string[];
}

const ITEMS: Item[] = [
  { to: "/plataforma", label: "Inicio", icon: House, end: true },
  { to: "/plataforma/negocios/nuevo", label: "Nuevo", icon: Plus, highlight: true },
  { to: "/plataforma/negocios", label: "Negocios", icon: Storefront, end: true, covers: ["/plataforma/negocios/"] },
  { to: "/plataforma/actividad", label: "Actividad", icon: ClockCounterClockwise },
];

function tabClass(active: boolean, highlight?: boolean) {
  const base =
    "press flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-box border border-edge " +
    "px-2 py-1 font-display text-sm font-bold leading-none lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-lg ";
  if (highlight) return base + "bg-accent text-on-accent shadow-card-sm";
  return base + (active ? "bg-line text-paper" : "bg-surface text-text shadow-card-sm");
}

/** The team's area: same identity as the business panel, other tabs. */
export function PlatformLayout() {
  const auth = useAuth();
  const path = useLocation().pathname;

  return (
    <IconContext.Provider value={{ weight: "bold", size: 22 }}>
      <div className="mx-auto min-h-dvh max-w-2xl lg:grid lg:max-w-[1200px] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 lg:px-8">
        <aside className="relative px-4 pt-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:px-0 lg:py-6">
          <div className="flex items-center justify-between gap-2 max-lg:pr-20">
            <Logo />
            <ThemeButton />
          </div>
          <p className="mt-4 font-display text-lg font-bold leading-tight">Equipo de la plataforma</p>

          <nav
            aria-label="Plataforma"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-3 border-t border-edge bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:static lg:mt-8 lg:grid-cols-1 lg:border-0 lg:bg-transparent lg:p-0"
          >
            {ITEMS.map(({ to, label, icon: Glyph, end, highlight, covers }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  tabClass(isActive || !!covers?.some((prefix) => path.startsWith(prefix) && !path.endsWith("/nuevo")), highlight)
                }
              >
                <Glyph aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => void auth.logout()}
            className="absolute right-4 top-4 inline-flex min-h-[44px] items-center gap-2 rounded-box px-2 font-display text-sm font-bold underline decoration-[3px] underline-offset-4 lg:static lg:mt-auto lg:justify-start lg:px-0"
          >
            <SignOut aria-hidden="true" size={18} />
            Salir
          </button>
        </aside>

        <main className="min-w-0 px-4 pb-32 pt-6 sm:px-6 lg:px-0 lg:pb-16 lg:pt-6">
          <Outlet />
        </main>
      </div>
    </IconContext.Provider>
  );
}
