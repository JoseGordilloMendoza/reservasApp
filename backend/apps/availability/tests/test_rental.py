"""Booking by time (D135, RN-105 to RN-111)."""

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from apps.availability.models import AvailabilityRule, Block
from apps.availability.rental import RentalPricing, build_rental_options, rental_day, rental_options
from apps.availability.slots import get_available_slots
from apps.bookings import services
from apps.bookings.models import Booking, BookingStatus
from apps.catalog.models import RentalRate, Service

LIMA = ZoneInfo("America/Lima")
UTC = timezone.utc
MON = date(2030, 1, 7)
SAT = date(2030, 1, 12)
NOW = datetime(2030, 1, 1, 12, 0, tzinfo=UTC)
M = timedelta(minutes=1)


def at(day, hour, minute=0):
    return datetime.combine(day, time(hour, minute), tzinfo=LIMA).astimezone(UTC)


def hm(moment):
    return moment.astimezone(LIMA).strftime("%H:%M")


def options(**overrides):
    """Monday 8:00 to 14:00, blocks of 30 min, from 1 to 3 hours, gaps avoided, nothing taken."""
    fields = {
        "windows": [(at(MON, 8), at(MON, 14))],
        "bookings": [],
        "blocks": [],
        "block": 30 * M,
        "shortest": 60 * M,
        "longest": 180 * M,
        "buffer": 0 * M,
        "start_from": at(MON, 0),
        "start_before": at(MON, 23, 59),
        "avoid_gaps": True,
    }
    fields.update(overrides)
    return build_rental_options(**fields)


def table(result):
    return {hm(o.starts_at): [hm(e.ends_at) for e in o.ends] for o in result}


# --- the pure calculation ----------------------------------------------------------


def test_starts_follow_the_blocks_and_ends_grow_by_blocks_between_the_limits():
    result = table(options(avoid_gaps=False))

    assert list(result)[:3] == ["08:00", "08:30", "09:00"]
    assert result["08:00"] == ["09:00", "09:30", "10:00", "10:30", "11:00"]
    # A booking must end before closing, so the last start leaves room for the shortest one.
    assert list(result)[-1] == "13:00"
    assert result["12:30"] == ["13:30", "14:00"]


def test_avoiding_gaps_after_a_booking_of_two_and_a_half_hours():
    # The example of RN-108: someone booked 8:00 to 10:30 and the shortest booking is 1 hour.
    result = table(options(bookings=[(at(MON, 8), at(MON, 10, 30))]))

    assert "10:30" in result
    assert "11:00" not in result  # it would leave 10:30-11:00, which nobody could book
    assert "11:30" in result
    # Nor may a booking end leaving half an hour before closing.
    assert "13:30" not in result["10:30"] and "13:00" in result["10:30"]


def test_allowing_gaps_offers_every_start():
    result = table(options(bookings=[(at(MON, 8), at(MON, 10, 30))], avoid_gaps=False))

    assert {"10:30", "11:00", "11:30"} <= set(result)


def test_time_already_gone_or_too_soon_is_not_a_gap():
    result = table(options(start_from=at(MON, 9, 10)))

    # 9:30 is the first start that can still be booked; the 9:10-9:30 before it does not count.
    assert list(result)[0] == "09:30"


def test_a_booking_never_overlaps_what_is_taken():
    result = table(options(blocks=[(at(MON, 11), at(MON, 12))], avoid_gaps=False))

    assert result["09:00"] == ["10:00", "10:30", "11:00"]
    assert "11:00" not in result and "11:30" not in result


def test_the_buffer_keeps_free_time_around_bookings():
    result = table(options(bookings=[(at(MON, 10), at(MON, 11))], buffer=30 * M, avoid_gaps=False))

    assert result["08:00"] == ["09:00", "09:30"]
    assert "11:00" not in result and "11:30" in result


# --- prices ---------------------------------------------------------------------------


@pytest.fixture
def rental(business, resource):
    return Service.objects.create(
        business=business,
        resource=resource,
        name="Alquiler",
        kind=Service.Kind.RENTAL,
        duration_minutes=60,
        max_duration_minutes=180,
        block_minutes=30,
        reference_price=Decimal("80.00"),
    )


@pytest.fixture
def night(rental):
    return RentalRate.objects.create(
        service=rental,
        weekdays=[0, 1, 2, 3, 4],
        starts_at=time(18),
        ends_at=time(0),
        price_per_hour=Decimal("120.00"),
    )


def test_the_price_per_hour_applies_outside_any_rate(rental, night):
    pricing = RentalPricing(rental, LIMA)

    assert pricing.price(at(MON, 9), at(MON, 10, 30)) == Decimal("120.00")


def test_each_minute_pays_the_rate_of_its_band(rental, night):
    pricing = RentalPricing(rental, LIMA)

    # 17:00 to 19:00: one hour of day (80) and one of night (120).
    assert pricing.price(at(MON, 17), at(MON, 19)) == Decimal("200.00")
    # Half an hour of night.
    assert pricing.price(at(MON, 22), at(MON, 22, 30)) == Decimal("60.00")


def test_a_rate_only_applies_on_its_days(rental, night):
    assert RentalPricing(rental, LIMA).price(at(SAT, 19), at(SAT, 20)) == Decimal("80.00")


