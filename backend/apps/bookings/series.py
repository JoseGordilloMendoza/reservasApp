"""Regular customers (D141): the same time every week, agreed with the business and written down by it.

A series keeps the deal (which days, at what time, until when and how it is paid) and makes ordinary
bookings, one per date. So the agenda, the overlaps, arrivals and cancelling one date work as always.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.availability.models import Block
from apps.availability.rental import RentalPricing
from apps.billing.services import is_operational
from apps.catalog.models import Resource

from . import services
from .models import (
    ACTIVE_STATUSES,
    SLOT_RELEASING_STATUSES,
    Booking,
    BookingEvent,
    BookingSeries,
    BookingStatus,
    PaymentStatus,
)
from .phone import normalize_phone

# Twice a week for a year. Longer deals are renewed, which is also when the price is talked about again.
MAX_DATES = 110
MAX_DAYS = 366
# How close to the end the business is asked whether to renew.
FEW_LEFT = 2


class NoDates(services.BookingError):
    code = "series_no_dates"
    message = "No hay ninguna fecha para reservar con esos datos."


class TooManyDates(services.BookingError):
    code = "series_too_many_dates"
    message = f"Son demasiadas fechas. Crea hasta {MAX_DATES} y renueva después."


class SeriesConflict(services.BookingError):
    """Some dates are taken and the owner has not said to skip them."""

    code = "series_conflict"
    message = "Algunas fechas están ocupadas. Revísalas antes de guardar."


@dataclass(frozen=True)
class SeriesDate:
    day: date
    starts_at: datetime
    ends_at: datetime
    # "free", "taken" (another booking) or "blocked".
    state: str
    # What it usually costs; the deal may say another thing.
    price: Decimal | None


def _moments(business, day, start_time, end_time):
    tz = ZoneInfo(business.timezone)
    ends_on = day if end_time > start_time else day + timedelta(days=1)
    return datetime.combine(day, start_time, tzinfo=tz), datetime.combine(ends_on, end_time, tzinfo=tz)


def plan(service, *, weekdays, start_time, end_time, starts_on, ends_on, now=None):
    """Every date of the deal, each free or not. Dates already gone are left out."""
    now = now or timezone.now()
    business = service.business
    if ends_on < starts_on or (ends_on - starts_on).days > MAX_DAYS:
        raise NoDates("La fecha final debe ser después de la inicial, y hasta un año más tarde.")

    days = [starts_on + timedelta(days=n) for n in range((ends_on - starts_on).days + 1)]
    wanted = [day for day in days if day.weekday() in set(weekdays)]
    spans = [(day, *_moments(business, day, start_time, end_time)) for day in wanted]
    spans = [span for span in spans if span[2] > now]
    if not spans:
        raise NoDates()
    if len(spans) > MAX_DATES:
        raise TooManyDates()

    first, last = spans[0][1], spans[-1][2]
    taken = list(
        Booking.objects.filter(resource_id=service.resource_id, starts_at__lt=last, ends_at__gt=first)
        .exclude(status__in=SLOT_RELEASING_STATUSES)
        # One whose hold ran out is released as soon as anyone needs its time.
        .exclude(status=BookingStatus.PENDING, expires_at__lte=now)
        .values_list("starts_at", "ends_at")
    )
    blocked = list(
        Block.objects.filter(
            Q(resource_id=service.resource_id) | Q(resource__isnull=True),
            business=business,
            starts_at__lt=last,
            ends_at__gt=first,
        ).values_list("starts_at", "ends_at")
    )
    pricing = RentalPricing(service, ZoneInfo(business.timezone)) if service.is_rental else None

    def state(start, end):
        if any(s < end and e > start for s, e in taken):
            return "taken"
        return "blocked" if any(s < end and e > start for s, e in blocked) else "free"

    return [
        SeriesDate(day, start, end, state(start, end), pricing.price(start, end) if pricing else service.reference_price)
        for day, start, end in spans
    ]


def _choose(dates, skip):
    """The dates to book: the free ones the owner did not leave out. A taken one must have been seen."""
    skip = set(skip)
    unseen = [each for each in dates if each.state != "free" and each.day not in skip]
    if unseen:
        raise SeriesConflict()
    chosen = [each for each in dates if each.state == "free" and each.day not in skip]
    if not chosen:
        raise NoDates()
    return chosen


def _book(series, resource, chosen, now):
    for each in chosen:
        services.release_stale(resource, each.starts_at, each.ends_at, now)
        if series.billing == BookingSeries.Billing.MONTH:
            price = None  # Paid by the month, not by the date.
        else:
            price = series.price if series.price is not None else each.price
        services.insert_booking(
            business=series.business,
            resource=resource,
            service=series.service,
            customer=series.customer,
            starts_at=each.starts_at,
            ends_at=each.ends_at,
            price=price,
            status=BookingStatus.CONFIRMED,
            expires_at=None,
            source=Booking.Source.BUSINESS,
            token=None,
            actor=BookingEvent.Actor.BUSINESS,
            series=series,
            now=now,
        )


def _open_resource(service, now):
    """Locks the space, as every booking does, so nothing gets in between checking and saving."""
    resource = Resource.objects.select_for_update().get(pk=service.resource_id)
    if not is_operational(service.business, now) or not service.is_active or not resource.is_active:
        raise services.SlotUnavailable("Este servicio no está activo. Actívalo para reservar.")
    return resource


def create(service, *, customer, weekdays, start_time, end_time, starts_on, ends_on, billing, price, skip=(), now=None):
    """Write down a deal and book its dates, all of them or none."""
    now = now or timezone.now()
    phone = normalize_phone(customer["phone"])
    weekdays = sorted(set(weekdays))
    with transaction.atomic():
        resource = _open_resource(service, now)
        dates = plan(
            service, weekdays=weekdays, start_time=start_time, end_time=end_time,
            starts_on=starts_on, ends_on=ends_on, now=now,
        )  # fmt: skip
        chosen = _choose(dates, skip)
        series = BookingSeries.objects.create(
            business=service.business,
            customer=services.lock_customer(service.business, phone, customer["name"], customer.get("email", "")),
            service=service,
            weekdays=weekdays,
            start_time=start_time,
            end_time=end_time,
            starts_on=starts_on,
            ends_on=ends_on,
            billing=billing,
            price=price,
        )
        _book(series, resource, chosen, now)
    return series


def extend(series, *, ends_on, skip=(), now=None):
    """Renew with the same deal until a later date."""
    now = now or timezone.now()
    with transaction.atomic():
        resource = _open_resource(series.service, now)
        series = BookingSeries.objects.select_for_update(of=("self",)).get(pk=series.pk)
        dates = plan(
            series.service, weekdays=series.weekdays, start_time=series.start_time, end_time=series.end_time,
            starts_on=series.ends_on + timedelta(days=1), ends_on=ends_on, now=now,
        )  # fmt: skip
        _book(series, resource, _choose(dates, skip), now)
        series.ends_on = ends_on
        series.renewal_off = False
        series.save(update_fields=["ends_on", "renewal_off"])
    return series


def cancel_from(series, day, now=None):
    """End the deal on a date: what is booked from then on is cancelled. Returns how many dates were.

    The customer is not written to once per date; the business tells them, with the message ready.
    """
    now = now or timezone.now()
    start = datetime.combine(day, datetime.min.time(), tzinfo=ZoneInfo(series.business.timezone))
    with transaction.atomic():
        series = BookingSeries.objects.select_for_update(of=("self",)).get(pk=series.pk)
        bookings = list(
            Booking.objects.select_for_update(of=("self",)).filter(
                series=series, status__in=ACTIVE_STATUSES, starts_at__gte=max(start, now)
            )
        )
        for booking in bookings:
            previous = booking.status
            booking.status = BookingStatus.CANCELLED
            booking.save(update_fields=["status"])
            services.record_event(booking, previous, BookingStatus.CANCELLED, BookingEvent.Actor.BUSINESS)
        if day <= series.ends_on:
            series.ends_on = max(series.starts_on, day - timedelta(days=1))
        series.renewal_off = True
        series.save(update_fields=["ends_on", "renewal_off"])
    return len(bookings)


# --- how it is going -----------------------------------------------------------------------


@dataclass(frozen=True)
class SeriesMonth:
    month: date
    dates: int
    amount_paid: Decimal
    method: str
    settled: bool
    balance: Decimal


@dataclass(frozen=True)
class SeriesSummary:
    remaining: int
    next_at: datetime | None
    owed: Decimal
    months: list
    ending_soon: bool


def summary(series, now=None):
    """Where a deal stands. `series` should come with its bookings and payments already loaded."""
    now = now or timezone.now()
    tz = ZoneInfo(series.business.timezone)
    standing = sorted(
        (b for b in series.bookings.all() if b.status not in SLOT_RELEASING_STATUSES), key=lambda b: b.starts_at
    )
    ahead = [b for b in standing if b.starts_at > now]

    months = []
    if series.billing == BookingSeries.Billing.MONTH:
        counts = {}
        for booking in standing:
            month = booking.starts_at.astimezone(tz).date().replace(day=1)
            counts[month] = counts.get(month, 0) + 1
        paid = {payment.month: payment for payment in series.payments.all()}
        for month in sorted(set(counts) | set(paid)):
            payment = paid.get(month)
            amount = payment.amount if payment else Decimal("0.00")
            settled = bool(payment and payment.settled)
            due = series.price if month in counts and not settled else Decimal("0.00")
            months.append(
                SeriesMonth(
                    month=month,
                    dates=counts.get(month, 0),
                    amount_paid=amount,
                    method=payment.method if payment else "",
                    settled=settled,
                    balance=max(due - amount, Decimal("0.00")),
                )
            )
        this_month = now.astimezone(tz).date().replace(day=1)
        owed = sum((m.balance for m in months if m.month <= this_month), Decimal("0.00"))
    else:
        owed = sum(
            (
                max(b.price_snapshot - b.amount_paid, Decimal("0.00"))
                for b in standing
                if b.starts_at <= now and b.price_snapshot is not None and b.payment_status != PaymentStatus.PAID
            ),
            Decimal("0.00"),
        )

    return SeriesSummary(
        remaining=len(ahead),
        next_at=ahead[0].starts_at if ahead else None,
        owed=owed,
        months=months,
        ending_soon=0 < len(ahead) <= FEW_LEFT and not series.renewal_off,
    )
