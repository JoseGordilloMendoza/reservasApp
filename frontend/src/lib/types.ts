import type { PaymentMethods } from "./paymentMethods";

// Shapes of the public API (see /api/docs/ on the backend).

export type Accent = "brand" | "tangerine" | "sunflower" | "mint" | "sky" | "rose";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "expired"
  | "no_show";

/** How a service is booked (D135): by appointment, or by time (a rental). */
export type ServiceKind = "fixed" | "rental";

/** A price per hour of a rental on some days, between two times (RN-107). */
export interface RentalRate {
  /** 0 = Monday ... 6 = Sunday. */
  weekdays: number[];
  /** "HH:MM:SS", local time of the business. "00:00:00" as an end means midnight. */
  starts_at: string;
  ends_at: string;
  price_per_hour: string;
}

export interface PublicService {
  id: number;
  name: string;
  /** Missing in answers saved before D135: read it as "fixed". */
  kind?: ServiceKind;
  /** Fixed: the duration. By time: the shortest booking. */
  duration_minutes: number;
  /** By time only: the longest booking and the block it grows by. */
  max_duration_minutes?: number | null;
  block_minutes?: number;
  /** Fixed: the price. By time: the price per hour outside any rate. */
  reference_price: string | null;
  rates?: RentalRate[];
  /** A few words about it, and what it includes (D128). Empty when the business said nothing. */
  description?: string;
  includes?: string[];
  image_url?: string | null;
}

export interface PublicResource {
  id: number;
  name: string;
  services: PublicService[];
}

export interface PublicBusiness {
  name: string;
  slug: string;
  /** The address of each picture, or null when the business has none. */
  logo_url: string | null;
  cover_url: string | null;
  description: string;
  address: string;
  phone: string;
  whatsapp: string;
  accent: Accent;
  /** What the place has, from the fixed list of keys; see lib/features.ts. */
  features: string[];
  /** Cleaned https links, or empty. */
  instagram: string;
  facebook: string;
  tiktok: string;
  website: string;
  /** A Google Maps link to the place; empty means the page searches the address. */
  maps_url: string;
  /** One rule per line. */
  house_rules: string;
  /** How it gets paid (D132). */
  payment_methods?: PaymentMethods;
  business_type: string;
  /** What customers look for it as (D129); missing in answers saved before categories existed. */
  category?: string;
  timezone: string;
  /** "fixed" (by appointment) or "blocks" (flexible 30/60 min multi-block selection). */
  booking_mode?: "fixed" | "blocks";
  block_minutes?: number;
  /** False when the business is suspended or past due: it offers nothing to book. */
  accepting_bookings: boolean;
  resources: PublicResource[];
  /** Seven days, Monday first: when any of its spaces is open. Empty windows mean closed that day. */
  opening_hours: OpeningDay[];
  /** "open" or "closed" when the owner set it by hand for today (D127); null when the weekly hours decide. */
  open_override: OpenOverride | null;
  /** How many reviews, and the average from three on. Missing in answers saved before reviews existed. */
  reviews?: ReviewsSummary;
}

export type OpenOverride = "open" | "closed";

export interface OpeningDay {
  /** 0 is Monday, 6 is Sunday. */
  weekday: number;
  /** Local "HH:MM"; a window that runs until midnight closes at "24:00". */
  windows: { opens: string; closes: string }[];
}

/** One business in the home page search: only what helps someone recognize it. */
export interface SearchResult {
  name: string;
  slug: string;
  logo_url: string | null;
  business_type: string;
  category?: string;
  accent: Accent;
  address: string;
  /** The service it was found by, when its name did not match (D131). */
  matched_service?: string | null;
}

/** One business in the home page showcase: the search result plus a line about it. */
export interface DirectoryEntry extends SearchResult {
  description: string;
  /** The cover of the business, used as the picture of its card; null when it has none. */
  cover_url: string | null;
}

export interface Slot {
  starts_at: string;
  ends_at: string;
}

export interface Availability {
  timezone: string;
  slots: Slot[];
}

/** One day of a rental (RN-109): its blocks, free or taken (never by whom), and what can be booked. */
export interface RentalDay {
  timezone: string;
  block_minutes: number;
  blocks: { starts_at: string; ends_at: string; state: "free" | "taken" | "unavailable"; price?: string | null }[];
  /** Every start that can be booked, each with its ends from the shortest to the longest. */
  starts: { starts_at: string; ends: { ends_at: string; price: string | null }[] }[];
}

export interface SeriesBookingItem {
  code: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  price: string | null;
  status: BookingStatus;
}

export interface BookingDetails {
  /** What to show at the business: six characters, ABC-DEF when written. */
  code: string;
  payment_status: "unpaid" | "deposit" | "paid";
  payment_instructions: string;
  /** Yape, Plin, transfer and cash (D132). Missing in answers saved before they existed. */
  payment_methods?: PaymentMethods;
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  expires_at: string | null;
  business: { name: string; slug: string; address: string; maps_url: string; house_rules: string };
  resource: { id: number; name: string };
  service: { id: number; name: string };
  customer_name: string;
  price: string | null;
  duration_minutes: number;
  total_duration_minutes?: number;
  total_price?: string | null;
  series_bookings?: SeriesBookingItem[];
  can_cancel: boolean;
  cancel_deadline: string;
  /** Whether the customer already said they are coming. */
  attendance_confirmed: boolean;
  /** Whether they can say it now: a confirmed booking, in the day before it starts. */
  can_confirm_attendance: boolean;
  /** Whether a review can be written or changed now: completed, booked with Google, within 30 days (RN-99). */
  can_review?: boolean;
  /** The review of this booking, if there is one. */
  review?: PublicReview | null;
}

export interface CreatedBooking extends BookingDetails {
  manage_token: string;
}

export interface NewBooking {
  /** The ID token Google gave the customer who signed in with it; the server verifies it. */
  google_credential?: string;
  service: number;
  starts_at?: string;
  /** By time only: one of the ends the rental day offers for that start. */
  ends_at?: string;
  /** Multiple blocks/intervals selected in blocks mode. */
  slots?: { starts_at: string; ends_at: string }[];
  customer: { name: string; phone: string; email: string };
  accepted_terms: boolean;
}

/** A review as anyone sees it (D123): first name and initial, never how to reach the person. */
export interface PublicReview {
  id: number;
  rating: number;
  comment: string;
  author_name: string;
  created_at: string;
  /** The public answer of the business; empty when it has none. */
  reply: string;
  replied_at: string | null;
}

export interface ReviewsSummary {
  /** Visible reviews. */
  count: number;
  /** One decimal; null with fewer than three reviews (RN-104). */
  average: number | null;
}

export interface BusinessReviews extends ReviewsSummary {
  results: PublicReview[];
}

/** One booking of the signed-in customer, from any business (D130); it opens by its id. */
export interface AccountBooking {
  id: number;
  code: string;
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  business: { name: string; slug: string; address: string; maps_url: string; house_rules: string };
  service: { id: number; name: string };
  resource: { id: number; name: string };
  timezone: string;
}
