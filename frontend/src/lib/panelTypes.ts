// Shapes of the business panel API (see /api/docs/ on the backend).
import type { Accent, BookingStatus, OpenOverride, RentalRate, ServiceKind } from "./types";
import type { PaymentMethods } from "./paymentMethods";

export type Role = "owner" | "staff";

export interface Membership {
  business: { name: string; slug: string; status: "active" | "suspended" };
  role: Role;
}

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  is_platform_admin: boolean;
  /** True while the password is a temporary one handed over by the team. */
  must_change_password: boolean;
  memberships: Membership[];
}

export interface Session {
  access: string;
  refresh: string;
  user: SessionUser;
}

export interface SubscriptionNotice {
  state: "active" | "grace" | "expired";
  /** Last covered day, "YYYY-MM-DD". */
  valid_until: string;
  /** Last day the business keeps working after the subscription ended. */
  grace_ends_on: string;
  /** Days until valid_until; negative once it passed. */
  days_left: number;
}

/** The two pictures of a business page. */
export type ImageKind = "logo" | "cover";

export interface PanelBusiness {
  name: string;
  slug: string;
  /** The address of each picture, or null when there is none. */
  logo_url: string | null;
  cover_url: string | null;
  /** "open" or "closed" when set by hand for today (D127); null when the weekly hours decide. */
  open_override: OpenOverride | null;
  description: string;
  address: string;
  phone: string;
  whatsapp: string;
  accent: Accent;
  /** Whether the home page search may show this business. */
  listed: boolean;
  /** How a customer pays this business; it goes on their booking. */
  payment_instructions: string;
  payment_methods?: PaymentMethods;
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
  business_type: string;
  /** What customers look for it as (D129). */
  category?: string;
  timezone: string;
  status: "active" | "suspended";
  /** Null when the business has no subscription, which never expires. */
  subscription: SubscriptionNotice | null;
  /** Set only while the platform team is inside this business for support. */
  support: { session: number; reason: string; expires_at: string; user: string } | null;
  settings: Record<string, number | string>;
  suggested_service_duration_minutes: number;
  /** How a new service starts in the form: "rental" for the rubros canchas and salas (RN-105). Missing before D135. */
  suggested_service_kind?: ServiceKind;
  role: Role;
}

export interface PanelCustomer {
  id: number;
  name: string;
  phone: string;
  email: string;
  is_blocked: boolean;
}

/** A customer as the customer list shows it. */
export interface CustomerSummary extends PanelCustomer {
  created_at: string;
  bookings_count: number;
  last_booking_at: string | null;
}

export interface CustomerBooking {
  id: number;
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  resource: { id: number; name: string };
  service: { id: number; name: string };
}

export interface CustomerDetail extends CustomerSummary {
  bookings: CustomerBooking[];
}

export interface CustomerFilters {
  q?: string;
  /** Only blocked (true) or only allowed (false) customers. */
  blocked?: boolean;
}

/** How far a business can trust who booked: proved who they are with Google, attended before, a stranger, or with faults. */
export type TrustLevel = "verified" | "known" | "new" | "flagged";

export interface CustomerTrust {
  level: TrustLevel;
  /** Bookings of this customer that were attended in this business. */
  completed: number;
  /** Bookings of this customer they did not show up for in this business. */
  no_shows: number;
}

export type PaymentStatus = "unpaid" | "deposit" | "paid";
export type PaymentMethod = "yape" | "plin" | "transfer" | "cash" | "other";

export interface PanelBooking {
  id: number;
  /** What the customer shows at the business: six characters, ABC-DEF when written. */
  code: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  amount_paid: string;
  payment_method: PaymentMethod | "";
  /** What is still owed; null when the service has no price. */
  balance: string | null;
  arrived_at: string | null;
  /** When the customer said, from their ticket, that they are coming. */
  customer_confirmed_at: string | null;
  internal_note: string;
  /** What the customer told the business when booking; missing in data from before D144. */
  customer_note?: string;
  starts_at: string;
  ends_at: string;
  expires_at: string | null;
  source: "customer" | "business";
  resource: { id: number; name: string };
  service: { id: number; name: string };
  customer: PanelCustomer;
  customer_trust: CustomerTrust;
  price: string | null;
  duration_minutes: number;
  /** The weekly deal it is part of (D141), and whether that one is paid by the month. Missing before it existed. */
  series?: string | null;
  paid_by_month?: boolean;
  created_at: string;
}

/** A regular customer: the same time every week, as agreed with the business (D141). */
export interface Series {
  id: string;
  customer: PanelCustomer;
  service: { id: number; name: string };
  resource: { id: number; name: string };
  /** 0 = Monday ... 6 = Sunday. */
  weekdays: number[];
  /** "HH:MM:SS"; an end at or before the start is the next day. */
  start_time: string;
  end_time: string;
  starts_on: string;
  ends_on: string;
  billing: SeriesBilling;
  /** For each date (null: the usual price) or for each month. */
  price: string | null;
  remaining: number;
  next_at: string | null;
  owed: string;
  /** Few dates left, and the owner has not said no to renewing. */
  ending_soon: boolean;
}

export type SeriesBilling = "each" | "month";

export interface SeriesMonth {
  /** The first day of the month. */
  month: string;
  dates: number;
  amount_paid: string;
  method: PaymentMethod | "";
  /** They agreed on less for this month: nothing else is owed. */
  settled: boolean;
  balance: string;
}

