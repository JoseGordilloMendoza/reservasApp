"""Reviews (D123, RN-99 to RN-104): only someone who went, booked with Google, and proves it again."""

from datetime import timedelta

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.google import InvalidGoogleToken
from apps.bookings.models import BookingStatus
from apps.bookings.services import hash_token
from apps.bookings.tests.helpers import NOW
from apps.customers.models import Customer
from apps.reviews.models import Review
from apps.reviews.services import author_name

TOKEN = "tok-rosa"
ROSA = {"sub": "google-rosa", "email": "rosa@gmail.com", "email_verified": True}


@pytest.fixture
def api(db):
    return APIClient()


@pytest.fixture
def google_says(monkeypatch):
    """What Google answers about the credential sent: claims, or an error."""

    def _set(result):
        def fake(credential):
            if isinstance(result, Exception):
                raise result
            return result

        monkeypatch.setattr("apps.api.public.views.verify_google_credential", fake)

    _set(ROSA)
    return _set


@pytest.fixture
def went(make_booking, customer):
    """A booking Rosa made with Google two days ago, and that the business marked as completed."""
    customer.name = "Rosa Quispe Mamani"
    customer.google_sub = "google-rosa"
    customer.save()
    return make_booking(
        starts_at=NOW - timedelta(days=2),
        status=BookingStatus.COMPLETED,
        verified=True,
        manage_token_hash=hash_token(TOKEN),
    )


def write(api, rating=5, comment="Muy buena cancha", token=TOKEN):
    return api.put(
        reverse("public-booking-review", kwargs={"token": token}),
        {"google_credential": "cred", "rating": rating, "comment": comment},
        format="json",
    )


def ticket(api, token=TOKEN):
    return api.get(reverse("public-booking", kwargs={"token": token})).json()


def page_reviews(api, business):
    return api.get(reverse("public-reviews", kwargs={"slug": business.slug})).json()


def test_someone_who_went_and_booked_with_google_writes_a_review(api, went, business, google_says):
    assert ticket(api)["can_review"] is True

    response = write(api, rating=4, comment="  Buena   cancha,\n  buenas luces ")

    assert response.status_code == 200
    review = response.json()["review"]
    assert review["rating"] == 4
    assert review["comment"] == "Buena cancha,\nbuenas luces"
    # First name and initial only, never how to reach them (RN-101).
    assert review["author_name"] == "Rosa Q."
    assert "phone" not in review and "email" not in review
    assert page_reviews(api, business)["results"][0]["author_name"] == "Rosa Q."


def test_one_review_per_booking_writing_again_changes_it(api, went, google_says):
    write(api, rating=3)
    write(api, rating=5, comment="Mejoró")

    assert Review.objects.count() == 1
    assert Review.objects.get().rating == 5


@pytest.mark.parametrize(
    "change",
    [
        {"status": BookingStatus.CONFIRMED},  # did not go yet
        {"status": BookingStatus.NO_SHOW},
        {"verified": False},  # booked without Google
        {"starts_at": NOW - timedelta(days=31)},  # more than 30 days ago
    ],
)
def test_nobody_else_can_write_one(api, went, google_says, change):
    for field, value in change.items():
        setattr(went, field, value)
    went.ends_at = went.starts_at + timedelta(hours=1)
    went.save()

    response = write(api)

    assert ticket(api)["can_review"] is False
    assert response.status_code == 403
    assert response.json()["code"] == "review_not_allowed"
    assert not Review.objects.exists()


def test_the_ticket_link_alone_is_not_enough_it_takes_the_same_google_account(api, went, google_says):
    google_says({"sub": "google-someone-else", "email": "x@gmail.com", "email_verified": True})

    response = write(api)

    assert response.status_code == 403
    assert response.json()["code"] == "review_wrong_account"
    assert not Review.objects.exists()


def test_a_token_google_does_not_accept_is_refused(api, went, google_says):
    google_says(InvalidGoogleToken())

    assert write(api).status_code == 400


def test_stars_from_one_to_five(api, went, google_says):
    assert write(api, rating=0).status_code == 400
    assert write(api, rating=6).status_code == 400
    assert write(api, comment="x" * 501).status_code == 400


def test_the_author_removes_it_with_the_same_account(api, went, google_says):
    write(api)
    url = reverse("public-booking-review", kwargs={"token": TOKEN})

    google_says({"sub": "google-someone-else", "email": "x@gmail.com", "email_verified": True})
    assert api.delete(url, {"google_credential": "cred"}, format="json").status_code == 403

    google_says(ROSA)
    response = api.delete(url, {"google_credential": "cred"}, format="json")
    assert response.status_code == 200
    assert response.json()["review"] is None
    assert not Review.objects.exists()


def review_from(make_booking, business, name, rating, sub, days_ago, hidden=False):
    person = Customer.objects.create(business=business, name=name, phone=f"+5198700{days_ago:04d}", google_sub=sub)
    booking = make_booking(
        starts_at=NOW - timedelta(days=days_ago), status=BookingStatus.COMPLETED, verified=True, customer=person
    )
    return Review.objects.create(
        business=business, booking=booking, rating=rating, author_name=author_name(name), hidden=hidden
    )


def test_the_average_shows_only_from_three_visible_reviews(api, business, make_booking):
    review_from(make_booking, business, "Ana Ruiz", 5, "a", 3)
    review_from(make_booking, business, "Beto Paz", 4, "b", 4)
    review_from(make_booking, business, "Carla Díaz", 1, "c", 5, hidden=True)

    two = page_reviews(api, business)
    assert two["count"] == 2
    assert two["average"] is None
    assert api.get(reverse("public-business", kwargs={"slug": business.slug})).json()["reviews"] == {"count": 2, "average": None}

    review_from(make_booking, business, "Dora Vela", 4, "d", 6)
    three = page_reviews(api, business)
    # The hidden one is neither listed nor counted (RN-103).
    assert three["count"] == 3
    assert three["average"] == 4.3
    assert [each["author_name"] for each in three["results"]] == ["Dora V.", "Beto P.", "Ana R."]


def test_names_are_cut_to_the_first_name_and_an_initial():
    assert author_name("Omar Gutiérrez Paz") == "Omar G."
    assert author_name("omar gutiérrez") == "omar G."
    assert author_name("Omar") == "Omar"
    assert author_name("   ") == "Cliente"
