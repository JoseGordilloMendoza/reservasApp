import { ApiError, flattenFieldErrors, request } from "./http";
import type {
  Availability,
  BookingDetails,
  BusinessReviews,
  CreatedBooking,
  NewBooking,
  DirectoryEntry,
  PublicBusiness,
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
