import { Clock, FacebookLogo, Globe, InstagramLogo, ListChecks, NavigationArrow, TiktokLogo, Wallet } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { featuresOf } from "../lib/features";
import { WEEKDAYS, windowsText } from "../lib/hours";
import { methodNames } from "../lib/paymentMethods";
import { directionsLink, networksOf, rulesOf } from "../lib/places";
import type { Network } from "../lib/places";
import type { PublicBusiness } from "../lib/types";
import { buttonClass } from "./Button";

const NETWORK_ICON: Record<Network["key"], Icon> = {
  instagram: InstagramLogo,
  facebook: FacebookLogo,
  tiktok: TiktokLogo,
  website: Globe,
};

const CHIP =
  "inline-flex min-h-[44px] items-center gap-2 rounded-box border border-edge bg-paper px-3 py-2 text-sm font-semibold text-text";

/** A new tab is announced, so nobody is surprised to find the page behind them. */
const NEW_TAB = <span className="sr-only"> (se abre en otra pestaña)</span>;

/** The business's own weekday (0 is Monday) right now, to mark today in the hours. */
function todayIn(timeZone: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(new Date());
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name);
}

/** The week, Monday first, with today marked. */
function Hours({ business }: { business: PublicBusiness }) {
  const today = todayIn(business.timezone);
  return (
    <div className="grid gap-3">
      <h3 className="flex items-center gap-2 font-display text-lg font-bold">
        <Clock aria-hidden="true" size={22} />
        Horario de atención
      </h3>
      <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1">
        {business.opening_hours.map((day) => {
          const isToday = day.weekday === today;
          return (
            <div
              key={day.weekday}
              className={`col-span-2 grid grid-cols-subgrid rounded-lg px-2 py-1 ${isToday ? "bg-accent-soft font-bold" : ""}`}
            >
              <dt className="first-letter:uppercase">
                {WEEKDAYS[day.weekday]}
                {isToday && <span className="font-normal"> (hoy)</span>}
              </dt>
              <dd className={`tabular-nums ${day.windows.length ? "" : "text-muted"}`}>
                {/* One window per line, so a time is never split across two. */}
                {windowsText(day)
                  .split(" y ")
                  .map((line) => (
                    <span key={line} className="block whitespace-nowrap">
                      {line}
                    </span>
                  ))}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

const hasHours = (business: PublicBusiness) => (business.opening_hours ?? []).some((day) => day.windows.length > 0);

/** Whether the business has anything to say about its place, so the page knows to show the section. */
export function hasPlaceDetails(business: PublicBusiness): boolean {
  return (
    hasHours(business) ||
    methodNames(business.payment_methods).length > 0 ||
    featuresOf(business.features).length > 0 ||
    rulesOf(business.house_rules).length > 0 ||
    networksOf(business).length > 0 ||
    Boolean(directionsLink(business))
  );
}

/** What the business says about its place: its hours, what it has, how to get there, its rules and where to follow it. */
export function PlaceDetails({ business }: { business: PublicBusiness }) {
  const features = featuresOf(business.features);
  const rules = rulesOf(business.house_rules);
  const networks = networksOf(business);
  const directions = directionsLink(business);

  if (!hasPlaceDetails(business)) return null;

  return (
    <section id="sobre-el-lugar" aria-labelledby="about-place" className="grid scroll-mt-20 gap-6 rounded-box border border-edge bg-surface p-5 shadow-card-sm md:p-6">
      <h2 id="about-place" className="font-display text-2xl font-bold leading-tight">
        Sobre este lugar
      </h2>

      {hasHours(business) && <Hours business={business} />}

      {features.length > 0 && (
        <ul aria-label="Qué tiene" className="flex flex-wrap gap-2">
          {features.map(({ key, label, Icon }) => (
            <li key={key} className={CHIP}>
              <Icon aria-hidden="true" size={20} />
              {label}
            </li>
          ))}
        </ul>
      )}

      {directions && (
        <a href={directions} target="_blank" rel="noreferrer" className={buttonClass("plain", "w-fit")}>
          <NavigationArrow aria-hidden="true" weight="fill" />
          Cómo llegar
          {NEW_TAB}
        </a>
      )}

      {methodNames(business.payment_methods).length > 0 && (
        <div className="grid gap-3">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <Wallet aria-hidden="true" size={22} />
            Formas de pago
          </h3>
          <ul className="flex flex-wrap gap-2">
            {methodNames(business.payment_methods).map((name) => (
              <li key={name} className={CHIP}>
                {name}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">Los datos para pagar te llegan con tu reserva.</p>
        </div>
      )}

      {rules.length > 0 && (
        <div className="grid gap-3">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <ListChecks aria-hidden="true" size={22} />
            Reglas de la casa
          </h3>
          <ul className="grid list-disc gap-1.5 pl-6 marker:text-accent-deep">
            {rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      )}

      {networks.length > 0 && (
        <div className="grid gap-3">
          <h3 className="font-display text-lg font-bold">Síguenos</h3>
          <ul className="flex flex-wrap gap-2">
            {networks.map(({ key, label, url }) => {
              const NetworkIcon = NETWORK_ICON[key];
              return (
                <li key={key}>
                  <a href={url} target="_blank" rel="noreferrer" className={`${CHIP} press shadow-card-sm`}>
                    <NetworkIcon aria-hidden="true" size={20} />
                    {label}
                    {NEW_TAB}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
