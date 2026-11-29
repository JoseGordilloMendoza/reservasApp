// How reviews read on screen (D123).

/** 4.3 -> "4,3", as written in Peru. */
export const formatAverage = (average: number) => average.toFixed(1).replace(".", ",");

/** "1 reseña", "12 reseñas". */
export const reviewCount = (count: number) => (count === 1 ? "1 reseña" : `${count} reseñas`);

/** "noviembre de 2026": only the month, so a review does not tell the exact day someone went. */
export function reviewMonth(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("es-PE", { timeZone, month: "long", year: "numeric" }).format(new Date(iso));
}

/** Words for each number of stars, for the choice and for screen readers. */
export const RATING_WORDS = ["", "Muy malo", "Malo", "Regular", "Bueno", "Excelente"] as const;

/** From how many visible reviews the average is shown (RN-104). The server decides; this only words it. */
export const MIN_FOR_AVERAGE = 3;
