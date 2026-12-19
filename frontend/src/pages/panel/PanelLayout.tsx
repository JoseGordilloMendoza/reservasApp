import { ThemeButton } from "../../components/ThemeButton";
import { CalendarX, DotsThree, Gear, House, IconContext, ListChecks, Plus, Repeat, SignOut, Star, Users } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { Logo } from "../../components/Logo";

import { SubscriptionBanner } from "../../components/panel/SubscriptionBanner";
import { SupportBanner } from "../../components/panel/SupportBanner";
import { useAuth } from "../../lib/auth";
import { panelApi } from "../../lib/panelApi";
import { usePanelBusiness } from "../../lib/panelQueries";
import { renewPanelPush } from "../../lib/push";
import { useAccent } from "../../lib/queries";

interface Item {
  to: string;
  label: string;
  icon: Icon;
  end?: boolean;
  /** The main action of the panel gets the loudest tab. */
  highlight?: boolean;
  /** Where it shows up: the phone has room for four tabs, the sidebar for everything. */
  only?: "phone" | "desktop";
  /** Other sections that should light this tab up too. */
  covers?: string[];
}

const MORE_SECTIONS = ["/panel/clientes", "/panel/fijos", "/panel/resenas", "/panel/bloqueos", "/panel/ajustes"];

const ITEMS: Item[] = [
  { to: "/panel", label: "Inicio", icon: House, end: true },
  { to: "/panel/reservas/nueva", label: "Anotar", icon: Plus, highlight: true },
  { to: "/panel/reservas", label: "Reservas", icon: ListChecks, end: true, covers: ["/panel/reservas/agenda"] },
  { to: "/panel/clientes", label: "Clientes", icon: Users, only: "desktop" },
  { to: "/panel/fijos", label: "Clientes fijos", icon: Repeat, only: "desktop" },
  { to: "/panel/resenas", label: "Reseñas", icon: Star, only: "desktop" },
  { to: "/panel/bloqueos", label: "Bloqueos", icon: CalendarX, only: "desktop" },
  { to: "/panel/ajustes", label: "Ajustes", icon: Gear, only: "desktop" },
  { to: "/panel/mas", label: "Más", icon: DotsThree, only: "phone", covers: MORE_SECTIONS },
];

const VISIBLE = { phone: "lg:hidden", desktop: "max-lg:hidden" } as const;

function tabClass({ isActive }: { isActive: boolean }, highlight?: boolean) {
  const base =
    "press flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-box border border-edge " +
    "px-1 py-1 font-display text-sm font-bold leading-none max-[350px]:text-xs lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-lg ";
  if (highlight) return base + "bg-accent text-on-accent shadow-card-sm";
  return base + (isActive ? "bg-line text-paper" : "bg-surface text-text shadow-card-sm");
}

export function PanelLayout() {
  const auth = useAuth();
  const business = usePanelBusiness();
  useAccent(business.data?.accent);

  const path = useLocation().pathname;
  const memberships = auth.user?.memberships ?? [];
  const current = auth.membership;

  // A notice says which business its booking is of, in case another one is open (D139).
  const [params, setParams] = useSearchParams();
  const asked = params.get("negocio");
  const { selectBusiness } = auth;
  const known = memberships.some((membership) => membership.business.slug === asked);
  const elsewhere = known && asked !== current?.business.slug;
  useEffect(() => {
    if (!asked) return;
    if (elsewhere) selectBusiness(asked);
    setParams(
      (previous) => {
        previous.delete("negocio");
        return previous;
      },
      { replace: true },
    );
  }, [asked, elsewhere, selectBusiness, setParams]);

  useEffect(() => {
    // Nothing to say if it fails: it is tried again the next time the panel opens.
    renewPanelPush(panelApi.savePush).catch(() => undefined);
  }, []);

  return (
    <IconContext.Provider value={{ weight: "bold", size: 22 }}>
      <SupportBanner />
      <div className="mx-auto min-h-dvh max-w-2xl lg:grid lg:max-w-[1200px] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 lg:px-8">
        <aside
          className={
            "relative px-4 pt-4 lg:sticky lg:flex lg:flex-col lg:px-0 lg:py-6 " +
            // The support bar stays on top; the sidebar gives it room so "Salir" is never covered.
            (auth.support ? "lg:top-14 lg:h-[calc(100dvh-3.5rem)]" : "lg:top-0 lg:h-dvh")
          }
        >
          <div className="flex items-center justify-between gap-2 max-lg:pr-20">
            <Logo />
            <ThemeButton />
          </div>

          <div className="mt-4 min-w-0">
            {memberships.length > 1 ? (
              <label className="grid gap-1 text-sm font-semibold">
                Negocio
                <select
                  value={current?.business.slug}
                  onChange={(event) => auth.selectBusiness(event.target.value)}
                  className="min-h-[44px] rounded-box border border-edge bg-surface px-3 font-display text-base font-bold text-text"
                >
                  {memberships.map((membership) => (
                    <option key={membership.business.slug} value={membership.business.slug}>
                      {membership.business.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="truncate font-display text-lg font-bold leading-tight">{current?.business.name}</p>
            )}
          </div>

          <nav aria-label="Panel" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-3 border-t border-edge bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:static lg:mt-8 lg:grid-cols-1 lg:border-0 lg:bg-transparent lg:p-0">
            {ITEMS.map(({ to, label, icon: Glyph, end, highlight, only, covers }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `${tabClass({ isActive: isActive || !!covers?.some((prefix) => path.startsWith(prefix)) }, highlight)} ${only ? VISIBLE[only] : ""}`
                }
              >
                <Glyph aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          {auth.user?.is_platform_admin && !auth.support && (
            <Link
              to="/plataforma"
              className="mt-2 inline-flex min-h-[44px] items-center gap-2 font-display text-sm font-bold underline decoration-[3px] underline-offset-4 lg:mt-auto"
            >
              Ir a la plataforma
            </Link>
          )}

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
          {business.data && <SubscriptionBanner business={business.data} />}
          <Outlet />
        </main>
      </div>
    </IconContext.Provider>
  );
}
