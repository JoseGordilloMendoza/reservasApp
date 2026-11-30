"""The customer's account (D130): sign in with Google once, and what used to live on a device follows the person."""

from datetime import timedelta

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.google import InvalidGoogleToken
from apps.bookings.models import Booking, BookingStatus
from apps.bookings.tests.helpers import MON, NOW, at, open_mondays
from apps.businesses.models import Business
from apps.customers.models import Customer, CustomerAccount
from apps.reviews.models import Review

ROSA = {"sub": "google-rosa", "email": "rosa@gmail.com", "email_verified": True, "name": "Rosa Quispe"}


@pytest.fixture
def google_says(monkeypatch):
    def _set(result):
        def fake(credential):
            if isinstance(result, Exception):
                raise result
            return result

        monkeypatch.setattr("apps.api.public.views.verify_google_credential", fake)

    _set(ROSA)
    return _set


@pytest.fixture
def api(db):
    return APIClient()


def sign_in(api):
    response = api.post(reverse("public-sign-in"), {"google_credential": "cred"}, format="json")
    api.credentials(HTTP_X_CUSTOMER_SESSION=response.json()["token"])
    return response


def test_signing_in_creates_the_account_once_with_the_name_google_gives(api, google_says):
    first = sign_in(api)
    second = APIClient().post(reverse("public-sign-in"), {"google_credential": "cred"}, format="json")

    assert first.status_code == 200
    assert first.json()["account"] == {"name": "Rosa Quispe", "email": "rosa@gmail.com", "phone": "", "favorites": []}
    assert second.status_code == 200
    assert CustomerAccount.objects.count() == 1


def test_a_name_the_person_changed_is_kept_on_the_next_sign_in(api, google_says):
    sign_in(api)
    api.patch(reverse("public-account"), {"name": "Rosita"}, format="json")

    assert sign_in(APIClient()).json()["account"]["name"] == "Rosita"


def test_a_token_google_does_not_accept_gives_no_session(api, google_says):
    google_says(InvalidGoogleToken())

    response = api.post(reverse("public-sign-in"), {"google_credential": "cred"}, format="json")

    assert response.status_code == 400
    assert not CustomerAccount.objects.exists()


def test_without_a_valid_session_there_is_no_account(api):
    assert api.get(reverse("public-account")).status_code == 401
    api.credentials(HTTP_X_CUSTOMER_SESSION="made-up")
    response = api.get(reverse("public-account"))
    assert response.status_code == 401
    assert response.json()["code"] == "not_signed_in"


def test_the_phone_to_remember_is_checked_and_kept_in_international_form(api, google_says):
    sign_in(api)

    assert api.patch(reverse("public-account"), {"phone": "123"}, format="json").status_code == 400
    response = api.patch(reverse("public-account"), {"phone": "987 654 321"}, format="json")
    assert response.json()["phone"] == "+51987654321"
    assert api.patch(reverse("public-account"), {"phone": ""}, format="json").json()["phone"] == ""


def test_favorites_follow_the_account_in_order_once_each_and_only_real_businesses(api, google_says, business):
    other = Business.objects.create(slug="consultorio-ana", name="Consultorio Ana", business_type="psychologist")
    sign_in(api)

    response = api.put(
        reverse("public-account-favorites"),
        {"slugs": [other.slug, business.slug, other.slug, "no-existe"]},
        format="json",
    )

    favorites = response.json()["favorites"]
    assert [each["slug"] for each in favorites] == [other.slug, business.slug]
    assert favorites[0] == {
        "slug": "consultorio-ana",
        "name": "Consultorio Ana",
        "accent": other.accent,
        "business_type": "psychologist",
        "category": "psicologia",
        "address": "",
        "logo_url": None,
    }
    assert api.put(reverse("public-account-favorites"), {"slugs": [f"n{i}" for i in range(31)]}, format="json").status_code == 400


@pytest.fixture
def shop(business, resource):
    open_mondays(business, resource)
    return business


def book(api, shop, service, hour=19, **extra):
    body = {
        "service": service.pk,
        "starts_at": at(MON, hour).isoformat(),
        "customer": {"name": "Rosa", "phone": "987654321"},
        "accepted_terms": True,
        **extra,
    }
    return api.post(reverse("public-create-booking", kwargs={"slug": shop.slug}), body, format="json")


def test_booking_signed_in_is_verified_without_asking_google_again(api, google_says, shop, service):
    sign_in(api)
    google_says(AssertionError("Google must not be asked again"))

    response = book(api, shop, service)

    assert response.status_code == 201
    booking = Booking.objects.get()
    assert booking.verified is True
    assert booking.customer.google_sub == "google-rosa"


def test_my_bookings_are_the_ones_made_with_my_google_account_at_any_business(api, google_says, shop, service):
    sign_in(api)
    mine = book(api, shop, service, hour=19)
    # Someone else, booking with Rosa's phone but without Google, is not shown to her.
    book(APIClient(), shop, service, hour=20)

    listed = api.get(reverse("public-account-bookings")).json()

    assert [each["code"] for each in listed] == [mine.json()["code"]]
    assert listed[0]["business"]["slug"] == shop.slug
    assert listed[0]["timezone"] == shop.timezone


def test_a_booking_of_mine_opens_and_is_managed_by_its_id(api, google_says, shop, service):
    sign_in(api)
    book(api, shop, service)
    booking = Booking.objects.get()

    detail = api.get(reverse("public-account-booking", kwargs={"token": booking.pk}))
    cancelled = api.post(reverse("public-account-cancel-booking", kwargs={"token": booking.pk}))

    assert detail.status_code == 200
    assert detail.json()["code"] == booking.code
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"


def test_nobody_opens_a_booking_of_another_account_by_its_id(api, google_says, shop, service):
    sign_in(api)
    book(api, shop, service)
    booking = Booking.objects.get()

    google_says({"sub": "google-otro", "email": "otro@gmail.com", "email_verified": True, "name": "Otro"})
    stranger = APIClient()
    sign_in(stranger)

    assert stranger.get(reverse("public-account-booking", kwargs={"token": booking.pk})).status_code == 404
    assert stranger.post(reverse("public-account-cancel-booking", kwargs={"token": booking.pk})).status_code == 404
    assert APIClient().get(reverse("public-account-booking", kwargs={"token": booking.pk})).status_code == 404


def test_signed_in_a_review_needs_no_new_google_token(api, google_says, business, make_booking):
    customer = Customer.objects.create(business=business, name="Rosa Quispe", phone="+51987000111", google_sub="google-rosa")
    booking = make_booking(starts_at=NOW - timedelta(days=2), status=BookingStatus.COMPLETED, verified=True, customer=customer)
    sign_in(api)

    response = api.put(
        reverse("public-account-booking-review", kwargs={"token": booking.pk}), {"rating": 5, "comment": "Bien"}, format="json"
    )

    assert response.status_code == 200
    assert Review.objects.get().author_name == "Rosa Q."
