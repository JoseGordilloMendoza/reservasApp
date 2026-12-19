"""Regular customers (D141), through the panel."""

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from unittest import mock
from zoneinfo import ZoneInfo

import pytest
from django.core import mail
from django.urls import reverse
from django.utils import timezone

from apps.availability.models import AvailabilityRule, Block
from apps.bookings import series as deals
from apps.bookings import services
from apps.bookings.models import Booking, BookingSeries, BookingStatus
from apps.catalog.models import RentalRate

LIMA = ZoneInfo("America/Lima")


def next_monday():
    today = timezone.now().astimezone(LIMA).date()
    return today + timedelta(days=7 + (7 - today.weekday()) % 7)


MON = next_monday()


def at(day, hour, minute=0):
    return datetime.combine(day, time(hour, minute), tzinfo=LIMA)


@pytest.fixture
def body(service):
    service.reference_price = Decimal("60.00")
    service.save()
    return {
        "service": service.pk,
        "weekdays": [0],
        "start_time": "18:00",
        "end_time": "19:30",
        "starts_on": str(MON),
        "ends_on": str(MON + timedelta(weeks=3)),
        "customer": {"name": "Prof. Luis", "phone": "987 654 321"},
    }


@pytest.fixture
def create(panel, body):
    def _create(**changes):
        return panel.post(reverse("panel-series-list"), {**body, **changes}, format="json")

    return _create


def test_books_the_same_time_every_week_confirmed(create, body):
    response = create()

    assert response.status_code == 201, response.json()
    data = response.json()
    assert (data["remaining"], data["weekdays"], data["owed"]) == (4, [0], "0.00")
    bookings = list(Booking.objects.order_by("starts_at"))
    assert [b.starts_at for b in bookings] == [at(MON + timedelta(weeks=n), 18) for n in range(4)]
    assert {(b.status, b.source, b.duration_snapshot, str(b.price_snapshot)) for b in bookings} == {
        ("confirmed", "business", 90, "60.00")
    }
    assert len({b.code for b in bookings}) == 4
    assert all(str(b.series_id) == data["id"] for b in bookings)


def test_the_agreed_price_replaces_the_usual_one(create):
    create(price="45.00")
    assert {str(b.price_snapshot) for b in Booking.objects.all()} == {"45.00"}


def test_by_time_each_date_costs_what_its_hours_cost(create, service):
    service.kind, service.max_duration_minutes = "rental", 180
    service.save()
    RentalRate.objects.create(
        service=service, weekdays=[0], starts_at=time(19), ends_at=time(0), price_per_hour=Decimal("80")
    )
    create()
    # An hour by day and half an hour by night.
    assert {str(b.price_snapshot) for b in Booking.objects.all()} == {"100.00"}


def test_it_may_end_after_midnight(create):
    create(start_time="23:00", end_time="01:00", ends_on=str(MON))
    booking = Booking.objects.get()
    assert booking.ends_at == at(MON + timedelta(days=1), 1)


def test_a_taken_date_stops_everything_until_the_owner_has_seen_it(panel, create, body, make_booking, resource, business):
    taken, closed = MON + timedelta(weeks=1), MON + timedelta(weeks=2)
    make_booking(starts_at=at(taken, 19), status=BookingStatus.CONFIRMED)
    Block.objects.create(business=business, starts_at=at(closed, 0), ends_at=at(closed, 23))

    plan = {key: body[key] for key in body if key != "customer"}
    dates = panel.post(reverse("panel-series-plan"), plan, format="json").json()
    assert [each["state"] for each in dates] == ["free", "taken", "blocked", "free"]

    refused = create(skip=[str(taken)])
    assert (refused.status_code, refused.json()["code"]) == (409, "series_conflict")
    assert not BookingSeries.objects.exists() and Booking.objects.count() == 1

    assert create(skip=[str(taken), str(closed)]).json()["remaining"] == 2


