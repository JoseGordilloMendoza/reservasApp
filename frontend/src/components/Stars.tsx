import { Star } from "@phosphor-icons/react";

/** Five stars, as many filled as the rating, read as one sentence by a screen reader. */
export function Stars({ rating, size = 18, className = "" }: { rating: number; size?: number; className?: string }) {
  return (
    <span role="img" aria-label={`${rating} de 5 estrellas`} className={`inline-flex items-center gap-0.5 ${className}`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star key={value} aria-hidden="true" size={size} weight={value <= rating ? "fill" : "regular"} />
      ))}
    </span>
  );
}
