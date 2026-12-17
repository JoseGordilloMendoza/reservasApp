import hashlib
import secrets
import uuid
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from apps.availability.models import Block
from apps.availability.rental import RentalPricing, rental_day, rental_options, rental_price
from apps.availability.slots import get_available_slots
from apps.billing.services import is_operational
from apps.businesses.models import Business
from apps.businesses.settings_schema import effective_settings
from apps.catalog.models import Resource
from apps.customers import trust
from apps.customers.models import Customer
from apps.notifications import events

from .models import ACTIVE_STATUSES, Booking, BookingEvent, BookingStatus
from .phone import normalize_phone

def _notify_after_commit(notify, *args):
    """Run a notice once the surrounding change is committed, so a rollback sends nothing.

    robust=True logs a failing notice instead of raising it: the change has already happened.
    It must be a real function, not a partial: Django names the callback when it logs a failure.
    """

    def send_notice():
        notify(*args)

    transaction.on_commit(send_notice, robust=True)


# A pending booking should not hold the slot into the last half hour before it starts.
PENDING_EXPIRY_CUTOFF = timedelta(minutes=30)
MIN_PENDING_HOLD = timedelta(minutes=5)


class BookingError(Exception):
    """A rule of the booking flow was not met. `code` is stable for API clients."""

    code = "booking_error"
    message = "No se pudo completar la operación."

    def __init__(self, message=None):
        self.message = message or self.message
        super().__init__(self.message)


class SlotUnavailable(BookingError):
    code = "slot_unavailable"
    message = "Ese horario ya no está disponible. Elige otro."


class SlotBlocked(BookingError):
    code = "slot_blocked"
    message = "Ese horario está bloqueado. Quita el bloqueo para poder reservarlo."


class SlotInPast(BookingError):
    code = "slot_in_past"
    message = "Ese horario ya pasó."


class BookingNotAllowed(BookingError):
    # Deliberately vague: it must not reveal that the customer was blocked.
    code = "booking_not_allowed"
    message = "No es posible completar la reserva. Contacta directamente al negocio."


class TooManyActiveBookings(BookingError):
    code = "too_many_active_bookings"
    message = "Ya tienes el máximo de reservas activas en este negocio."


class NotCancellable(BookingError):
    code = "not_cancellable"
    message = "Esta reserva ya no se puede cancelar."


class CancellationWindowClosed(BookingError):
    code = "cancellation_window_closed"
    message = "Ya no es posible cancelar en línea. Contacta directamente al negocio."


class InvalidTransition(BookingError):
    code = "invalid_transition"
    message = "Esta reserva no puede pasar a ese estado."


class BookingExpired(InvalidTransition):
    code = "booking_expired"
    message = "La reserva venció y su horario fue liberado. Crea una nueva."


class AttendanceNotYetOpen(BookingError):
    code = "attendance_not_yet_open"
    message = "Podrás confirmar que vas desde un día antes de tu reserva."


class NotStartedYet(BookingError):
    code = "not_started_yet"
    message = "La reserva aún no ha comenzado."


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def find_booking_by_token(token):
    return (
        Booking.objects.select_related("business", "resource", "service", "customer")
        .filter(manage_token_hash=hash_token(token))
        .first()
    )


def pending_expiry(now, starts_at, hold):
    """When a pending booking stops holding its slot."""
    expiry = now + hold
    cutoff = starts_at - PENDING_EXPIRY_CUTOFF
    expiry = min(expiry, cutoff if cutoff > now else starts_at)
    return max(expiry, now + MIN_PENDING_HOLD)


def cancellation_deadline(booking):
    minutes = effective_settings(booking.business, booking.service)["cancellation_notice_minutes"]
    return booking.starts_at - timedelta(minutes=minutes)


def record_event(booking, from_status, to_status, actor):
    BookingEvent.objects.create(
        booking=booking, from_status=from_status, to_status=to_status, actor=actor
    )


def _prove_identity(customer, identity, now):
    """Whether this booking is backed by the Google account of the person, linking it the first time.

    `identity` holds the claims of an ID token the server already verified, or is None.
    """
    if not identity:
        return False
    sub = identity["sub"]
    if customer.google_sub and customer.google_sub != sub:
        return False

    changed = []
    if not customer.google_sub:
        customer.google_sub, customer.verified_at = sub, now
        changed += ["google_sub", "verified_at"]
    email = identity.get("email")
    if email and customer.email != email:
        customer.email = email
        changed.append("email")
    if changed:
        customer.save(update_fields=changed)
    return True