def test_the_owner_may_leave_out_a_free_date(create):
    assert create(skip=[str(MON)]).json()["remaining"] == 3


def test_a_hold_that_ran_out_does_not_get_in_the_way(create, make_booking):
    stale = make_booking(starts_at=at(MON, 18), expires_at=timezone.now() - timedelta(minutes=1))
    assert create().status_code == 201
    stale.refresh_from_db()
    assert stale.status == BookingStatus.EXPIRED


@pytest.mark.parametrize(
    "change",
    [
        {"ends_on": str(MON - timedelta(days=1))},
        {"ends_on": str(MON + timedelta(days=500))},
        {"weekdays": list(range(7)), "ends_on": str(MON + timedelta(days=200))},
        {"weekdays": [1], "ends_on": str(MON)},
        {"weekdays": []},
        {"end_time": "18:00"},
        {"billing": "month"},
        {"price": "-1"},
        {"customer": {"name": "X", "phone": "123"}},
    ],
)
def test_a_deal_that_makes_no_sense_is_refused(create, change):
    assert create(**change).status_code == 400
    assert not BookingSeries.objects.exists()


def test_the_customer_is_not_written_to_once_per_date(create, django_capture_on_commit_callbacks, body):
    with django_capture_on_commit_callbacks(execute=True):
        create(customer={**body["customer"], "email": "luis@example.com"})
    assert mail.outbox == []


# --- paying --------------------------------------------------------------------------------


def summary_at(series_id, moment):
    from apps.api.panel.series import series_of

    series = BookingSeries.objects.get(pk=series_id)
    return deals.summary(series_of(series.business).get(pk=series_id), now=moment)


def test_by_date_only_what_is_gone_is_owed(create):
    series_id = create().json()["id"]
    first = Booking.objects.order_by("starts_at").first()
    later = at(MON + timedelta(weeks=1, days=1), 12)

    assert summary_at(series_id, later).owed == Decimal("120.00")
    services.update_record(first, payment_status="paid", amount_paid=Decimal("60.00"))
    assert summary_at(series_id, later).owed == Decimal("60.00")


def test_by_month_the_payment_is_kept_in_the_deal(panel, create):
    data = create(billing="month", price="200.00", ends_on=str(MON + timedelta(weeks=8))).json()
    assert {b.price_snapshot for b in Booking.objects.all()} == {None}
    assert all(b["paid_by_month"] and b["balance"] is None for b in data["bookings"])
    assert sum(month["dates"] for month in data["months"]) == 9

    url = reverse("panel-series-payments", kwargs={"pk": data["id"]})
    paid = panel.put(url, {"month": str(MON), "amount": "150.00", "method": "yape"}, format="json").json()
    month = next(m for m in paid["months"] if m["month"] == str(MON.replace(day=1)))
    assert (month["amount_paid"], month["balance"], month["method"]) == ("150.00", "50.00", "yape")
    assert summary_at(data["id"], at(MON, 23)).owed == Decimal("50.00")

    # They agreed that was all for that month.
    less = panel.put(url, {"month": str(MON), "amount": "150.00", "settled": True}, format="json").json()
    month = next(m for m in less["months"] if m["month"] == str(MON.replace(day=1)))
    assert (month["settled"], month["balance"], month["amount_paid"]) == (True, "0.00", "150.00")

    undone = panel.put(url, {"month": str(MON), "amount": "0"}, format="json").json()
    assert next(m for m in undone["months"] if m["month"] == str(MON.replace(day=1)))["amount_paid"] == "0.00"


def test_a_deal_paid_by_date_has_no_monthly_payment(panel, create):
    url = reverse("panel-series-payments", kwargs={"pk": create().json()["id"]})
    assert panel.put(url, {"month": str(MON), "amount": "10"}, format="json").status_code == 400


