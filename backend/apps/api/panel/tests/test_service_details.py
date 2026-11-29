from datetime import time

from django.urls import reverse
from rest_framework.test import APIClient

from apps.availability.models import AvailabilityRule


def create(panel, **data):
    return panel.post(reverse("panel-services"), data, format="json")


def public_service(business):
    data = APIClient().get(reverse("public-business", kwargs={"slug": business.slug})).json()
    return data["resources"][0]["services"][0]


def test_a_service_says_what_it_is_and_what_it_includes(panel, business, resource):
    response = create(
        panel,
        resource_id=resource.id,
        name="Hydrafacial",
        duration_minutes=60,
        description="  Limpieza   profunda de la piel. ",
        includes="Limpieza\n\n  Exfoliación  \nMascarilla\n",
    )

    assert response.status_code == 201
    assert response.json()["description"] == "Limpieza profunda de la piel."
    assert response.json()["includes"] == "Limpieza\nExfoliación\nMascarilla"

    seen = public_service(business)
    assert seen["description"] == "Limpieza profunda de la piel."
    assert seen["includes"] == ["Limpieza", "Exfoliación", "Mascarilla"]


def test_both_are_optional(panel, business, resource):
    create(panel, resource_id=resource.id, name="Alquiler 1 hora", duration_minutes=60)

    seen = public_service(business)
    assert seen["description"] == ""
    assert seen["includes"] == []


def test_at_most_eight_things_it_includes_each_short(panel, resource):
    too_many = create(panel, resource_id=resource.id, name="A", includes="\n".join(f"Cosa {n}" for n in range(9)))
    too_long = create(panel, resource_id=resource.id, name="B", includes="x" * 81)

    assert too_many.status_code == 400
    assert "hasta 8" in too_many.json()["includes"][0]
    assert too_long.status_code == 400
    assert "80" in too_long.json()["includes"][0]


def test_the_owner_reads_spaces_not_resources_in_the_errors(panel, resource):
    missing = create(panel, name="Sin espacio")
    duplicate = panel.post(reverse("panel-resources"), {"name": resource.name}, format="json")

    assert missing.json()["resource_id"] == ["Elige en qué espacio se atiende."]
    assert "espacio" in duplicate.json()["name"][0]


def test_each_space_says_whether_it_has_hours(panel, business, resource, other_resource):
    AvailabilityRule.objects.create(
        business=business, resource=resource, weekday=0, start_time=time(8), end_time=time(12)
    )

    listed = {item["name"]: item["has_hours"] for item in panel.get(reverse("panel-resources")).json()["results"]}
    one = panel.get(reverse("panel-resource", kwargs={"pk": other_resource.pk})).json()

    assert listed == {resource.name: True, other_resource.name: False}
    assert one["has_hours"] is False