def _offered_rental(resource, service, starts_at, ends_at, tz, now):
    """The price of a rental from `starts_at` to `ends_at` if that is on offer now; raises otherwise."""
    local_date = starts_at.astimezone(tz).date()
    for option in rental_options(resource, service, local_date, now=now):
        if option.starts_at == starts_at:
            for end in option.ends:
                if end.ends_at == ends_at:
                    return end.price
            break
    raise SlotUnavailable()


def _merge_selected_slots(slots):
    """Sort and merge contiguous (start, end) pairs; reject empty or overlapping pairs."""
    if not slots:
        raise SlotUnavailable()
    ordered = sorted((s, e) for s, e in slots)
    merged = []
    for start, end in ordered:
        if end <= start:
            raise SlotUnavailable()
        if merged and start < merged[-1][1]:
            raise SlotUnavailable()
        if merged and start == merged[-1][1]:
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def _offered_block_interval(resource, service, starts_at, ends_at, tz, now, block_minutes):
    """Verify every block inside [starts_at, ends_at) is free in blocks mode, and return total price."""
    step = timedelta(minutes=block_minutes)
    if (ends_at - starts_at) < step or int((ends_at - starts_at).total_seconds()) % int(step.total_seconds()) != 0:
        raise SlotUnavailable()
    days_checked = {}
    moment = starts_at
    while moment < ends_at:
        local_date = moment.astimezone(tz).date()
        if local_date not in days_checked:
            blocks, _ = rental_day(
                resource,
                service,
                local_date,
                now=now,
                block_minutes_override=block_minutes,
                force_blocks=True,
            )
            days_checked[local_date] = {b.starts_at: b for b in blocks}
        block = days_checked[local_date].get(moment)
        if block is None or block.state != "free" or block.ends_at != moment + step:
            raise SlotUnavailable()
        moment += step
    return RentalPricing(service, tz).price(starts_at, ends_at)


def _active_booking_groups_count(same_person, business, now):
    """Count standalone bookings + distinct series_ids so a multi-block checkout counts as one."""
    qs = Booking.objects.filter(
        same_person, business=business, status__in=ACTIVE_STATUSES, ends_at__gt=now
    )
    standalone = qs.filter(series_id__isnull=True).count()
    series = qs.filter(series_id__isnull=False).values("series_id").distinct().count()
    return standalone + series


def create_booking(
    *,
    business,
    service,
    starts_at=None,
    customer_name,
    customer_phone,
    customer_email="",
    google_identity=None,
    ends_at=None,
    slots=None,
    now=None,
):
    """Create one booking (or a linked series when `slots` has multiple ranges). Returns (booking, token)."""
    if slots is not None:
        return create_bookings_batch(
            business=business,
            service=service,
            slots=slots,
            customer_name=customer_name,
            customer_phone=customer_phone,
            customer_email=customer_email,
            google_identity=google_identity,
            now=now,
        )

    if service.business_id != business.id:
        raise ValueError("The service does not belong to the business")

    now = now or timezone.now()
    phone = normalize_phone(customer_phone)
    token = secrets.token_urlsafe(32)

    if not is_operational(business, now) or not service.is_active:
        raise SlotUnavailable()

    with transaction.atomic():
        # Bookings for one resource are created one at a time. That makes the buffer
        # between bookings safe to check; the exclusion constraint stays as a backstop.
        resource = Resource.objects.select_for_update().get(pk=service.resource_id)
        resource.business = business
        if not resource.is_active:
            raise SlotUnavailable()

        config = effective_settings(business, service)
        customer = _lock_customer(business, phone, customer_name, customer_email)

        if customer.is_blocked:
            raise BookingNotAllowed()

        proven = _prove_identity(customer, google_identity, now)
        completed, no_shows = trust.history(customer)
        level = trust.level_for_booking(
            blocked=False,
            no_shows=no_shows,
            completed=completed,
            linked_to_google=bool(customer.google_sub),
            proven_now=proven,
        )
        trusted = level in trust.TRUSTED

        # One Google account counts as one person, whatever numbers it books with.
        same_person = Q(customer=customer)
        if proven:
            same_person |= Q(customer__google_sub=customer.google_sub)
        active = _active_booking_groups_count(same_person, business, now)
        cap = config["max_active_bookings_per_customer"]
        if not trusted:
            cap = min(cap, config["max_active_bookings_unverified"])
        if active >= cap:
            raise TooManyActiveBookings()

        tz = ZoneInfo(business.timezone)
        is_blocks = config["booking_mode"] == "blocks"
        if is_blocks:
            block_mins = config["default_block_minutes"]
            if ends_at is None:
                ends_at = starts_at + timedelta(minutes=block_mins)
        elif not service.is_rental or ends_at is None:
            ends_at = starts_at + timedelta(minutes=service.duration_minutes)
        _expire_stale_overlapping(resource, starts_at, ends_at, now)

        if is_blocks:
            price = _offered_block_interval(
                resource, service, starts_at, ends_at, tz, now, config["default_block_minutes"]
            )
        elif service.is_rental:
            price = _offered_rental(resource, service, starts_at, ends_at, tz, now)
        else:
            price = service.reference_price
            local_date = starts_at.astimezone(tz).date()
            offered = {slot.starts_at for slot in get_available_slots(resource, service, local_date, now=now)}
            if starts_at not in offered:
                raise SlotUnavailable()

        mode = config["confirmation_mode"]
        if mode == "automatic" or (mode == "trusted" and trusted):
            status, expires_at = BookingStatus.CONFIRMED, None
        else:
            minutes = config["pending_hold_minutes"]
            if not trusted:
                minutes = min(minutes, config["unverified_hold_minutes"])
            status, expires_at = BookingStatus.PENDING, pending_expiry(now, starts_at, timedelta(minutes=minutes))

        booking = _insert_booking(
            business=business,
            resource=resource,
            service=service,
            customer=customer,
            starts_at=starts_at,
            ends_at=ends_at,
            price=price,
            status=status,
            expires_at=expires_at,
            source=Booking.Source.CUSTOMER,
            token=token,
            actor=BookingEvent.Actor.CUSTOMER,
            verified=proven,
        )

    booking.manage_token = token
    _notify_after_commit(events.booking_created_online, booking, token)
    return booking, token


