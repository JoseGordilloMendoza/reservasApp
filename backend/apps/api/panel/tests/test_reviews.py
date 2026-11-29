from datetime import timedelta

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.bookings.models import BookingStatus
from apps.bookings.tests.helpers import NOW
from apps.reviews.models import Review


@pytest.fixture
def review(business, make_booking):
    booking = make_booking(starts_at=NOW - timedelta(days=2), status=BookingStatus.COMPLETED, verified=True)
    return Review.objects.create(business=business, booking=booking, rating=4, comment="Bien", author_name="Ana R.")


def test_the_owner_sees_the_reviews_with_the_booking_they_are_about(panel, review):
    (item,) = panel.get(reverse("panel-reviews")).json()["results"]

    assert item["rating"] == 4
    assert item["author_name"] == "Ana R."
    assert item["hidden"] is False
    assert item["booking"]["code"] == review.booking.code
    assert item["booking"]["service"] == "Alquiler 1 hora"


def test_the_owner_answers_in_public_and_can_change_or_remove_the_answer(panel, review):
    url = reverse("panel-review-reply", kwargs={"pk": review.pk})

    answered = panel.put(url, {"reply": "  Gracias,   vuelve pronto "}, format="json").json()
    assert answered["reply"] == "Gracias, vuelve pronto"
    assert answered["replied_at"] is not None
    reviews = APIClient().get(reverse("public-reviews", kwargs={"slug": review.business.slug})).json()["results"]
    assert reviews[0]["reply"] == "Gracias, vuelve pronto"

    removed = panel.put(url, {"reply": ""}, format="json").json()
    assert removed["reply"] == ""
    assert removed["replied_at"] is None


def test_the_owner_cannot_remove_a_review(panel, review):
    # There is no way to delete or hide it from the panel (RN-102).
    assert panel.delete(reverse("panel-review-reply", kwargs={"pk": review.pk})).status_code == 405
    assert Review.objects.filter(pk=review.pk).exists()


def test_another_business_cannot_see_or_answer_them(other_panel, review):
    assert other_panel.get(reverse("panel-reviews")).json()["results"] == []
    response = other_panel.put(reverse("panel-review-reply", kwargs={"pk": review.pk}), {"reply": "x"}, format="json")
    assert response.status_code == 404
