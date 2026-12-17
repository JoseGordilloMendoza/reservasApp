"""Setting up a service booked by time from the panel (D135)."""

from datetime import time
from decimal import Decimal

from django.urls import reverse

from apps.bookings.models import Booking
from apps.bookings.tests.helpers import MON, NOW, at
from apps.catalog.models import RentalRate, Service

NIGHT = {"weekdays": [0, 1, 2, 3, 4], "starts_at": "18:00", "ends_at": "00:00", "price_per_hour": "120.00"}


def create(panel, resource, **data):
    body = {"resource_id": resource.pk, "name": "Alquiler", "kind": "rental", "duration_minutes": 60, **data}
    return panel.post(reverse("panel-services"), body, format="json")


def detail(pk):
    return reverse("panel-service", kwargs={"pk": pk})


def test_a_new_service_is_by_appointment_unless_said(panel, resource):
    response = panel.post(
        reverse("panel-services"), {"resource_id": resource.pk, "name": "Corte", "duration_minutes": 30}, format="json"
    )

    assert response.status_code == 201
    assert response.json()["kind"] == "fixed"


def test_a_rental_with_its_rates(panel, resource):
    response = create(panel, resource, reference_price="80.00", rates=[NIGHT])

    assert response.status_code == 201, response.json()
    body = response.json()
    assert body["kind"] == "rental"
    assert body["block_minutes"] == 30
    assert body["max_duration_minutes"] == 180  # three hours unless said
    assert body["rates"] == [{**NIGHT, "starts_at": "18:00:00", "ends_at": "00:00:00"}]
    assert RentalRate.objects.get().weekdays == [0, 1, 2, 3, 4]


def test_sending_the_rates_replaces_them_all(panel, resource):
    service_id = create(panel, resource, rates=[NIGHT]).json()["id"]
    weekend = {"weekdays": [6, 5], "starts_at": "08:00", "ends_at": "12:00", "price_per_hour": "90"}

    response = panel.patch(detail(service_id), {"rates": [weekend]}, format="json")

    assert response.status_code == 200
    rate = RentalRate.objects.get()
    assert rate.weekdays == [5, 6] and rate.starts_at == time(8)


def test_lengths_must_be_whole_blocks(panel, resource):
    response = create(panel, resource, duration_minutes=45, max_duration_minutes=100)

    assert response.status_code == 400
    assert set(response.json()) >= {"duration_minutes", "max_duration_minutes"}


def test_the_longest_cannot_be_below_the_shortest(panel, resource):
    response = create(panel, resource, duration_minutes=120, max_duration_minutes=60)

    assert response.status_code == 400
    assert "max_duration_minutes" in response.json()


def test_rates_that_overlap_on_a_day_are_refused(panel, resource):
    evening = {"weekdays": [4], "starts_at": "17:00", "ends_at": "19:00", "price_per_hour": "100"}

    response = create(panel, resource, rates=[NIGHT, evening])

    assert response.status_code == 400
    assert "viernes" in str(response.json()["rates"])


def test_a_rate_must_end_after_it_starts(panel, resource):
    late = {"weekdays": [5], "starts_at": "22:00", "ends_at": "02:00", "price_per_hour": "100"}

    response = create(panel, resource, rates=[late])

    assert response.status_code == 400


def test_a_fixed_service_has_no_rates(panel, resource):
    response = create(panel, resource, kind="fixed", rates=[NIGHT])

    assert response.status_code == 400
    assert "rates" in response.json()


def test_back_to_fixed_drops_the_rates(panel, resource):
    service_id = create(panel, resource, rates=[NIGHT]).json()["id"]

    response = panel.patch(detail(service_id), {"kind": "fixed"}, format="json")

    assert response.status_code == 200
    assert not RentalRate.objects.exists()


def test_the_business_books_a_rental_with_its_own_end(panel, business, resource, monkeypatch):
    from django.utils import timezone

    monkeypatch.setattr(timezone, "now", lambda: NOW)
    service = Service.objects.create(
        business=business,
        resource=resource,
        name="Alquiler",
        kind=Service.Kind.RENTAL,
        duration_minutes=60,
        max_duration_minutes=180,
        reference_price=Decimal("80"),
    )

    response = panel.post(
        reverse("panel-bookings"),
        {
            "service": service.pk,
            "starts_at": at(MON, 10).isoformat(),
            "ends_at": at(MON, 11, 45).isoformat(),
            "customer": {"name": "Ana", "phone": "987654321"},
        },
        format="json",
    )

    assert response.status_code == 201, response.json()
    booking = Booking.objects.get()
    assert booking.ends_at == at(MON, 11, 45)
    assert booking.price_snapshot == Decimal("140.00")