def create_bookings_batch(
    *,
    business,
    service,
    slots,
    customer_name,
    customer_phone,
    customer_email="",
    google_identity=None,
    now=None,
):
    """Create one or more linked bookings for merged contiguous block intervals. Returns (primary_booking, token)."""
    if service.business_id != business.id:
        raise ValueError("The service does not belong to the business")

    intervals = _merge_selected_slots(slots)
    now = now or timezone.now()
    phone = normalize_phone(customer_phone)
    primary_token = secrets.token_urlsafe(32)

    if not is_operational(business, now) or not service.is_active:
        raise SlotUnavailable()

    with transaction.atomic():
        resource = Resource.objects.select_for_update().get(pk=service.resource_id)
        resource.business = business
        if not resource.is_active:
            raise SlotUnavailable()

        config = effective_settings(business, service)
        if config["booking_mode"] != "blocks" and not service.is_rental:
            raise SlotUnavailable()

        customer = _lock_customer(business, phone, customer_name, customer_email)
        if customer.is_blocked:
            raise BookingNotAllowed()

        proven = _prove_identity(customer, google_identity, now)
        completed, no_shows = trust.history(customer)
        level = trust.level_for_booking(
            blocked=False,
            no_shows=no_shows,
            completed=completed,
            linked_to_google=bool(customer.google_sub),
            proven_now=proven,
        )
        trusted = level in trust.TRUSTED

        same_person = Q(customer=customer)
        if proven:
            same_person |= Q(customer__google_sub=customer.google_sub)
        active = _active_booking_groups_count(same_person, business, now)
        cap = config["max_active_bookings_per_customer"]
        if not trusted:
            cap = min(cap, config["max_active_bookings_unverified"])
        if active >= cap:
            raise TooManyActiveBookings()

        tz = ZoneInfo(business.timezone)
        block_mins = (
            config["default_block_minutes"] if config["booking_mode"] == "blocks" else (service.block_minutes or 30)
        )
        priced_intervals = []
        for s, e in intervals:
            _expire_stale_overlapping(resource, s, e, now)
            if config["booking_mode"] == "blocks":
                price = _offered_block_interval(resource, service, s, e, tz, now, block_mins)
            else:
                price = _offered_rental(resource, service, s, e, tz, now)
            priced_intervals.append((s, e, price))

        earliest_start = priced_intervals[0][0]
        mode = config["confirmation_mode"]
        if mode == "automatic" or (mode == "trusted" and trusted):
            status, expires_at = BookingStatus.CONFIRMED, None
        else:
            minutes = config["pending_hold_minutes"]
            if not trusted:
                minutes = min(minutes, config["unverified_hold_minutes"])
            status, expires_at = BookingStatus.PENDING, pending_expiry(
                now, earliest_start, timedelta(minutes=minutes)
            )

        series_id = uuid.uuid4() if len(priced_intervals) > 1 else None
        created = []
        for index, (s, e, price) in enumerate(priced_intervals):
            item_token = primary_token if index == 0 else secrets.token_urlsafe(32)
            booking = _insert_booking(
                business=business,
                resource=resource,
                service=service,
                customer=customer,
                starts_at=s,
                ends_at=e,
                price=price,
                status=status,
                expires_at=expires_at,
                source=Booking.Source.CUSTOMER,
                token=item_token,
                actor=BookingEvent.Actor.CUSTOMER,
                verified=proven,
                series_id=series_id,
            )
            created.append(booking)

    primary = created[0]
    primary.manage_token = primary_token
    _notify_after_commit(events.booking_created_online, primary, primary_token)
    return primary, primary_token


