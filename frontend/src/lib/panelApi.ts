import { ApiError, request } from "./http";
import type { PushBody } from "./push";
import type {
  BookingAction,
  BookingMove,
  NewSeries,
  PaymentMethod,
  Series,
  SeriesDate,
  SeriesDetail,
  SeriesPlan,
  PanelReview,
  BookingFilters,
  BookingRecordChanges,
  BusinessChanges,
  CustomerDetail,
  CustomerFilters,
  CustomerSummary,
  CreatedBlock,
  NewBlock,
  PanelBlock,
  PanelResource,
  ScheduleRule,
  ServiceInput,
  NewPanelBooking,
  Page,
  PanelBooking,
  PanelBookingDetail,
  ImageKind,
  PanelBusiness,
  PanelCreatedBooking,
  PanelService,
  Session,
  SessionUser,
} from "./panelTypes";
import { getAccessToken, getBusinessSlug, refreshAccess } from "./session";

const SIGNED_OUT = "Tu sesión terminó. Entra otra vez.";

/**
 * A call that needs the owner's token. If the token is missing or expired it is renewed once and
 * the call is repeated; if that fails too the session is over and the error says so.
 */
export async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
  const attempt = (token: string) => {
    const business = getBusinessSlug();
    return request<T>(path, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`,
        ...(business ? { "X-Business": business } : {}),
      },
    });
  };

  const token = getAccessToken() ?? (await refreshAccess());
  if (!token) throw new ApiError(401, "not_signed_in", SIGNED_OUT);

  try {
    return await attempt(token);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const fresh = await refreshAccess();
    if (!fresh) throw new ApiError(401, "not_signed_in", SIGNED_OUT);
    return attempt(fresh);
  }
}

function bookingQuery(filters: BookingFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.status?.length) params.set("status", filters.status.join(","));
  if (filters.dateFrom) params.set("date_from", filters.dateFrom);
  if (filters.dateTo) params.set("date_to", filters.dateTo);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.balance) params.set("balance", "true");
  if (filters.ordering) params.set("ordering", filters.ordering);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `?${query}` : "";
}

function customerQuery(filters: CustomerFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.blocked !== undefined) params.set("blocked", String(filters.blocked));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const panelApi = {
  // Signing in does not need a token yet.
  login: (email: string, password: string) =>
    request<Session>("/auth/login/", { method: "POST", body: JSON.stringify({ email, password }) }),

  loginWithGoogle: (credential: string) =>
    request<Session>("/auth/google/", { method: "POST", body: JSON.stringify({ credential }) }),

  // Recovering a password happens before signing in, so neither call needs a token.
  requestPasswordReset: (email: string) =>
    request<{ detail: string }>("/auth/password-reset/", { method: "POST", body: JSON.stringify({ email }) }),

  resetPassword: (uid: string, token: string, password: string) =>
    request<{ detail: string }>("/auth/password-reset/confirm/", {
      method: "POST",
      body: JSON.stringify({ uid, token, password }),
    }),

  me: () => authed<SessionUser>("/auth/me/"),

  changePassword: (currentPassword: string, newPassword: string) =>
    authed<Session>("/auth/change-password/", {
      method: "POST",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  logout: (refresh: string) =>
    request<unknown>("/auth/logout/", { method: "POST", body: JSON.stringify({ refresh }) }),

  business: () => authed<PanelBusiness>("/panel/business/"),

  bookings: (filters: BookingFilters = {}, page = 1) =>
    authed<Page<PanelBooking>>(`/panel/bookings/${bookingQuery(filters, page)}`),

  booking: (id: number) => authed<PanelBookingDetail>(`/panel/bookings/${id}/`),

  record: (id: number, changes: BookingRecordChanges) =>
    authed<PanelBookingDetail>(`/panel/bookings/${id}/`, { method: "PATCH", body: JSON.stringify(changes) }),

  act: (id: number, action: BookingAction) =>
    authed<PanelBookingDetail>(`/panel/bookings/${id}/${action}/`, { method: "POST" }),

  move: (id: number, move: BookingMove) =>
    authed<PanelBookingDetail>(`/panel/bookings/${id}/move/`, { method: "POST", body: JSON.stringify(move) }),

  createBooking: (booking: NewPanelBooking) =>
    authed<PanelCreatedBooking>("/panel/bookings/", { method: "POST", body: JSON.stringify(booking) }),

  customers: (filters: CustomerFilters = {}, page = 1) =>
    authed<Page<CustomerSummary>>(`/panel/customers/${customerQuery(filters, page)}`),

  customer: (id: number) => authed<CustomerDetail>(`/panel/customers/${id}/`),

  updateCustomer: (id: number, changes: { name?: string; email?: string; is_blocked?: boolean }) =>
    authed<CustomerDetail>(`/panel/customers/${id}/`, { method: "PATCH", body: JSON.stringify(changes) }),

  updateBusiness: (changes: BusinessChanges) =>
    authed<PanelBusiness>("/panel/business/", { method: "PATCH", body: JSON.stringify(changes) }),

  /** Upload or replace the logo or the cover. The server reduces it and drops what the camera wrote. */
  uploadImage: (kind: ImageKind, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return authed<PanelBusiness>(`/panel/business/${kind}/`, { method: "PUT", body });
  },

  reviews: (page = 1) => authed<Page<PanelReview>>(`/panel/reviews/?page=${page}`),

  /** One public answer per review (RN-102); empty removes it. */
  setReviewHidden: (id: number, hidden: boolean) =>
    authed<PanelReview>(`/panel/reviews/${id}/visibility/`, { method: "PUT", body: JSON.stringify({ hidden }) }),

  replyToReview: (id: number, reply: string) =>
    authed<PanelReview>(`/panel/reviews/${id}/reply/`, { method: "PUT", body: JSON.stringify({ reply }) }),

  removeImage: (kind: ImageKind) => authed<PanelBusiness>(`/panel/business/${kind}/`, { method: "DELETE" }),

  /** "auto" follows the weekly hours; "open" or "closed" holds until the day ends (D127). */
  setOpenNow: (mode: "auto" | "open" | "closed") =>
    authed<PanelBusiness>("/panel/business/open-now/", { method: "PUT", body: JSON.stringify({ mode }) }),

  createResource: (name: string) =>
    authed<PanelResource>("/panel/resources/", { method: "POST", body: JSON.stringify({ name }) }),

  updateResource: (id: number, changes: { name?: string; is_active?: boolean }) =>
    authed<PanelResource>(`/panel/resources/${id}/`, { method: "PATCH", body: JSON.stringify(changes) }),

  deleteResource: (id: number) => authed<null>(`/panel/resources/${id}/`, { method: "DELETE" }),

  schedule: (resourceId: number) =>
    authed<{ rules: ScheduleRule[] }>(`/panel/resources/${resourceId}/schedule/`),

  /** `alsoTo`: other spaces that get the same hours, replacing theirs (D135). */
  saveSchedule: (resourceId: number, rules: ScheduleRule[], alsoTo: number[] = []) =>
    authed<{ rules: ScheduleRule[] }>(`/panel/resources/${resourceId}/schedule/`, {
      method: "PUT",
      body: JSON.stringify(alsoTo.length > 0 ? { rules, also_to: alsoTo } : { rules }),
    }),

  createService: (service: ServiceInput) =>
    authed<PanelService>("/panel/services/", { method: "POST", body: JSON.stringify(service) }),

  updateService: (id: number, changes: ServiceInput) =>
    authed<PanelService>(`/panel/services/${id}/`, { method: "PATCH", body: JSON.stringify(changes) }),

  deleteService: (id: number) => authed<null>(`/panel/services/${id}/`, { method: "DELETE" }),

  uploadServiceImage: (id: number, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return authed<PanelService>(`/panel/services/${id}/image/`, { method: "PUT", body });
  },

  removeServiceImage: (id: number) =>
    authed<PanelService>(`/panel/services/${id}/image/`, { method: "DELETE" }),

  // Regular customers (D141).
  series: () => authed<Series[]>("/panel/series/"),

  seriesDetail: (id: string) => authed<SeriesDetail>(`/panel/series/${id}/`),

  planSeries: (plan: SeriesPlan) => authed<SeriesDate[]>("/panel/series/plan/", { method: "POST", body: JSON.stringify(plan) }),

  createSeries: (series: NewSeries) => authed<SeriesDetail>("/panel/series/", { method: "POST", body: JSON.stringify(series) }),

  extendSeries: (id: string, body: { ends_on: string; skip: string[] }) =>
    authed<SeriesDetail>(`/panel/series/${id}/extend/`, { method: "POST", body: JSON.stringify(body) }),

  endSeries: (id: string, fromDate: string) =>
    authed<{ cancelled: number }>(`/panel/series/${id}/cancel/`, { method: "POST", body: JSON.stringify({ from_date: fromDate }) }),

  stopRenewing: (id: string) =>
    authed<SeriesDetail>(`/panel/series/${id}/`, { method: "PATCH", body: JSON.stringify({ renewal_off: true }) }),

  paySeriesMonth: (id: string, payment: { month: string; amount: string; method: PaymentMethod | ""; settled: boolean }) =>
    authed<SeriesDetail>(`/panel/series/${id}/payments/`, { method: "PUT", body: JSON.stringify(payment) }),

  /** Notices on this device about every booking of the person's businesses (D139). */
  savePush: (body: PushBody) => authed<null>("/panel/push/", { method: "PUT", body: JSON.stringify(body) }),

  forgetPush: (endpoint: string) => authed<null>("/panel/push/", { method: "DELETE", body: JSON.stringify({ endpoint }) }),

  testPush: () => authed<{ sent: number }>("/panel/push/test/", { method: "POST" }),

  resources: () => authed<Page<PanelResource>>("/panel/resources/?page_size=200"),

  blocks: () => authed<Page<PanelBlock>>("/panel/blocks/?page_size=200"),
  agendaBlocks: (page: number) => authed<Page<PanelBlock>>(`/panel/blocks/?include_past=true&page_size=200&page=${page}`),

  createBlock: (block: NewBlock) =>
    authed<CreatedBlock>("/panel/blocks/", { method: "POST", body: JSON.stringify(block) }),

  deleteBlock: (id: number) => authed<null>(`/panel/blocks/${id}/`, { method: "DELETE" }),

  services: () => authed<Page<PanelService>>("/panel/services/?page_size=200"),
};
