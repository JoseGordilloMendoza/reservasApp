import { ChatCircleText, Star } from "@phosphor-icons/react";

import { useBusinessReviews } from "../lib/queries";
import { MIN_FOR_AVERAGE, formatAverage, reviewCount, reviewMonth } from "../lib/reviews";
import type { PublicBusiness } from "../lib/types";
import { Skeleton } from "./Skeleton";
import { Stars } from "./Stars";

/** "★ 4,3 · 12 reseñas" for the head of the page; nothing until there are three (RN-104). */
export function RatingPill({ business }: { business: PublicBusiness }) {
  const summary = business.reviews;
  if (!summary || summary.average === null) return null;
  return (
    <a
      href="#resenas"
      className="press inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1 text-sm text-text"
    >
      <Star aria-hidden="true" weight="fill" />
      <span className="font-bold">{formatAverage(summary.average)}</span>
      <span className="sr-only">de 5 estrellas,</span>
      <span aria-hidden="true">·</span>
      {reviewCount(summary.count)}
    </a>
  );
}

/** What people who went say, under the place (D123). Only reviews of real, completed visits made with Google. */
export function ReviewsSection({ business }: { business: PublicBusiness }) {
  const reviews = useBusinessReviews(business.slug);

  return (
    <section id="resenas" aria-labelledby="reviews-title" className="grid scroll-mt-20 gap-5 rounded-box border border-edge bg-surface p-5 shadow-card-sm md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="reviews-title" className="font-display text-2xl font-bold leading-tight">
          Reseñas
        </h2>
        {reviews.data?.average != null && (
          <p className="flex items-center gap-2">
            <span className="font-display text-3xl font-bold leading-none">{formatAverage(reviews.data.average)}</span>
            <span className="grid text-sm">
              <Stars rating={Math.round(reviews.data.average)} size={16} />
              <span className="text-muted">{reviewCount(reviews.data.count)}</span>
            </span>
          </p>
        )}
      </div>

      {reviews.isPending && <Skeleton className="h-24" />}
      {reviews.isError && <p className="text-muted">No pudimos cargar las reseñas ahora.</p>}

      {reviews.isSuccess && reviews.data.count === 0 && (
        <div className="grid gap-1 rounded-box border border-dashed border-edge p-4">
          <p className="flex items-center gap-2 font-display text-lg font-bold">
            <ChatCircleText aria-hidden="true" />
            Aún sin reseñas
          </p>
          <p className="text-sm text-muted">
            Solo pueden dejar una reseña quienes reservaron entrando con Google y ya fueron.
          </p>
        </div>
      )}

      {reviews.isSuccess && reviews.data.count > 0 && (
        <>
          {reviews.data.average === null && (
            <p className="text-sm text-muted">El promedio aparece cuando hay {MIN_FOR_AVERAGE} reseñas o más.</p>
          )}
          <ul className="grid gap-4">
            {reviews.data.results.map((review) => (
              <li key={review.id} className="grid gap-2 border-t border-edge pt-4 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display font-bold">{review.author_name}</p>
                  <p className="text-sm text-muted first-letter:uppercase">{reviewMonth(review.created_at, business.timezone)}</p>
                </div>
                <Stars rating={review.rating} />
                {review.comment && <p className="whitespace-pre-line">{review.comment}</p>}
                {review.reply && (
                  <div className="ml-3 rounded-box border-l-4 border-line bg-paper px-3 py-2 text-sm">
                    <p className="font-display font-bold">Respuesta de {business.name}</p>
                    <p className="mt-0.5 whitespace-pre-line">{review.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
