"""Finding a business by a service it offers (D131): "hydrafacial" finds the spa that offers it."""

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.businesses.models import Business
from apps.catalog.models import Resource, Service


@pytest.fixture
def api(db):
    return APIClient()


def shop(name, *services, listed=True):
    business = Business.objects.create(name=name, slug=name.lower().replace(" ", "-"), listed=listed)
    resource = Resource.objects.create(business=business, name="Sala")
    for service in services:
        Service.objects.create(business=business, resource=resource, name=service, duration_minutes=60)
    return business


def search(api, q):
    return [(item["slug"], item["matched_service"]) for item in api.get(reverse("public-search"), {"q": q}).json()["results"]]


def test_a_business_is_found_by_a_service_it_offers_and_says_which(api):
    shop("Spa Luna", "Hydrafacial", "Masaje relajante")

    assert search(api, "hydra") == [("spa-luna", "Hydrafacial")]
    assert search(api, "MASAJE") == [("spa-luna", "Masaje relajante")]


def test_accents_do_not_matter_in_service_names(api):
    shop("Clinica Sur", "Evaluación clínica")

    assert search(api, "evaluacion clinica") == [("clinica-sur", "Evaluación clínica")]


def test_a_match_by_name_comes_first_and_says_no_service(api):
    shop("Masajes Arequipa", "Descontracturante")
    shop("Spa Luna", "Masaje relajante")

    assert search(api, "masaje") == [("masajes-arequipa", None), ("spa-luna", "Masaje relajante")]


def test_a_business_is_listed_once_even_with_several_matching_services(api):
    shop("Spa Luna", "Masaje relajante", "Masaje de piedras")

    assert search(api, "masaje") == [("spa-luna", "Masaje de piedras")]


def test_an_inactive_service_or_space_or_an_unlisted_business_is_not_found(api):
    hidden = shop("Spa Oculto", "Hydrafacial", listed=False)
    off = shop("Spa Apagado", "Hydrafacial")
    Service.objects.filter(business=off).update(is_active=False)
    closed = shop("Spa Cerrado", "Hydrafacial")
    Resource.objects.filter(business=closed).update(is_active=False)

    assert search(api, "hydrafacial") == []
    assert hidden.slug and off.slug and closed.slug


def test_renaming_a_service_keeps_its_search_name_current(api):
    business = shop("Spa Luna", "Facial")
    service = Service.objects.get(business=business)
    service.name = "Limpieza profunda"
    service.save(update_fields=["name"])

    assert search(api, "limpieza") == [("spa-luna", "Limpieza profunda")]
    assert search(api, "facial") == []