export interface SeriesDetail extends Series {
  months: SeriesMonth[];
  bookings: PanelBooking[];
}

export interface SeriesPlan {
  service: number;
  weekdays: number[];
  start_time: string;
  end_time: string;
  starts_on: string;
  ends_on: string;
}

export interface SeriesDate {
  date: string;
  starts_at: string;
  ends_at: string;
  state: "free" | "taken" | "blocked";
  price: string | null;
}

export interface NewSeries extends SeriesPlan {
  customer: { name: string; phone: string; email: string };
  billing: SeriesBilling;
  price: string | null;
  /** Dates left out; every taken one must be here. */
  skip: string[];
}

export interface BookingEvent {
  from_status: BookingStatus | "";
  to_status: BookingStatus;
  actor: "customer" | "business" | "system";
  /** The time it had, when this is the business moving it (D144). */
  moved_from?: string | null;
  created_at: string;
}

export interface PanelBookingDetail extends PanelBooking {
  events: BookingEvent[];
}

export interface PanelCreatedBooking extends PanelBookingDetail {
  manage_token: string;
}

export interface PanelService {
  id: number;
  resource: { id: number; name: string };
  name: string;
  /** Missing in data saved before D135: read it as "fixed". */
  kind?: ServiceKind;
  /** Fixed: the duration. By time: the shortest booking. */
  duration_minutes: number;
  /** By time only: the longest booking, the block it grows by and the rates (RN-106, RN-107). */
  max_duration_minutes?: number | null;
  block_minutes?: number;
  rates?: RentalRate[];
  /** Fixed: the price. By time: the price per hour outside any rate. */
  reference_price: string | null;
  is_active: boolean;
  /** A few words for the customer (D128). Missing in data saved before it existed. */
  description?: string;
  /** What it includes, one item per line. */
  includes?: string;
  image_url?: string | null;
}

export interface PanelResource {
  id: number;
  name: string;
  is_active: boolean;
  position: number;
  /** Whether it has a weekly schedule; unknown (missing) is not treated as "no". */
  has_hours?: boolean;
}

export interface PanelBlock {
  id: number;
  /** Null when the whole business is closed. */
  resource: { id: number; name: string } | null;
  starts_at: string;
  ends_at: string;
  reason: string;
}

export interface ConflictingBooking {
  id: number;
  status: BookingStatus;
  starts_at: string;
  ends_at: string;
  resource: { id: number; name: string };
  customer_name: string;
}

export interface CreatedBlock extends PanelBlock {
  conflicting_bookings: ConflictingBooking[];
}

export interface NewBlock {
  resource: number | null;
  starts_at: string;
  ends_at: string;
  reason: string;
}

export interface BusinessChanges {
  name?: string;
  category?: string;
  description?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  accent?: Accent;
  listed?: boolean;
  payment_instructions?: string;
  payment_methods?: PaymentMethods;
  features?: string[];
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  website?: string;
  maps_url?: string;
  house_rules?: string;
  /** Only the options to change; the server keeps the rest. */
  settings?: Record<string, number | string>;
}

export interface ScheduleRule {
  /** 0 = Monday ... 6 = Sunday. */
  weekday: number;
  /** "HH:MM" or "HH:MM:SS", local time of the business. "00:00" as an end means midnight. */
  start_time: string;
  end_time: string;
}

export interface ServiceInput {
  /** Needed to create; a service cannot move to another resource. */
  resource_id?: number;
  /** Only when creating: other spaces that get the same service, each its own (D143). */
  also_in?: number[];
  name?: string;
  /** Without it a new service is by appointment; the form suggests "rental" for canchas and salas (RN-105). */
  kind?: ServiceKind;
  duration_minutes?: number;
  max_duration_minutes?: number | null;
  block_minutes?: 30 | 60;
  /** Sending it replaces all the rates; "HH:MM" times are accepted. */
  rates?: RentalRate[];
  reference_price?: string | null;
  is_active?: boolean;
  description?: string;
  /** One item per line. */
  includes?: string;
}

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type BookingAction = "confirm" | "reject" | "dismiss" | "cancel" | "complete" | "no-show";

/** What the owner writes down about a booking; only what is sent changes. */
export interface BookingRecordChanges {
  payment_status?: PaymentStatus;
  amount_paid?: string;
  payment_method?: PaymentMethod | "";
  internal_note?: string;
  arrived?: boolean;
}

export interface BookingFilters {
  /** Only what still stands or was attended and is not fully paid. */
  balance?: boolean;
  status?: BookingStatus[];
  dateFrom?: string;
  dateTo?: string;
  q?: string;
  ordering?: "starts_at" | "-starts_at";
}

export interface BookingMove {
  starts_at: string;
  ends_at: string;
  service: number;
  keep_price: boolean;
}

export interface NewPanelBooking {
  service: number;
  starts_at: string;
  /** By time only: any end after the start (RN-111). */
  ends_at?: string;
  customer: { name: string; phone: string; email: string };
}

/** A review of the business (D123), with the booking it is about and whether the team or the owner hid it. */
export interface PanelReview {
  id: number;
  rating: number;
  comment: string;
  author_name: string;
  created_at: string;
  reply: string;
  replied_at: string | null;
  /** Hidden by the MiReserva team: it stays hidden whatever the owner does. */
  hidden: boolean;
  /** Hidden by the owner from their page (D149); they can show it again. */
  hidden_by_business: boolean;
  booking: { id: number; code: string; service: string; starts_at: string };
}
