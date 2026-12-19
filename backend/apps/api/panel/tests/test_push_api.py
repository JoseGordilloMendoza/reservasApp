from unittest import mock

import pytest
from django.urls import reverse

from apps.bookings import services
from apps.bookings.models import BookingStatus
from apps.notifications import push
from apps.notifications.models import PushSubscription
from apps.notifications.tests.test_push import Phone


def body(phone):
    fields = phone.fields
    return {"endpoint": fields["endpoint"], "keys": {"p256dh": fields["p256dh"], "auth": fields["auth"]}}


def test_the_owner_turns_notices_on_and_off_on_this_phone(panel, owner):
    phone, other = Phone("este"), Phone("otro")
    url = reverse("panel-push")
    assert panel.put(url, body(phone), format="json").status_code == 204
    assert panel.put(url, body(phone), format="json").status_code == 204
    assert panel.put(url, body(other), format="json").status_code == 204
    assert owner.push_subscriptions.count() == 2

    assert panel.delete(url, {"endpoint": phone.endpoint}, format="json").status_code == 204
    assert owner.push_subscriptions.get().endpoint == other.endpoint


def test_nobody_turns_off_the_phone_of_another(panel, other_panel, owner):
    phone = Phone()
    panel.put(reverse("panel-push"), body(phone), format="json")

    other_panel.delete(reverse("panel-push"), {"endpoint": phone.endpoint}, format="json")

    assert owner.push_subscriptions.count() == 1


def test_a_visitor_cannot_subscribe_to_a_business(api_client):
    assert api_client.put(reverse("panel-push"), body(Phone()), format="json").status_code == 401


@pytest.mark.parametrize(
    "change",
    [
        {"endpoint": "https://169.254.169.254/latest"},
        {"keys": {"p256dh": "corta", "auth": "corta"}},
        {"keys": {}},
    ],
)
def test_what_is_not_a_subscription_is_refused(panel, change):
    response = panel.put(reverse("panel-push"), {**body(Phone()), **change}, format="json")

    assert response.status_code == 400
    assert not PushSubscription.objects.exists()


def test_the_test_notice_goes_only_to_your_own_devices(panel, other_panel):
    panel.put(reverse("panel-push"), body(Phone("mio")), format="json")
    other_panel.put(reverse("panel-push"), body(Phone("ajeno")), format="json")

    with mock.patch("apps.notifications.push.requests.post") as post:
        post.return_value.status_code = 201
        response = panel.post(reverse("panel-push-test"))

    assert response.json() == {"sent": 1}
    assert post.call_args.args[0].endswith("/mio")


def test_the_key_is_public(api_client):
    response = api_client.get(reverse("public-push-key"))

    assert response.status_code == 200
    assert len(push.b64decode(response.json()["public_key"])) == 65


def ticket(make_booking, status=BookingStatus.PENDING):
    token = "un-token-secreto-de-prueba"
    return make_booking(status=status, manage_token_hash=services.hash_token(token)), token


def test_a_customer_is_told_about_the_booking_whose_link_they_have(api_client, make_booking):
    booking, token = ticket(make_booking)
    url = reverse("public-booking-push", kwargs={"token": token})
    phone = Phone()

    assert api_client.put(url, body(phone), format="json").status_code == 204
    assert booking.push_subscriptions.get().endpoint == phone.endpoint
    assert api_client.delete(url, {"endpoint": phone.endpoint}, format="json").status_code == 204
    assert not booking.push_subscriptions.exists()


def test_without_the_link_there_is_nothing_to_subscribe_to(api_client, db):
    url = reverse("public-booking-push", kwargs={"token": "inventado"})
    assert api_client.put(url, body(Phone()), format="json").status_code == 404


def test_a_booking_that_is_over_has_no_more_notices(api_client, make_booking):
    _, token = ticket(make_booking, BookingStatus.CANCELLED)
    response = api_client.put(
        reverse("public-booking-push", kwargs={"token": token}), body(Phone()), format="json"
    )
    assert response.status_code == 409
