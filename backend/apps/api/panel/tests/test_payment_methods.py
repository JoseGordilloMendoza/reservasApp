from django.urls import reverse
from rest_framework.test import APIClient


def test_the_owner_saves_them_and_customers_see_them_on_the_page(panel, business):
    response = panel.patch(
        reverse("panel-business"), {"payment_methods": {"plin": {"phone": "912345678", "holder": "Ana"}, "cash": True}}, format="json"
    )

    assert response.status_code == 200
    assert response.json()["payment_methods"] == {"plin": {"phone": "+51912345678", "holder": "Ana"}, "cash": True}
    page = APIClient().get(reverse("public-business", kwargs={"slug": business.slug})).json()
    assert page["payment_methods"]["cash"] is True


def test_a_wrong_number_is_reported_on_its_field(panel):
    response = panel.patch(reverse("panel-business"), {"payment_methods": {"yape": {"phone": "12"}}}, format="json")

    assert response.status_code == 400
    assert "yape.phone" in response.json()["payment_methods"]