def test_the_list_of_what_is_owed_is_not_filled_with_dates_to_come(panel, create, make_booking):
    create()
    single = make_booking(status=BookingStatus.CONFIRMED)
    url = reverse("panel-bookings")

    owed = panel.get(url, {"balance": "true"}).json()["results"]

    assert [each["id"] for each in owed] == [single.pk]
    assert panel.get(url).json()["count"] == 5


# --- changes -------------------------------------------------------------------------------


def test_one_date_can_be_cancelled_like_any_booking(panel, create):
    data = create().json()
    booking = data["bookings"][1]
    panel.post(reverse("panel-booking-cancel", kwargs={"pk": booking["id"]}))

    assert panel.get(reverse("panel-series", kwargs={"pk": data["id"]})).json()["remaining"] == 3


def test_ending_it_frees_the_dates_from_then_on(panel, create):
    data = create().json()
    day = MON + timedelta(weeks=2)

    response = panel.post(reverse("panel-series-cancel", kwargs={"pk": data["id"]}), {"from_date": str(day)}, format="json")

    assert response.json() == {"cancelled": 2}
    after = panel.get(reverse("panel-series", kwargs={"pk": data["id"]})).json()
    assert (after["remaining"], after["ends_on"], after["ending_soon"]) == (2, str(day - timedelta(days=1)), False)
    assert create(starts_on=str(day)).status_code == 201


def test_renewing_goes_on_with_the_same_deal(panel, create):
    data = create(price="45.00").json()
    until = MON + timedelta(weeks=5)

    renewed = panel.post(reverse("panel-series-extend", kwargs={"pk": data["id"]}), {"ends_on": str(until)}, format="json")

    assert renewed.status_code == 200, renewed.json()
    assert (renewed.json()["remaining"], renewed.json()["ends_on"]) == (6, str(until))
    assert {str(b.price_snapshot) for b in Booking.objects.all()} == {"45.00"}


def test_near_the_end_it_asks_once_whether_to_renew(panel, create):
    data = create(ends_on=str(MON + timedelta(weeks=1))).json()
    assert data["ending_soon"] is True

    answered = panel.patch(reverse("panel-series", kwargs={"pk": data["id"]}), {"renewal_off": True}, format="json")
    assert answered.json()["ending_soon"] is False


# --- who -----------------------------------------------------------------------------------


def test_another_business_sees_and_touches_nothing(panel, other_panel, create, body):
    pk = create().json()["id"]
    assert other_panel.get(reverse("panel-series-list")).json() == []
    for name, data in (
        ("panel-series-extend", {"ends_on": str(MON + timedelta(weeks=9))}),
        ("panel-series-cancel", {"from_date": str(MON)}),
    ):
        assert other_panel.post(reverse(name, kwargs={"pk": pk}), data, format="json").status_code == 404
    assert other_panel.get(reverse("panel-series", kwargs={"pk": pk})).status_code == 404
    # Nor can it book on a service that is not its own.
    assert other_panel.post(reverse("panel-series-list"), body, format="json").status_code == 404


def test_a_regular_customer_can_still_book_online(create, business, service, resource):
    for weekday in range(7):
        AvailabilityRule.objects.create(
            business=business, resource=resource, weekday=weekday, start_time=time(8), end_time=time(22)
        )
    create(weekdays=[0, 2], ends_on=str(MON + timedelta(weeks=3)))
    day = MON + timedelta(days=1)

    with mock.patch("apps.bookings.services._notify_after_commit"):
        booking, _ = services.create_booking(
            business=business, service=service, starts_at=at(day, 10), customer_name="Prof. Luis",
            customer_phone="987654321", customer_email="",
        )  # fmt: skip
    assert booking.series_id is None


def test_the_dates_shown_are_calendar_dates(panel, body):
    plan = {key: body[key] for key in body if key != "customer"}
    dates = panel.post(reverse("panel-series-plan"), plan, format="json").json()
    assert [date.fromisoformat(each["date"]).weekday() for each in dates] == [0, 0, 0, 0]
