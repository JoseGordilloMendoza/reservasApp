import { IconContext, Ticket, UserCircle } from "@phosphor-icons/react";
import { Link, Outlet, useLocation } from "react-router-dom";

import { BRAND } from "../lib/brand";
import { firstName, useAccount } from "../lib/customerSession";
import { AccountSync } from "./AccountSync";
import { CustomerTabBar, isTabScreen } from "./CustomerTabBar";
import { HowToBookButton } from "./HowToBook";
import { ThemeButton } from "./ThemeButton";
import { Logo } from "./Logo";

/** The mark and the name of the platform, which also lead home. */
function Logotype() {
  return (
    <Link to="/" aria-label={BRAND} className="inline-flex min-h-[44px] items-center">
      <Logo />
    </Link>
  );
}

/** "Entrar" for a customer who has not signed in; their first name once they have (D130). Owners use the panel. */
function AccountLink() {
  const account = useAccount();
  const chip =
    "press inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1.5 font-display text-base font-bold text-text shadow-card-sm";
  if (!account) {
    return (
      <Link to="/entrar" className={chip}>
        <UserCircle aria-hidden="true" />
        {/* On the narrowest phones the icon alone, or the header would not fit. */}
        <span className="max-[380px]:sr-only">Entrar</span>
      </Link>
    );
  }
  return (
    <Link to="/mi-cuenta" className={chip} aria-label={`Mi cuenta, ${account.name || account.email}`}>
      <UserCircle aria-hidden="true" weight="fill" />
      <span className="max-w-[7rem] truncate max-[380px]:sr-only">{firstName(account)}</span>
    </Link>
  );
}

export function Layout() {
  // On a phone, the screens of the bottom bar leave the header to the logo: the bar has the rest. A business
  // page goes further: its cover reaches the top, with its own way back (D133).
  const path = useLocation().pathname;
  const tabs = isTabScreen(path);
  const business = !tabs && /^\/[^/]+\/?$/.test(path);
  return (
    <IconContext.Provider value={{ weight: "bold", size: 20 }}>
      <div className="mx-auto flex min-h-dvh max-w-[1120px] flex-col px-4 sm:px-6">
        <header className={`flex h-16 items-center justify-between gap-2 ${business ? "max-md:hidden" : ""}`}>
          <Logotype />
          <div className="ml-auto flex items-center gap-2">
            <HowToBookButton />
            <ThemeButton />
          </div>
          <nav aria-label="Tu cuenta" className={`flex items-center gap-1 sm:gap-3 ${tabs ? "max-md:hidden" : ""}`}>
            <Link
              to="/mis-reservas"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-box px-2 py-2 font-display text-base font-bold underline decoration-[3px] underline-offset-4 hover:decoration-accent"
            >
              <Ticket aria-hidden="true" />
              {/* On a narrow phone the icon says it, so the account fits beside it; a screen reader still hears it. */}
              <span className="whitespace-nowrap max-[400px]:sr-only">Mis reservas</span>
            </Link>
            <AccountLink />
          </nav>
        </header>

        <main className="flex-1 pb-28 lg:pb-16">
          <Outlet />
        </main>

        <footer className="pb-24 pt-6 text-sm text-muted lg:pb-8">
          Reservas hechas con <span className="font-bold text-text">{BRAND}</span>
          {" · "}
          <Link to="/panel/entrar" className="font-semibold underline decoration-2 underline-offset-4">
            Soy un negocio
          </Link>
        </footer>
        <CustomerTabBar />
        <AccountSync />
      </div>
    </IconContext.Provider>
  );
}
