import { ArrowLeft, MapPin, Phone, ShareNetwork, Storefront, WhatsappLogo } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { BookingFlow } from "../components/BookingFlow";
import { ContactLinks } from "../components/ContactLinks";
import { FavoriteButton } from "../components/FavoriteButton";
import { HowToBookButton } from "../components/HowToBook";
import { OpenNow } from "../components/OpenNow";
import { Picture } from "../components/Picture";
import { PlaceDetails, hasPlaceDetails } from "../components/PlaceDetails";
import { RatingPill, ReviewsSection } from "../components/ReviewsSection";
import { SectionNav } from "../components/SectionNav";
import { Skeleton } from "../components/Skeleton";
import { refreshFavorite } from "../lib/favorites";
import { dateKey, todayKey } from "../lib/dates";
import { formatPrice } from "../lib/format";
import { ApiError } from "../lib/api";
import { CATEGORY_LOOK, categoryLabel, categoryOf } from "../lib/categories";
import { useAccent, useBusiness } from "../lib/queries";
import { isRental } from "../lib/rental";
import type { PublicBusiness } from "../lib/types";
import { displayPhone, telLink, whatsappLink } from "../lib/whatsapp";
import { NotFoundPage } from "./NotFoundPage";

/** The cheapest price on offer, for the sticker. With something by time, a price per hour and one per visit do not compare. */
function lowestPrice(business: PublicBusiness): string | null {
  const services = business.resources.flatMap((resource) => resource.services);
  if (services.some(isRental)) return null;
  const prices = services
    .map((service) => Number(service.reference_price))
    .filter((price) => Number.isFinite(price) && price > 0);
  return prices.length ? formatPrice(String(Math.min(...prices))) : null;
}

const CHIP =
  "inline-flex min-h-[44px] items-center gap-2 rounded-box border border-edge bg-paper px-3 py-2 " +
  "text-sm font-semibold text-text";

/** Top bar over the hero image: back button on mobile, Save (Favorite) + Share together on all screens. */
function HeaderTopBar({ business }: { business: PublicBusiness }) {
  const [shared, setShared] = useState("");
  const pill =
    "press inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-edge bg-surface/95 px-3 py-1.5 text-sm font-semibold text-text shadow-card-sm backdrop-blur";
  const round = "press grid size-10 place-items-center rounded-full border border-edge bg-surface/95 text-text shadow-card-sm backdrop-blur";

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: business.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShared("Link copiado");
    } catch {
      // Closing the share sheet is not an error.
    }
  }

  return (
    <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-3 md:justify-end">
      <Link to="/" aria-label="Volver al inicio" className={`${round} md:hidden`}>
        <ArrowLeft aria-hidden="true" size={20} />
      </Link>
      <span aria-live="polite" className="sr-only">
        {shared}
      </span>
      <div className="flex items-center gap-2">
        {/* On a phone this page has no header, so the steps of a booking are offered here (D148). */}
        <HowToBookButton className={`${round} md:hidden`} />
        <FavoriteButton business={business} className={pill} />
        <button type="button" onClick={() => void share()} aria-label={`Compartir ${business.name}`} className={pill}>
          <ShareNetwork aria-hidden="true" size={18} />
          <span>Compartir</span>
        </button>
      </div>
    </div>
  );
}

