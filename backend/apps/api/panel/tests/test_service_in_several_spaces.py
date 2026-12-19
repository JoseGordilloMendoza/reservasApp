"""The same service in several spaces at once (D143)."""

import pytest
from django.urls import reverse

from apps.catalog.models import Resource, Service

URL = "panel-services"


@pytest.fixture
def courts(business):
    return [Resource.objects.create(business=business, name=f"Cancha {n}") for n in (11, 12, 13)]


def rental(resource, **changes):
    return {
        "resource_id": resource.pk,
        "name": "Alquiler",
        "kind": "rental",
        "duration_minutes": 60,
        "max_duration_minutes": 180,
        "reference_price": "60.00",
        "rates": [{"weekdays": [0, 1], "starts_at": "19:00", "ends_at": "00:00", "price_per_hour": "80.00"}],
        **changes,
    }


def test_one_form_makes_a_service_of_its_own_in_each_space(panel, courts):
    response = panel.post(
        reverse(URL), rental(courts[0], also_in=[court.pk for court in courts]), format="json"
    )

    assert response.status_code == 201, response.json()
    services = Service.objects.order_by("resource_id")
    assert [service.resource for service in services] == courts
    assert {(s.kind, s.duration_minutes, str(s.reference_price), s.search_name) for s in services} == {
        ("rental", 60, "60.00", "alquiler")
    }
    assert [str(service.rates.get().price_per_hour) for service in services] == ["80.00"] * 3

    # Each goes its own way from then on.
    panel.patch(reverse("panel-service", kwargs={"pk": services[1].pk}), {"reference_price": "90.00"}, format="json")
    assert [str(price) for price in Service.objects.order_by("resource_id").values_list("reference_price", flat=True)] == [
        "60.00", "90.00", "60.00",
    ]  # fmt: skip


def test_a_space_of_another_business_stops_it_all(panel, other_business, courts):
    foreign = Resource.objects.create(business=other_business, name="Ajena")

    response = panel.post(reverse(URL), rental(courts[0], also_in=[foreign.pk]), format="json")

    assert response.status_code == 400
    assert "also_in" in response.json()
    assert not Service.objects.exists()


def test_editing_one_does_not_make_copies(panel, courts):
    made = panel.post(reverse(URL), rental(courts[0]), format="json").json()
    panel.patch(
        reverse("panel-service", kwargs={"pk": made["id"]}), {"name": "Otro", "also_in": [courts[1].pk]}, format="json"
    )
    assert Service.objects.count() == 1