def create_booking_by_business(
    *, business, service, starts_at, customer_name, customer_phone, customer_email="", ends_at=None, now=None
):
    """Record a booking the business took itself (phone, WhatsApp). Returns (booking, token).

    It is confirmed straight away. Unlike a customer's booking it may fall outside opening
    hours and notice limits, ignores the buffer, and is allowed for a blocked customer or one
    over the cap: the owner decides. It still cannot overlap another booking or a block.
    A rental takes any `ends_at` after the start, with no minimum, maximum or blocks (RN-111).
    """
    if service.business_id != business.id:
        raise ValueError("The service does not belong to the business")

    now = now or timezone.now()
    phone = normalize_phone(customer_phone)
    token = secrets.token_urlsafe(32)
    if service.is_rental and ends_at is not None:
        if ends_at <= starts_at:
            raise SlotUnavailable()
        price = rental_price(service, starts_at, ends_at, ZoneInfo(business.timezone))
    else:
        ends_at = starts_at + timedelta(minutes=service.duration_minutes)
        price = (
            rental_price(service, starts_at, ends_at, ZoneInfo(business.timezone))
            if service.is_rental
            else service.reference_price
        )

    if not is_operational(business, now) or not service.is_active:
        raise SlotUnavailable()
    if ends_at <= now:
        raise SlotInPast()

    with transaction.atomic():
        resource = Resource.objects.select_for_update().get(pk=service.resource_id)
        if not resource.is_active:
            raise SlotUnavailable()

        customer = _lock_customer(business, phone, customer_name, customer_email)
        _expire_stale_overlapping(resource, starts_at, ends_at, now)

        closed = Block.objects.filter(
            Q(resource=resource) | Q(resource__isnull=True),
            business=business,
            starts_at__lt=ends_at,
            ends_at__gt=starts_at,
        ).exists()
        if closed:
            raise SlotBlocked()

        booking = _insert_booking(
            business=business,
            resource=resource,
            service=service,
            customer=customer,
            starts_at=starts_at,
            ends_at=ends_at,
            price=price,
            status=BookingStatus.CONFIRMED,
            expires_at=None,
            source=Booking.Source.BUSINESS,
            token=token,
            actor=BookingEvent.Actor.BUSINESS,
        )

    booking.manage_token = token
    _notify_after_commit(events.booking_created_by_business, booking, token)
    return booking, token


