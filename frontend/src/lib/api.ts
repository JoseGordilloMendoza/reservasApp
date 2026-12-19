import { bookingPath } from "./bookingRef";
import type { BookingRef } from "./bookingRef";
import type { Account } from "./customerSession";
import type { PushBody } from "./push";
import { ApiError, flattenFieldErrors, request } from "./http";
import type {
  Availability,
  AccountBooking,
  BookingDetails,
  BusinessReviews,
  CreatedBooking,
  NewBooking,
  DirectoryEntry,
  PublicBusiness,
  RentalDay,
  SearchResult,
} from "./types";

// The HTTP core is shared with the business panel; these re-exports keep existing imports working.
export { ApiError, flattenFieldErrors };

export const api = {
  business: (slug: string) => request<PublicBusiness>(`/public/businesses/${slug}/`),

  search: (typed: string) =>
    request<{ results: SearchResult[] }>(`/public/search/?q=${encodeURIComponent(typed)}`),

  directory: () => request<{ results: DirectoryEntry[] }>("/public/directory/"),

  availability: (slug: string, params: { resource: number; service: number; from: string; to: string }) =>
    request<Availability>(
      `/public/businesses/${slug}/availability/?resource=${params.resource}&service=${params.service}` +
        `&date=${params.from}&to_date=${params.to}`,
    ),

  /** One day of a service booked by time (D135): blocks free or taken, and each start with its ends. */
  rentalDay: (slug: string, params: { resource: number; service: number; date: string }) =>
    request<RentalDay>(
      `/public/businesses/${slug}/availability/day/?resource=${params.resource}&service=${params.service}` +
        `&date=${params.date}`,
    ),

  createBooking: (slug: string, booking: NewBooking) =>
    request<CreatedBooking>(`/public/businesses/${slug}/bookings/`, {
      method: "POST",
      body: JSON.stringify(booking),
    }),

  booking: (token: string) => request<BookingDetails>(`/public/bookings/${encodeURIComponent(token)}/`),

  confirmAttendance: (token: string) =>
    request<BookingDetails>(`/public/bookings/${encodeURIComponent(token)}/attendance/`, { method: "POST" }),

  cancelBooking: (token: string) =>
    request<BookingDetails>(`/public/bookings/${encodeURIComponent(token)}/cancel/`, {
      method: "POST",
    }),

  /** A booking and its actions, reached by its link or by the session (D130). */
  bookingAt: (ref: BookingRef) => request<BookingDetails>(bookingPath(ref)),

  confirmAttendanceAt: (ref: BookingRef) =>
    request<BookingDetails>(`${bookingPath(ref)}attendance/`, { method: "POST" }),

  cancelBookingAt: (ref: BookingRef) => request<BookingDetails>(`${bookingPath(ref)}cancel/`, { method: "POST" }),

  /** Tell this device what happens to the booking (D139). */
  savePushAt: (ref: BookingRef, body: PushBody) =>
    request<null>(`${bookingPath(ref)}push/`, { method: "PUT", body: JSON.stringify(body) }),

  /** Signed in, the account already proved who it is: no Google token is needed (D130). */
  writeReviewAt: (ref: BookingRef, review: { google_credential?: string; rating: number; comment: string }) =>
    request<BookingDetails>(`${bookingPath(ref)}review/`, { method: "PUT", body: JSON.stringify(review) }),

  deleteReviewAt: (ref: BookingRef, googleCredential?: string) =>
    request<BookingDetails>(`${bookingPath(ref)}review/`, {
      method: "DELETE",
      body: JSON.stringify(googleCredential ? { google_credential: googleCredential } : {}),
    }),

  signIn: (googleCredential: string) =>
    request<{ token: string; account: Account }>("/public/me/session/", {
      method: "POST",
      body: JSON.stringify({ google_credential: googleCredential }),
    }),

  account: () => request<Account>("/public/me/"),

  updateAccount: (changes: { name?: string; phone?: string }) =>
    request<Account>("/public/me/", { method: "PATCH", body: JSON.stringify(changes) }),

  setFavorites: (slugs: string[]) =>
    request<Account>("/public/me/favorites/", { method: "PUT", body: JSON.stringify({ slugs }) }),

  myBookings: () => request<AccountBooking[]>("/public/me/bookings/"),

  reviews: (slug: string) => request<BusinessReviews>(`/public/businesses/${slug}/reviews/`),

  /** Writes or changes the review of a booking, with a Google token of the account that made it (D123). */
  writeReview: (token: string, review: { google_credential: string; rating: number; comment: string }) =>
    request<BookingDetails>(`/public/bookings/${encodeURIComponent(token)}/review/`, {
      method: "PUT",
      body: JSON.stringify(review),
    }),

  deleteReview: (token: string, googleCredential: string) =>
    request<BookingDetails>(`/public/bookings/${encodeURIComponent(token)}/review/`, {
      method: "DELETE",
      body: JSON.stringify({ google_credential: googleCredential }),
    }),
};
