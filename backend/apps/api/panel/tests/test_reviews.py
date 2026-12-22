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


def test_the_owner_cannot_delete_a_review(panel, review):
    # Hiding it is the owner's way (D149); the review itself stays, and can be shown again.
    assert panel.delete(reverse("panel-review-reply", kwargs={"pk": review.pk})).status_code == 405
    assert Review.objects.filter(pk=review.pk).exists()


def _public(review):
    return APIClient().get(reverse("public-reviews", kwargs={"slug": review.business.slug})).json()


def test_the_owner_hides_a_review_from_the_page_and_its_count_then_shows_it_again(panel, review):
    url = reverse("panel-review-visibility", kwargs={"pk": review.pk})

    hidden = panel.put(url, {"hidden": True}, format="json").json()
    assert hidden["hidden_by_business"] is True
    assert _public(review)["results"] == []
    assert _public(review)["count"] == 0
    # The owner still sees it, marked, to show it again.
    (item,) = panel.get(reverse("panel-reviews")).json()["results"]
    assert item["hidden_by_business"] is True

    shown = panel.put(url, {"hidden": False}, format="json").json()
    assert shown["hidden_by_business"] is False
    assert _public(review)["count"] == 1


def test_what_the_team_hid_stays_hidden_whatever_the_owner_sends(panel, review):
    Review.objects.filter(pk=review.pk).update(hidden=True, hidden_reason="Ofensiva")

    panel.put(reverse("panel-review-visibility", kwargs={"pk": review.pk}), {"hidden": False}, format="json")

    assert _public(review)["results"] == []


def test_another_business_cannot_hide_them(other_panel, review):
    url = reverse("panel-review-visibility", kwargs={"pk": review.pk})
    assert other_panel.put(url, {"hidden": True}, format="json").status_code == 404
    assert Review.objects.get(pk=review.pk).hidden_by_business is False


def test_another_business_cannot_see_or_answer_them(other_panel, review):
    assert other_panel.get(reverse("panel-reviews")).json()["results"] == []
    response = other_panel.put(reverse("panel-review-reply", kwargs={"pk": review.pk}), {"reply": "x"}, format="json")
    assert response.status_code == 404
