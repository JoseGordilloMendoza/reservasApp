"""The public API of booking by time (D135)."""

from datetime import time
from decimal import Decimal

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.bookings.models import Booking
from apps.bookings.tests.helpers import MON, at, open_mondays
from apps.catalog.models import RentalRate, Service


@pytest.fixture
def api(db):
    return APIClient()


@pytest.fixture
def rental(business, resource):
    open_mondays(business, resource, start=time(16), end=time(22))
    service = Service.objects.create(
        business=business,
        resource=resource,
        name="Alquiler",
        kind=Service.Kind.RENTAL,
        duration_minutes=60,
        max_duration_minutes=180,
        block_minutes=30,
        reference_price=Decimal("80.00"),
    )
    RentalRate.objects.create(
        service=service, weekdays=[0, 1, 2, 3, 4], starts_at=time(18), ends_at=time(0), price_per_hour=Decimal("120")
    )
    return service


def day(api, business, rental, **params):
    query = {"resource": rental.resource_id, "service": rental.pk, "date": MON.isoformat(), **params}
    return api.get(reverse("public-rental-day", kwargs={"slug": business.slug}), query)


def test_the_profile_tells_how_a_rental_is_booked_and_priced(api, business, rental):
    response = api.get(reverse("public-business", kwargs={"slug": business.slug}))

    service = response.json()["resources"][0]["services"][0]
    assert service["kind"] == "rental"
    assert service["duration_minutes"] == 60 and service["max_duration_minutes"] == 180
    assert service["block_minutes"] == 30
    assert service["reference_price"] == "80.00"
    assert service["rates"] == [
        {"weekdays": [0, 1, 2, 3, 4], "starts_at": "18:00:00", "ends_at": "00:00:00", "price_per_hour": "120.00"}
    ]


def test_the_day_lists_blocks_and_starts_with_their_ends_and_prices(api, business, rental):
    response = day(api, business, rental)

    assert response.status_code == 200
    body = response.json()
    assert body["block_minutes"] == 30
    assert len(body["blocks"]) == 12 and {b["state"] for b in body["blocks"]} == {"free"}
    first = body["starts"][0]
    assert first["starts_at"] == at(MON, 16).isoformat().replace("+00:00", "Z")
    assert [e["price"] for e in first["ends"]] == ["80.00", "120.00", "160.00", "220.00", "280.00"]


def test_the_day_is_only_for_rentals(api, business, service, rental):
    response = day(api, business, rental, service=service.pk)

    assert response.status_code == 400


def test_a_customer_books_a_chosen_end(api, business, rental):
    response = api.post(
        reverse("public-create-booking", kwargs={"slug": business.slug}),
        {
            "service": rental.pk,
            "starts_at": at(MON, 16).isoformat(),
            "ends_at": at(MON, 18, 30).isoformat(),
            "customer": {"name": "Ana", "phone": "987654321"},
            "accepted_terms": True,
        },
        format="json",
    )

    assert response.status_code == 201, response.json()
    booking = Booking.objects.get()
    assert booking.ends_at == at(MON, 18, 30)
    assert booking.price_snapshot == Decimal("220.00")


def test_an_end_that_is_not_offered_is_a_conflict(api, business, rental):
    response = api.post(
        reverse("public-create-booking", kwargs={"slug": business.slug}),
        {
            "service": rental.pk,
            "starts_at": at(MON, 16).isoformat(),
            "ends_at": at(MON, 16, 30).isoformat(),
            "customer": {"name": "Ana", "phone": "987654321"},
            "accepted_terms": True,
        },
        format="json",
    )

    assert response.status_code == 409
    assert not Booking.objects.exists()


def test_blocks_mode_allows_non_contiguous_slots_linked_by_series(api, business, rental):
    business.settings = {**business.settings, "booking_mode": "blocks", "default_block_minutes": 30}
    business.save(update_fields=["settings"])

    response = api.post(
        reverse("public-create-booking", kwargs={"slug": business.slug}),
        {
            "service": rental.pk,
            "slots": [
                {"starts_at": at(MON, 16).isoformat(), "ends_at": at(MON, 16, 30).isoformat()},
                {"starts_at": at(MON, 16, 30).isoformat(), "ends_at": at(MON, 17).isoformat()},
                {"starts_at": at(MON, 19).isoformat(), "ends_at": at(MON, 19, 30).isoformat()},
            ],
            "customer": {"name": "Ana", "phone": "987654321"},
            "accepted_terms": True,
        },
        format="json",
    )

    assert response.status_code == 201, response.json()
    body = response.json()
    assert Booking.objects.count() == 2
    bookings = list(Booking.objects.order_by("starts_at"))
    assert bookings[0].series_id is not None
    assert bookings[0].series_id == bookings[1].series_id
    assert len(body["series_bookings"]) == 2
    assert body["total_duration_minutes"] == 90
    assert body["total_price"] == "140.00"

