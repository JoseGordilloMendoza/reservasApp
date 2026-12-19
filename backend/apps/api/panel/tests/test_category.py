import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.businesses.models import Business


@pytest.mark.parametrize(("business_type", "category"), [("court", "canchas"), ("psychologist", "psicologia"), ("generic", "otros")])
def test_a_new_business_starts_in_the_category_of_its_type(db, business_type, category):
    business = Business.objects.create(slug=f"n-{business_type}", name="Nuevo", business_type=business_type)

    assert business.category == category


def test_the_owner_chooses_the_category_and_customers_see_it(panel, business):
    response = panel.patch(reverse("panel-business"), {"category": "barberia"}, format="json")

    assert response.status_code == 200
    assert response.json()["category"] == "barberia"
    public = APIClient().get(reverse("public-business", kwargs={"slug": business.slug})).json()
    assert public["category"] == "barberia"


def test_only_a_category_from_the_list(panel, business):
    response = panel.patch(reverse("panel-business"), {"category": "casino"}, format="json")

    assert response.status_code == 400
    assert response.json()["category"] == ["Elige una categoría de la lista."]


def test_the_directory_cards_carry_the_category(business):
    business.listed = True
    business.category = "spa"
    business.save()

    cards = APIClient().get(reverse("public-directory")).json()["results"]

    assert cards[0]["category"] == "spa"