def test_no_price_when_some_part_has_none(rental, night):
    rental.reference_price = None
    rental.save()
    pricing = RentalPricing(Service.objects.get(pk=rental.pk), LIMA)

    assert pricing.price(at(MON, 17), at(MON, 19)) is None
    assert pricing.price(at(MON, 19), at(MON, 20)) == Decimal("120.00")


# --- on the database ------------------------------------------------------------------


@pytest.fixture
def open_monday(business, resource):
    return AvailabilityRule.objects.create(
        business=business, resource=resource, weekday=0, start_time=time(16), end_time=time(22)
    )


def test_options_carry_the_price_of_each_end(rental, night, open_monday):
    result = rental_options(rental.resource, rental, MON, now=NOW)
    first = result[0]

    assert hm(first.starts_at) == "16:00"
    assert [(hm(e.ends_at), e.price) for e in first.ends] == [
        ("17:00", Decimal("80.00")),
        ("17:30", Decimal("120.00")),
        ("18:00", Decimal("160.00")),
        ("18:30", Decimal("220.00")),
        ("19:00", Decimal("280.00")),
    ]


def test_the_list_of_days_and_times_sees_a_rental_as_its_shortest_booking(rental, open_monday):
    slots = get_available_slots(rental.resource, rental, MON, now=NOW)

    assert hm(slots[0].starts_at) == "16:00" and hm(slots[0].ends_at) == "17:00"
    assert hm(slots[-1].starts_at) == "21:00"


def test_the_day_shows_free_and_taken_blocks_without_saying_who(business, rental, open_monday, customer):
    Booking.objects.create(
        business=business,
        resource=rental.resource,
        service=rental,
        customer=customer,
        starts_at=at(MON, 18),
        ends_at=at(MON, 19, 30),
        duration_snapshot=90,
        status=BookingStatus.CONFIRMED,
    )
    Block.objects.create(business=business, resource=None, starts_at=at(MON, 21), ends_at=at(MON, 22))

    blocks, starts = rental_day(rental.resource, rental, MON, now=NOW)

    states = {hm(b.starts_at): b.state for b in blocks}
    assert len(blocks) == 12
    assert states["17:30"] == "free"
    assert states["18:00"] == states["19:00"] == "taken"
    assert states["21:00"] == states["21:30"] == "taken"
    assert "18:00" not in {hm(s.starts_at) for s in starts}


def test_blocks_too_soon_to_book_are_unavailable(rental, open_monday):
    now = at(MON, 17, 10) - timedelta(minutes=60)  # with the default notice of 1 hour

    blocks, starts = rental_day(rental.resource, rental, MON, now=now)

    states = {hm(b.starts_at): b.state for b in blocks}
    assert states["16:30"] == "unavailable" and states["17:00"] == "unavailable"
    assert states["17:30"] == "free"
    assert hm(starts[0].starts_at) == "17:30"


# --- booking ---------------------------------------------------------------------------------


def book(business, rental, starts_at, ends_at=None, now=NOW):
    return services.create_booking(
        business=business,
        service=rental,
        starts_at=starts_at,
        ends_at=ends_at,
        customer_name="Ana",
        customer_phone="987654321",
        now=now,
    )


def test_a_customer_books_two_and_a_half_hours_at_the_price_of_its_bands(business, rental, night, open_monday):
    booking, _ = book(business, rental, at(MON, 16), at(MON, 18, 30))

    assert booking.ends_at == at(MON, 18, 30)
    assert booking.duration_snapshot == 150
    assert booking.price_snapshot == Decimal("220.00")


def test_without_an_end_the_shortest_booking_is_made(business, rental, open_monday):
    booking, _ = book(business, rental, at(MON, 16))

    assert booking.ends_at == at(MON, 17)
    assert booking.price_snapshot == Decimal("80.00")


@pytest.mark.parametrize(
    "start, end",
    [
        ((16, 0), (16, 30)),  # shorter than the minimum
        ((16, 0), (20, 0)),  # longer than the maximum
        ((16, 0), (17, 15)),  # not on the blocks
        ((16, 15), (17, 15)),  # does not start on a block
    ],
)
def test_an_end_that_is_not_offered_is_refused(business, rental, open_monday, start, end):
    with pytest.raises(services.SlotUnavailable):
        book(business, rental, at(MON, *start), at(MON, *end))


def test_a_booking_that_would_leave_a_gap_is_refused(business, rental, open_monday):
    book(business, rental, at(MON, 16), at(MON, 18, 30))

    with pytest.raises(services.SlotUnavailable):
        book(business, rental, at(MON, 19), at(MON, 20))


def test_the_business_books_any_length_and_pays_by_the_bands(business, rental, night):
    booking, _ = services.create_booking_by_business(
        business=business,
        service=rental,
        starts_at=at(MON, 17, 15),
        ends_at=at(MON, 18, 15),
        customer_name="Ana",
        customer_phone="987654321",
        now=NOW,
    )

    assert booking.duration_snapshot == 60
    # 45 minutes of day at 80 and 15 of night at 120.
    assert booking.price_snapshot == Decimal("90.00")


def test_a_fixed_service_ignores_an_end(business, service, open_monday):
    booking, _ = services.create_booking(
        business=business,
        service=service,
        starts_at=at(MON, 19),
        ends_at=at(MON, 21),
        customer_name="Ana",
        customer_phone="987654321",
        now=NOW,
    )

    assert booking.ends_at == at(MON, 20)
