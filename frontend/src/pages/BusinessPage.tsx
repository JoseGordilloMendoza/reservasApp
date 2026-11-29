import { MapPin, Phone, Storefront, WhatsappLogo } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect } from "react";
import { useParams } from "react-router-dom";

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
import { KIND_LABEL } from "../lib/kinds";
import type { BusinessKind } from "../lib/platformTypes";
import { ApiError } from "../lib/api";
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
  // "General" says nothing about a business, so only a real kind gets its label.
  const kind = business.business_type in KIND_LABEL && business.business_type !== "generic"
    ? KIND_LABEL[business.business_type as BusinessKind]
    : null;

  return (
    <motion.header
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 140, damping: 20 }}
      className="relative rounded-box border border-edge bg-accent text-on-accent shadow-card"
    >
      {/* The cover leads the page, in a strip of its own above the color block: nothing is written over a
          photo, so the contrast of the name and the text never depends on the picture (RN-98). */}
      <Picture
        src={business.cover_url}
        className="block aspect-[16/9] w-full rounded-t-[15px] border-b border-edge object-cover sm:aspect-[16/7]"
      />
      {/* The logo sits on the edge of the cover, like a profile; without a cover it simply opens the block. */}
      <Picture
        src={business.logo_url}
        className="relative ml-6 mt-6 block size-20 rounded-2xl border-4 border-surface bg-surface object-contain p-1 shadow-card-sm md:ml-10 md:size-24 [img+&]:-mt-10 md:[img+&]:-mt-12"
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

      <ul className="mt-6 flex flex-wrap gap-2">
        {business.address && (
          <li className={CHIP}>
            <MapPin aria-hidden="true" />
            {business.address}
          </li>
        )}
        {phone && (
          <li>
            <a href={phone} className={`${CHIP} press shadow-card-sm`}>
              <Phone aria-hidden="true" />
              {displayPhone(business.phone)}
            </a>
          </li>
        )}
        {chat && (
          <li>
            <a href={chat} target="_blank" rel="noreferrer" className={`${CHIP} press shadow-card-sm`}>
              <WhatsappLogo aria-hidden="true" />
              WhatsApp
            </a>
          </li>
        )}
        <li>
          <FavoriteButton business={business} className={CHIP} />
        </li>
      </ul>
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
    <div className="grid grid-cols-1 gap-8 md:grid-cols-12" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-[320px] md:col-span-7" />
      <Skeleton className="h-[420px] md:col-span-5" />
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
    <div className="flex flex-col gap-8 pt-4 md:grid md:grid-cols-12 md:grid-rows-[auto_1fr] md:items-start md:gap-x-8 md:gap-y-10">
      <div className="min-w-0 md:col-span-7">
        <Poster business={business} />
      </div>
      {/* On a phone the sections are one under the other: tabs jump between them. On a desk they are in view. */}
      <SectionNav
        className="-my-2 md:hidden"
        sections={[
          { id: "reservar", label: business.accepting_bookings ? "Reservar" : "Reservas" },
          ...(hasPlaceDetails(business) ? [{ id: "sobre-el-lugar", label: "El lugar" }] : []),
          { id: "resenas", label: "Reseñas" },
        ]}
      />
      <motion.div
        id="reservar"
        className="min-w-0 scroll-mt-20 md:col-span-5 md:row-span-2"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 140, damping: 20, delay: 0.08 }}
      >
        {business.accepting_bookings ? <BookingFlow business={business} /> : <NotAccepting business={business} />}
      </motion.div>
      {/* After the booking on a phone, so the way to book stays near the top; under the poster on a desk. */}
      <div className="grid min-w-0 gap-8 md:col-span-7">
        <PlaceDetails business={business} />
        <ReviewsSection business={business} />
      </div>
    </div>
  );
}