function Poster({ business, updatedAt }: { business: PublicBusiness; updatedAt: number }) {
  // "Closed today" lasts only that day: in an answer saved on another day it says nothing about today.
  const override =
    dateKey(new Date(updatedAt), business.timezone) === todayKey(business.timezone) ? business.open_override : null;
  const price = lowestPrice(business);
  const phone = telLink(business.phone);
  const chat = whatsappLink(business.whatsapp, `Hola ${business.name}, quisiera hacer una consulta.`);
  const kind = categoryLabel(business);
  const KindIcon = CATEGORY_LOOK[categoryOf(business)].icon;

  return (
    <motion.header
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 140, damping: 20 }}
      className="relative overflow-visible rounded-box border border-edge bg-surface text-text shadow-card max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:border-t-0"
    >
      <HeaderTopBar business={business} />

      {/* Hero Image: panoramic cover at the top, or a clean accent strip when there is no cover photo. */}
      {business.cover_url ? (
        <Picture
          src={business.cover_url}
          className="block aspect-[2/1] max-h-56 w-full object-cover md:rounded-t-[15px]"
        />
      ) : (
        <div aria-hidden="true" className="h-28 w-full bg-accent-soft md:h-32 md:rounded-t-[15px]" />
      )}

      {/* Card body overlapping slightly on mobile like a sheet, with the circular logo straddling the boundary. */}
      <div className={`relative -mt-4 rounded-t-3xl bg-surface px-5 pt-0 md:mt-0 md:rounded-b-[15px] md:px-8 ${price ? "pb-12" : "pb-6 md:pb-8"}`}>
        {/* The logo sits on the line between the cover and the card, with the name beside it. */}
        <div className="flex items-start gap-4">
          {business.logo_url && (
            <Picture
              src={business.logo_url}
              className="relative z-10 -mt-10 block size-20 shrink-0 rounded-full border-4 border-surface bg-surface object-cover shadow-card-sm md:-mt-12 md:size-24"
            />
          )}
          <h1 className={`min-w-0 text-balance break-words font-display text-2xl font-bold leading-tight tracking-[-0.02em] sm:text-3xl ${business.logo_url ? "pt-2" : "pt-5 md:pt-6"}`}>
            {business.name}
          </h1>
        </div>

        <div className="mt-3 grid gap-1.5">
          <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
            {kind && (
              <span className="inline-flex min-h-[32px] items-center gap-1.5 text-sm font-semibold text-text">
                <KindIcon aria-hidden="true" size={18} weight="bold" />
                {kind}
              </span>
            )}
            <RatingPill business={business} />
          </div>

          {business.address && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
              <MapPin aria-hidden="true" size={16} className="shrink-0" />
              <span>{business.address}</span>
            </p>
          )}

          <OpenNow
            days={business.opening_hours}
            timeZone={business.timezone}
            override={override}
            variant="inline"
            className="mt-0.5"
          />
        </div>

        {business.description && (
          <p className="mt-4 max-w-[52ch] text-base leading-snug text-text">{business.description}</p>
        )}

        {(chat || phone) && (
          <ul className="mt-5 flex flex-wrap gap-2.5">
            {chat && (
              <li>
                <a href={chat} target="_blank" rel="noreferrer" className={`${CHIP} press shadow-card-sm`}>
                  <WhatsappLogo aria-hidden="true" />
                  WhatsApp
                </a>
              </li>
            )}
            {phone && (
              <li>
                <a href={phone} className={`${CHIP} press shadow-card-sm`}>
                  <Phone aria-hidden="true" />
                  <span>{displayPhone(business.phone)}</span>
                </a>
              </li>
            )}
          </ul>
        )}
      </div>

      {price && (
        <div
          className="absolute -bottom-5 right-5 rotate-[5deg] rounded-box border border-edge bg-surface px-3 py-2 text-center text-text shadow-card-sm md:right-8"
        >
          <span className="block text-[11px] font-bold uppercase leading-none tracking-wider">Desde</span>
          <span className="font-mono text-2xl font-bold leading-tight">{price}</span>
        </div>
      )}
    </motion.header>
  );
}

function PageSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-[320px] lg:col-span-7" />
      <Skeleton className="h-[420px] lg:col-span-5" />
    </div>
  );
}

/** Shown instead of the booking flow when the business is suspended or past due (D78). */
function NotAccepting({ business }: { business: PublicBusiness }) {
  const phone = business.whatsapp || business.phone;
  return (
    <section
      role="status"
      className="grid gap-4 rounded-box border border-dashed border-edge bg-surface p-6 text-text"
    >
      <Storefront aria-hidden="true" size={36} />
      <h2 className="font-display text-3xl font-bold leading-tight">No está recibiendo reservas por ahora</h2>
      <p className="text-muted">
        {business.name} no tiene horarios disponibles en este momento. Las reservas que ya hiciste se conservan: las
        encuentras en Mis reservas.
      </p>
      {phone && <ContactLinks phone={phone} message={`Hola ${business.name}, quería hacer una reserva.`} />}
    </section>
  );
}

export function BusinessPage() {
  const { slug = "" } = useParams();
  const query = useBusiness(slug);
  useAccent(query.data?.accent);

  // A saved business is kept as the business is now: renamed, recolored, moved.
  const loaded = query.data;
  useEffect(() => {
    if (loaded) {
      refreshFavorite({
        slug: loaded.slug,
        name: loaded.name,
        accent: loaded.accent,
        kind: loaded.business_type,
        address: loaded.address,
        logo: loaded.logo_url,
      });
    }
  }, [loaded]);

  if (query.isPending) return <PageSkeleton />;

  if (query.isError) {
    const { error } = query;
    if (error instanceof ApiError && error.status === 404) {
      return <NotFoundPage title="No encontramos ese negocio" hint="Revisa que el link esté completo." />;
    }
    return <NotFoundPage title="No pudimos cargar la página" hint={error instanceof Error ? error.message : undefined} />;
  }

  const business = query.data;

  return (
    // A column on a phone (a flex column, so the tabs can stay stuck while the whole page scrolls), a grid on a desk.
    <div className="flex flex-col gap-8 md:pt-4 lg:grid lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-10">
      <div className="min-w-0 lg:col-span-7">
        <Poster business={business} updatedAt={query.dataUpdatedAt} />
      </div>
      {/* On a phone the sections are one under the other: tabs jump between them. On a desk they are in view. */}
      <SectionNav
        className="-my-2 lg:hidden"
        sections={[
          { id: "reservar", label: business.accepting_bookings ? "Reservar" : "Reservas" },
          ...(hasPlaceDetails(business) ? [{ id: "sobre-el-lugar", label: "El lugar" }] : []),
          { id: "resenas", label: "Reseñas" },
        ]}
      />
      <motion.div
        id="reservar"
        className="min-w-0 scroll-mt-20 lg:col-span-5 lg:row-span-2"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 140, damping: 20, delay: 0.08 }}
      >
        {business.accepting_bookings ? <BookingFlow business={business} /> : <NotAccepting business={business} />}
      </motion.div>
      {/* After the booking on a phone, so the way to book stays near the top; under the poster on a desk. */}
      <div className="grid min-w-0 gap-8 lg:col-span-7">
        <PlaceDetails business={business} />
        <ReviewsSection business={business} />
      </div>
    </div>
  );
}
