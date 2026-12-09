import { ArrowLeft, MapPin, Phone, ShareNetwork, Storefront, WhatsappLogo } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { BookingFlow } from "../components/BookingFlow";
import { ContactLinks } from "../components/ContactLinks";
import { FavoriteButton } from "../components/FavoriteButton";
import { OpenNow } from "../components/OpenNow";
import { Picture } from "../components/Picture";
import { PlaceDetails, hasPlaceDetails } from "../components/PlaceDetails";
import { RatingPill, ReviewsSection } from "../components/ReviewsSection";
import { SectionNav } from "../components/SectionNav";
import { Skeleton } from "../components/Skeleton";
import { refreshFavorite } from "../lib/favorites";
import { formatPrice } from "../lib/format";
import { ApiError } from "../lib/api";
import { categoryLabel } from "../lib/categories";
import { useAccent, useBusiness } from "../lib/queries";
import type { PublicBusiness } from "../lib/types";
import { displayPhone, telLink, whatsappLink } from "../lib/whatsapp";
import { NotFoundPage } from "./NotFoundPage";

/** The cheapest price on offer, for the sticker. */
function lowestPrice(business: PublicBusiness): string | null {
  const prices = business.resources
    .flatMap((resource) => resource.services)
    .map((service) => Number(service.reference_price))
    .filter((price) => Number.isFinite(price) && price > 0);
  return prices.length ? formatPrice(String(Math.min(...prices))) : null;
}

const CHIP =
  "inline-flex min-h-[44px] items-center gap-2 rounded-box border border-edge bg-surface px-3 py-2 " +
  "text-sm font-semibold text-text";

/** On a phone a chip becomes a big button: the icon over the word, the whole width of its column. */
const BIG_ON_PHONE = "max-md:min-h-[64px] max-md:w-full max-md:flex-col max-md:justify-center max-md:gap-1 max-md:text-center";

/**
 * Over the cover on a phone (D133): back to the start and share the page, the way apps do. The site's own header
 * gives way on this screen, so these are the way out.
 */
function PhoneTopBar({ business }: { business: PublicBusiness }) {
  const [shared, setShared] = useState("");
  const round = "press grid size-11 place-items-center rounded-full bg-surface/95 text-text shadow-card-sm backdrop-blur";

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
    <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-3 md:hidden">
      <Link to="/" aria-label="Volver al inicio" className={round}>
        <ArrowLeft aria-hidden="true" size={22} />
      </Link>
      <span aria-live="polite" className="sr-only">
        {shared}
      </span>
      <button type="button" onClick={() => void share()} aria-label={`Compartir ${business.name}`} className={round}>
        <ShareNetwork aria-hidden="true" size={22} />
      </button>
    </div>
  );
}

/** Long words need a smaller title or they would be cut in the middle. */
function titleSize(name: string): string {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  if (longest <= 8) return "text-[clamp(2.75rem,14vw,6.25rem)]";
  if (longest <= 11) return "text-[clamp(2.25rem,11vw,5.5rem)]";
  return "text-[clamp(1.9rem,9vw,4.5rem)]";
}

function Poster({ business }: { business: PublicBusiness }) {
  const price = lowestPrice(business);
  const phone = telLink(business.phone);
  const chat = whatsappLink(business.whatsapp, `Hola ${business.name}, quisiera hacer una consulta.`);
  // Its category (D129); "Otros" says nothing about a business, so it gets no label.
  const kind = categoryLabel(business);

  return (
    <motion.header
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 140, damping: 20 }}
      // On a phone (D133) the head runs from edge to edge, like an app; from 768 px it is a card.
      className="relative bg-accent text-on-accent max-md:-mx-4 max-md:pb-2 md:rounded-box md:border md:border-edge md:shadow-card"
    >
      <PhoneTopBar business={business} />

      {/* The cover leads the page, in a strip of its own above the color block: nothing is written over a
          photo, so the contrast of the name and the text never depends on the picture (RN-98). */}
      <Picture
        src={business.cover_url}
        className="block aspect-[16/9] w-full object-cover sm:aspect-[16/7] md:rounded-t-[15px] md:border-b md:border-edge"
      />

      {/* On a phone the color block rises over the photo like a sheet; without a photo it simply starts, leaving
          room for the buttons at the top. */}
      <div className="relative bg-accent max-md:pt-14 max-md:[img+&]:-mt-6 max-md:[img+&]:rounded-t-3xl max-md:[img+&]:pt-0 md:rounded-b-[15px]">
      {/* The logo sits on the edge of the cover, like a profile; without a cover it simply opens the block. */}
      <Picture
        src={business.logo_url}
        className="relative ml-6 mt-6 block size-20 rounded-2xl border-4 border-surface bg-surface object-contain p-1 shadow-card-sm md:ml-10 md:size-24 [img+div>&]:-mt-10 md:[img+div>&]:-mt-12"
      />

      <div className="px-6 pb-14 pt-5 md:px-10 md:pb-14 md:pt-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {kind && (
            <span className="inline-flex min-h-[36px] items-center rounded-full border border-edge bg-surface px-3 py-1 text-xs font-bold uppercase tracking-wide text-text">
              {kind}
            </span>
          )}
          <OpenNow days={business.opening_hours} timeZone={business.timezone} override={business.open_override} />
          <RatingPill business={business} />
        </div>

        <h1 className={`text-balance break-words font-display font-bold leading-[1.1] tracking-[-0.02em] ${titleSize(business.name)}`}>
          {business.name}
        </h1>

        {business.description && (
          <p className="mt-5 max-w-[34ch] text-lg font-medium leading-snug">{business.description}</p>
        )}

      {/* On a phone the ways to reach the business are three big buttons, as in the mockups; wider, chips. */}
      <ul className="mt-6 flex flex-wrap gap-2 max-md:grid max-md:grid-cols-3">
        {business.address && (
          <li className={`${CHIP} max-md:order-last max-md:col-span-3 max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:text-on-accent`}>
            <MapPin aria-hidden="true" className="shrink-0" />
            {business.address}
          </li>
        )}
        {chat && (
          <li>
            <a href={chat} target="_blank" rel="noreferrer" className={`${CHIP} ${BIG_ON_PHONE} press shadow-card-sm`}>
              <WhatsappLogo aria-hidden="true" />
              WhatsApp
            </a>
          </li>
        )}
        {phone && (
          <li>
            <a href={phone} className={`${CHIP} ${BIG_ON_PHONE} press shadow-card-sm`}>
              <Phone aria-hidden="true" />
              <span className="max-md:sr-only">{displayPhone(business.phone)}</span>
              <span aria-hidden="true" className="md:hidden">
                Llamar
              </span>
            </a>
          </li>
        )}
        <li>
          <FavoriteButton business={business} className={`${CHIP} ${BIG_ON_PHONE}`} />
        </li>
      </ul>
      </div>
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
        <Poster business={business} />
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