def _insert_booking(
    *,
    business,
    resource,
    service,
    customer,
    starts_at,
    ends_at,
    price,
    status,
    expires_at,
    source,
    token,
    actor,
    verified=False,
    series_id=None,
):
    try:
        with transaction.atomic():
            booking = Booking.objects.create(
                business=business,
                resource=resource,
                service=service,
                customer=customer,
                starts_at=starts_at,
                ends_at=ends_at,
                status=status,
                expires_at=expires_at,
                price_snapshot=price,
                duration_snapshot=int((ends_at - starts_at).total_seconds() // 60),
                source=source,
                manage_token_hash=hash_token(token),
                verified=verified,
                series_id=series_id,
            )
    except IntegrityError:
        # The exclusion constraint caught an overlap the checks above missed.
        raise SlotUnavailable()

    record_event(booking, "", booking.status, actor)
    return booking


def cancel_booking_by_customer(booking, now=None):
    now = now or timezone.now()

    # Expire first and outside the transaction below, so refusing does not undo it.
    refresh_if_stale(booking, now)

    with transaction.atomic():
        booking = Booking.objects.select_for_update(of=("self",)).select_related(
            "business", "service"
        ).get(pk=booking.pk)

        if booking.status not in ACTIVE_STATUSES:
            raise NotCancellable()

        targets = [booking]
        if booking.series_id is not None:
            siblings = list(
                Booking.objects.select_for_update(of=("self",))
                .select_related("business", "service")
                .filter(series_id=booking.series_id, status__in=ACTIVE_STATUSES)
                .exclude(pk=booking.pk)
            )
            targets.extend(siblings)

        # The notice period protects the business from late cancellations of confirmed
        # bookings. A pending one is not a commitment yet and frees itself soon anyway.
        for item in targets:
            if item.status == BookingStatus.CONFIRMED and now > cancellation_deadline(item):
                raise CancellationWindowClosed()

        for item in targets:
            previous = item.status
            item.status = BookingStatus.CANCELLED
            item.save(update_fields=["status"])
            record_event(item, previous, BookingStatus.CANCELLED, BookingEvent.Actor.CUSTOMER)

    _notify_after_commit(events.booking_cancelled_by_customer, booking)
    return booking


def confirm_booking(booking, now=None):
    return _change_status(
        booking,
        BookingStatus.CONFIRMED,
        (BookingStatus.PENDING,),
        now,
        clear_hold=True,
        notify=events.booking_confirmed,
    )


def reject_booking(booking, now=None):
    return _change_status(
        booking,
        BookingStatus.CANCELLED,
        (BookingStatus.PENDING,),
        now,
        notify=events.booking_rejected,
    )


def cancel_booking_by_business(booking, now=None):
    """The business can cancel at any time; the customer's notice period does not apply."""
    return _change_status(
        booking,
        BookingStatus.CANCELLED,
        ACTIVE_STATUSES,
        now,
        notify=events.booking_cancelled_by_business,
    )


def complete_booking(booking, now=None):
    return _change_status(
        booking, BookingStatus.COMPLETED, (BookingStatus.CONFIRMED,), now, require_started=True
    )


def mark_no_show(booking, now=None):
    booking = _change_status(
        booking, BookingStatus.NO_SHOW, (BookingStatus.CONFIRMED,), now, require_started=True
    )
    _block_after_repeated_no_shows(booking)
    return booking


def _block_after_repeated_no_shows(booking):
    """A customer who keeps not showing up is blocked in that business, unless the owner turned it off."""
    limit = effective_settings(booking.business, booking.service)["auto_block_no_shows"]
    if not limit:
        return
    missed = Booking.objects.filter(customer_id=booking.customer_id, status=BookingStatus.NO_SHOW).count()
    if missed >= limit:
        Customer.objects.filter(pk=booking.customer_id).update(is_blocked=True)


def dismiss_as_prank(booking, now=None):
    """Turn down a pending booking as a joke: the slot is freed and the customer is blocked here.

    The customer is not written to. The owner can undo the block from the customer's page.
    """
    booking = _change_status(booking, BookingStatus.CANCELLED, (BookingStatus.PENDING,), now, clear_hold=True)
    Customer.objects.filter(pk=booking.customer_id).update(is_blocked=True)
    return booking


def _change_status(
    booking, to_status, allowed_from, now, *, clear_hold=False, require_started=False, notify=None
):
    """Move a booking to a new status; `notify`, when given, tells whoever needs to know."""
    now = now or timezone.now()

    # Expire first and outside the transaction below, so refusing does not undo it.
    refresh_if_stale(booking, now)

    with transaction.atomic():
        booking = Booking.objects.select_for_update(of=("self",)).get(pk=booking.pk)

        if booking.status == BookingStatus.EXPIRED and BookingStatus.PENDING in allowed_from:
            raise BookingExpired()
        if booking.status not in allowed_from:
            raise InvalidTransition()
        if require_started and now < booking.starts_at:
            raise NotStartedYet()

        previous = booking.status
        booking.status = to_status
        fields = ["status"]
        if clear_hold:
            booking.expires_at = None
            fields.append("expires_at")
        booking.save(update_fields=fields)
        record_event(booking, previous, to_status, BookingEvent.Actor.BUSINESS)

    if notify is not None:
        _notify_after_commit(notify, booking)
    return booking


# Statuses in which the customer can be marked as arrived: the booking still stands, or was attended.
ARRIVAL_STATUSES = (BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.COMPLETED)


def update_record(booking, *, arrived=None, now=None, **fields):
    """What the owner writes down about a booking: payment, a private note, and whether they arrived.

    None of it changes the status or the slot. `fields` are payment_status, amount_paid,
    payment_method and internal_note, already checked by the serializer.
    """
    if arrived is not None and arrived != (booking.arrived_at is not None):
        if arrived and booking.status not in ARRIVAL_STATUSES:
            raise InvalidTransition("Esta reserva ya no está vigente, no se puede marcar la llegada.")
        booking.arrived_at = (now or timezone.now()) if arrived else None
        fields["arrived_at"] = booking.arrived_at
    for name, value in fields.items():
        setattr(booking, name, value)
    booking.save(update_fields=list(fields))
    return booking


# The customer can say "I am coming" from this long before the booking until it starts.
ATTENDANCE_WINDOW = timedelta(hours=24)


def attendance_is_open(booking, now):
    """Whether the customer may confirm now: a confirmed booking, in the day before it starts."""
    return (
        booking.status == BookingStatus.CONFIRMED
        and booking.starts_at - ATTENDANCE_WINDOW <= now < booking.starts_at
    )


def confirm_attendance(booking, now=None):
    """The customer says they are coming. Saying it twice changes nothing.

    It only tells the business; it does not change the booking or what the customer may do with it.
    """
    now = now or timezone.now()
    refresh_if_stale(booking, now)

    with transaction.atomic():
        booking = Booking.objects.select_for_update(of=("self",)).get(pk=booking.pk)

        if booking.status != BookingStatus.CONFIRMED:
            raise InvalidTransition("Solo una reserva confirmada puede confirmar asistencia.")
        if now >= booking.starts_at:
            raise InvalidTransition("Esta reserva ya empezó.")
        if now < booking.starts_at - ATTENDANCE_WINDOW:
            raise AttendanceNotYetOpen()

        if booking.customer_confirmed_at is None:
            booking.customer_confirmed_at = now
            booking.save(update_fields=["customer_confirmed_at"])
    return booking


def refresh_if_stale(booking, now=None):
    """Expire a pending booking whose hold ran out, so readers never see it as pending."""
    now = now or timezone.now()
    if _is_stale_pending(booking, now) and _mark_expired(booking.pk, now):
        booking.status = BookingStatus.EXPIRED
    return booking


def expire_stale_bookings(now=None, *, business=None):
    """Expire pending bookings whose hold ran out, of one business or of all.

    Returns how many were expired.
    """
    now = now or timezone.now()
    stale = Booking.objects.filter(status=BookingStatus.PENDING, expires_at__lte=now)
    if business is not None:
        stale = stale.filter(business=business)
    return sum(_mark_expired(pk, now) for pk in list(stale.values_list("pk", flat=True)))


def _is_stale_pending(booking, now):
    return (
        booking.status == BookingStatus.PENDING
        and booking.expires_at is not None
        and booking.expires_at <= now
    )


def _mark_expired(booking_id, now):
    # The hold is re-checked in the database, not taken from a possibly outdated
    # object, so two processes cannot both expire it or expire one that was extended.
    with transaction.atomic():
        updated = Booking.objects.filter(
            pk=booking_id, status=BookingStatus.PENDING, expires_at__lte=now
        ).update(status=BookingStatus.EXPIRED)
        if updated:
            BookingEvent.objects.create(
                booking_id=booking_id,
                from_status=BookingStatus.PENDING,
                to_status=BookingStatus.EXPIRED,
                actor=BookingEvent.Actor.SYSTEM,
            )
            _notify_after_commit(events.booking_expired, booking_id)
    return updated


def _expire_stale_overlapping(resource, starts_at, ends_at, now):
    # An overdue pending booking still occupies its slot in the database until it is
    # marked, so release the ones in the way before inserting.
    ids = Booking.objects.filter(
        resource=resource,
        status=BookingStatus.PENDING,
        expires_at__lte=now,
        starts_at__lt=ends_at,
        ends_at__gt=starts_at,
    ).values_list("pk", flat=True)
    for pk in list(ids):
        _mark_expired(pk, now)


def _lock_customer(business, phone, name, email):
    customer, created = Customer.objects.get_or_create(
        business=business, phone=phone, defaults={"name": name, "email": email}
    )
    customer = Customer.objects.select_for_update().get(pk=customer.pk)
    if not created:
        changed = []
        if name and customer.name != name:
            customer.name = name
            changed.append("name")
        if email and customer.email != email:
            customer.email = email
            changed.append("email")
        if changed:
            customer.save(update_fields=changed)
    return customer
