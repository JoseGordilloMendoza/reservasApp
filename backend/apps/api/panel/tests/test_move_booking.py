"""Moving a booking, and what the customer says when booking (D144)."""

from datetime import datetime, time, timedelta
from decimal import Decimal
from unittest import mock
from zoneinfo import ZoneInfo

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.availability.models import AvailabilityRule, Block
from apps.bookings.models import Booking, BookingSeries, BookingStatus
from apps.catalog.models import RentalRate, Service

LIMA = ZoneInfo("America/Lima")
DAY = timezone.now().astimezone(LIMA).date() + timedelta(days=5)


def at(hour, minute=0, day=DAY):
    return datetime.combine(day, time(hour, minute), tzinfo=LIMA)


@pytest.fixture
def booking(make_booking):
    return make_booking(
        starts_at=at(17), status=BookingStatus.CONFIRMED, price_snapshot=Decimal("60"), customer_confirmed_at=timezone.now()
    )


@pytest.fixture
def move(panel, booking):
    def _move(target=None, **data):
        body = {key: value.isoformat() if isinstance(value, datetime) else value for key, value in data.items()}
        return panel.post(reverse("panel-booking-move", kwargs={"pk": (target or booking).pk}), body, format="json")

    return _move


@pytest.fixture
def rental(service):
    service.kind, service.max_duration_minutes, service.reference_price = "rental", 180, Decimal("60")
    service.save()
    RentalRate.objects.create(
        service=service, weekdays=list(range(7)), starts_at=time(19), ends_at=time(0), price_per_hour=Decimal("80")
    )
    return service


def test_another_time_keeps_the_length_the_code_and_the_history(move, booking):
    code = booking.code
    response = move(starts_at=at(18, 30))

    assert response.status_code == 200, response.json()
    booking.refresh_from_db()
    assert (booking.starts_at, booking.ends_at) == (at(18, 30), at(19, 30))
    assert (booking.status, booking.code, booking.price_snapshot) == ("confirmed", code, Decimal("60"))
    assert booking.customer_confirmed_at is None
    event = response.json()["events"][-1]
    assert (event["from_status"], event["to_status"], event["actor"]) == ("confirmed", "confirmed", "business")
    assert datetime.fromisoformat(event["moved_from"]) == at(17)


def test_half_an_hour_more_overlapping_itself_is_fine(move, booking):
    assert move(starts_at=at(17), ends_at=at(18, 30)).json()["duration_minutes"] == 90


def test_by_the_hour_the_price_follows_unless_it_is_kept(move, booking, rental):
    assert move(starts_at=at(18), ends_at=at(20)).json()["price"] == "140.00"
    assert move(starts_at=at(19), ends_at=at(20), keep_price=True).json()["price"] == "140.00"


def test_what_was_paid_stays_and_says_whether_it_covers(move, booking, rental):
    Booking.objects.filter(pk=booking.pk).update(payment_status="paid", amount_paid=60)

    longer = move(starts_at=at(17), ends_at=at(19)).json()
    assert (longer["payment_status"], longer["amount_paid"], longer["balance"]) == ("deposit", "60.00", "60.00")
    shorter = move(starts_at=at(17), ends_at=at(18)).json()
    assert (shorter["payment_status"], shorter["balance"]) == ("paid", "0.00")


def test_it_can_go_to_another_space(move, business, other_resource):
    big = Service.objects.create(
        business=business, resource=other_resource, name="Grande", duration_minutes=60, reference_price=90
    )
    data = move(starts_at=at(17), service=big.pk).json()
    assert (data["resource"]["name"], data["service"]["name"], data["price"]) == ("Cancha 2", "Grande", "90.00")


def test_never_over_another_booking_nor_a_block(move, booking, make_booking, business):
    make_booking(starts_at=at(20), status=BookingStatus.CONFIRMED)
    Block.objects.create(business=business, starts_at=at(22), ends_at=at(23))

    assert move(starts_at=at(19, 30)).json()["code"] == "slot_unavailable"
    assert move(starts_at=at(21, 30)).json()["code"] == "slot_blocked"
    booking.refresh_from_db()
    assert booking.starts_at == at(17)


