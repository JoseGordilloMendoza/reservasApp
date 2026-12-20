import { House, MagnifyingGlass, Ticket, UserCircle } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { Link, useLocation } from "react-router-dom";

import { googleClientId } from "./GoogleSignInButton";

import { useAccount } from "../lib/customerSession";

/** The screens the bar leads to; on any other (a business, a ticket) it gives way to that screen's own bar. */
export const TAB_PATHS = ["/", "/buscar", "/mis-reservas", "/mi-cuenta", "/entrar"];

export const isTabScreen = (path: string) => TAB_PATHS.includes(path.replace(/\/$/, "") || "/");

/**
 * The customer's bar at the bottom of the phone, within reach of the thumb, as in the app mockups (D133). Only on
 * a phone: a wider screen has the header. The words are always there: an icon alone is a guess.
 */
export function CustomerTabBar() {
  const account = useAccount();
  const path = useLocation().pathname;
  if (!isTabScreen(path)) return null;

  const tabs = ([
    { to: "/", label: "Inicio", icon: House, active: path === "/" },
    { to: "/buscar", label: "Buscar", icon: MagnifyingGlass, active: path === "/buscar" },
    { to: "/mis-reservas", label: "Mis reservas", icon: Ticket, active: path === "/mis-reservas" },
    {
      to: account ? "/mi-cuenta" : "/entrar",
      label: account ? "Cuenta" : "Entrar",
      icon: UserCircle,
      active: path === "/mi-cuenta" || path === "/entrar",
    },
  ] satisfies { to: string; label: string; icon: Icon; active: boolean }[]).filter((tab) => tab.icon !== UserCircle || Boolean(account || googleClientId()));

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-paper/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md [grid-auto-columns:minmax(max-content,1fr)] grid-flow-col gap-1 sm:gap-2">
        {tabs.map(({ to, label, icon: Glyph, active }) => (
          <li key={label}>
            <Link
              to={to}
              aria-current={active ? "page" : undefined}
              className={
                "press flex min-h-[56px] flex-col items-center justify-center gap-1 whitespace-nowrap rounded-box px-1 font-display text-xs font-bold " +
                (active ? "bg-line text-paper" : "text-text")
              }
            >
              <Glyph aria-hidden="true" size={24} weight={active ? "fill" : "bold"} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
