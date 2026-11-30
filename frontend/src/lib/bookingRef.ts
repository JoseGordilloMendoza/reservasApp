// A booking is reached in one of two ways: by the secret link of its ticket, or by its id with the customer's
// session (D130). Screens hold one of these and the calls go to the right address.

export type BookingRef = { kind: "link"; token: string } | { kind: "account"; id: number };

export const linkRef = (token: string): BookingRef => ({ kind: "link", token });
export const accountRef = (id: number): BookingRef => ({ kind: "account", id });

export const bookingPath = (ref: BookingRef) =>
  ref.kind === "link" ? `/public/bookings/${encodeURIComponent(ref.token)}/` : `/public/me/bookings/${ref.id}/`;

/** The cache key of a booking; by link it stays the one it always was. */
export const bookingKey = (ref: BookingRef) => ["booking", ref.kind === "link" ? ref.token : `cuenta-${ref.id}`];