def test_nor_to_the_past_nor_ending_before_it_starts(move):
    assert move(starts_at=timezone.now() - timedelta(days=1)).status_code == 400
    assert move(starts_at=at(17), ends_at=at(16)).status_code == 409


@pytest.mark.parametrize("status", ["cancelled", "completed", "no_show", "expired"])
def test_one_that_is_over_stays_where_it_is(move, make_booking, status):
    over = make_booking(starts_at=at(9), status=status)
    assert move(over, starts_at=at(10)).status_code == 409


def test_one_under_way_can_be_made_longer(move, make_booking):
    start = timezone.now() - timedelta(minutes=30)
    current = make_booking(starts_at=start, status=BookingStatus.CONFIRMED)
    assert move(current, starts_at=start, ends_at=start + timedelta(minutes=90)).json()["duration_minutes"] == 90


def test_a_pending_one_goes_on_waiting_but_not_past_its_start(move, make_booking):
    now = timezone.now()
    pending = make_booking(starts_at=at(9), expires_at=now + timedelta(hours=2))
    soon = now + timedelta(hours=1)

    assert move(pending, starts_at=soon).json()["status"] == "pending"
    pending.refresh_from_db()
    assert pending.expires_at == soon
    assert now < pending.remind_at < soon


def test_a_date_of_a_weekly_deal_keeps_the_price_agreed(move, booking, rental, business, customer):
    series = BookingSeries.objects.create(
        business=business, customer=customer, service=rental, weekdays=[0], start_time=time(17), end_time=time(18),
        starts_on=DAY, ends_on=DAY, price=45,
    )  # fmt: skip
    Booking.objects.filter(pk=booking.pk).update(series=series, price_snapshot=45)
    assert move(starts_at=at(19), ends_at=at(21)).json()["price"] == "45.00"


def test_the_customer_is_told_the_new_time(move, django_capture_on_commit_callbacks):
    with mock.patch("apps.notifications.events._push_customer") as push:
        with django_capture_on_commit_callbacks(execute=True):
            move(starts_at=at(18))
        with django_capture_on_commit_callbacks(execute=True):
            move(starts_at=at(18))  # Nothing changes, nothing to say.
    assert push.call_count == 1
    assert push.call_args.args[0].starts_at == at(18)


def test_another_business_cannot_move_it(other_panel, booking, other_business, move):
    url = reverse("panel-booking-move", kwargs={"pk": booking.pk})
    assert other_panel.post(url, {"starts_at": at(18).isoformat()}, format="json").status_code == 404
    assert move(starts_at=at(18), service=999999).status_code == 404


# --- what the customer says -----------------------------------------------------------------


def test_the_message_reaches_the_business_and_nobody_else(api_client, panel, business, service, resource):
    for weekday in range(7):
        AvailabilityRule.objects.create(
            business=business, resource=resource, weekday=weekday, start_time=time(8), end_time=time(22)
        )
    made = api_client.post(
        reverse("public-create-booking", kwargs={"slug": business.slug}),
        {
            "service": service.pk,
            "starts_at": at(10).isoformat(),
            "customer": {"name": "Ana", "phone": "987654321"},
            "accepted_terms": True,
            "note": "  Es para mi hijo.\n Somos   10 ",
        },
        format="json",
    )

    assert made.status_code == 201, made.json()
    assert made.json()["note"] == "Es para mi hijo. Somos 10"
    booking = Booking.objects.get()
    assert panel.get(reverse("panel-booking", kwargs={"pk": booking.pk})).json()["customer_note"] == "Es para mi hijo. Somos 10"
    from apps.notifications.messages import push_body

    assert "hijo" not in push_body(booking)  # Not on a locked screen.


def test_a_message_has_a_limit(api_client, business, service):
    response = api_client.post(
        reverse("public-create-booking", kwargs={"slug": business.slug}),
        {
            "service": service.pk,
            "starts_at": at(10).isoformat(),
            "customer": {"name": "Ana", "phone": "987654321"},
            "accepted_terms": True,
            "note": "x" * 301,
        },
        format="json",
    )
    assert response.status_code == 400 and "note" in response.json()
