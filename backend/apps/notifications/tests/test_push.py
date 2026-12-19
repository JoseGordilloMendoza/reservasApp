import json
from datetime import datetime, timedelta, timezone
from unittest import mock

import http_ece
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.contrib.auth import get_user_model
from django.core import mail

from apps.accounts.models import Membership
from apps.businesses.models import Business
from apps.notifications import events, push, subscriptions
from apps.notifications.models import PushSubscription

START = datetime(2030, 1, 8, 0, 0, tzinfo=timezone.utc)
SECRET = b"0123456789abcdef"


class Phone:
    """A browser: it has the private key, so it can read what was encrypted for it."""

    def __init__(self, name="uno"):
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.endpoint = f"https://fcm.googleapis.com/fcm/send/{name}"

    @property
    def fields(self):
        point = self.key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        return {"endpoint": self.endpoint, "p256dh": push.b64encode(point), "auth": push.b64encode(SECRET)}

    def read(self, body):
        return json.loads(http_ece.decrypt(body, private_key=self.key, auth_secret=SECRET, version="aes128gcm"))


@pytest.fixture
def posted():
    """What reaches the push service, without calling it."""
    with mock.patch("apps.notifications.push.requests.post") as post:
        post.return_value.status_code = 201
        yield post


@pytest.fixture
def owner(business):
    user = get_user_model().objects.create_user("dueno@example.com", "clave-larga-123")
    Membership.objects.create(user=user, business=business, role="owner")
    return user


@pytest.fixture
def pending(make_booking, customer):
    customer.name = "Ana Pérez"
    customer.email = "ana@example.com"
    customer.save()
    return make_booking(starts_at=START, expires_at=START - timedelta(hours=20))


def test_the_phone_can_read_the_notice_and_the_service_knows_it_is_ours(posted, owner, pending):
    phone = Phone()
    subscriptions.subscribe_user(owner, **phone.fields)

    events.booking_created_online(pending, "tok")

    (address,), call = posted.call_args
    assert address == phone.endpoint
    notice = phone.read(call["data"])
    assert notice["title"] == "Nueva reserva por confirmar"
    assert notice["body"] == "Ana · Alquiler 1 hora, Cancha 1 · lunes 7 de enero a las 19:00"
    assert notice["url"] == f"/panel/reservas/{pending.pk}?negocio=cancha-los-andes"
    # Signed for that service, with the key the browser subscribed with.
    token = call["headers"]["Authorization"].split("t=")[1].split(",")[0]
    key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push.b64decode(push.public_key()))
    claims = jwt.decode(token, key, algorithms=["ES256"], audience="https://fcm.googleapis.com")
    assert claims["sub"].startswith("http")
    assert call["allow_redirects"] is False


def test_a_locked_screen_does_not_show_how_to_reach_the_customer(pending, customer):
    from apps.notifications.messages import push_body

    body = push_body(pending)
    assert customer.phone not in body and customer.email not in body and "Pérez" not in body


def test_only_the_active_team_of_that_business_is_told(posted, owner, pending):
    other = Business.objects.create(name="Otro", slug="otro")
    stranger = get_user_model().objects.create_user("otro@example.com", "clave-larga-123")
    Membership.objects.create(user=stranger, business=other, role="owner")
    gone = get_user_model().objects.create_user("baja@example.com", "clave-larga-123", is_active=False)
    Membership.objects.create(user=gone, business=pending.business, role="staff")
    for number, user in enumerate((owner, stranger, gone)):
        subscriptions.subscribe_user(user, **Phone(str(number)).fields)

    events.booking_cancelled_by_customer(pending)

    assert [call.args[0] for call in posted.call_args_list] == ["https://fcm.googleapis.com/fcm/send/0"]


@pytest.mark.parametrize(
    ("event", "title"),
    [
        (events.booking_confirmed, "Tu reserva está confirmada"),
        (events.booking_rejected, "No pudieron confirmar tu reserva"),
        (events.booking_cancelled_by_business, "El negocio canceló tu reserva"),
    ],
)
def test_the_customer_is_told_about_their_booking_only(posted, owner, pending, event, title):
    phone = Phone("cliente")
    subscriptions.subscribe_booking(pending, **phone.fields)
    subscriptions.subscribe_user(owner, **Phone("dueno").fields)

    event(pending)

    assert posted.call_count == 1
    notice = phone.read(posted.call_args.kwargs["data"])
    assert (notice["title"], notice["url"]) == (title, "/mis-reservas")


@pytest.mark.parametrize("status", [404, 410])
def test_a_phone_that_is_gone_is_forgotten(posted, owner, pending, status):
    subscriptions.subscribe_user(owner, **Phone().fields)
    posted.return_value.status_code = status

    events.booking_created_online(pending, "tok")

    assert not PushSubscription.objects.exists()


def test_a_failing_service_does_not_stop_the_others_nor_raise(posted, owner, pending):
    subscriptions.subscribe_user(owner, **Phone("a").fields)
    subscriptions.subscribe_user(owner, **Phone("b").fields)
    posted.side_effect = [OSError("caído"), mock.Mock(status_code=201)]

    events.booking_created_online(pending, "tok")

    assert posted.call_count == 2
    assert PushSubscription.objects.count() == 2


def test_a_shared_phone_tells_whoever_signed_in_last(owner, business):
    staff = get_user_model().objects.create_user("personal@example.com", "clave-larga-123")
    phone = Phone()

    subscriptions.subscribe_user(owner, **phone.fields)
    subscriptions.subscribe_user(staff, **phone.fields)

    assert PushSubscription.objects.get().user == staff


def test_nobody_can_fill_the_table(owner, pending):
    for number in range(14):
        subscriptions.subscribe_user(owner, **Phone(str(number)).fields)
        subscriptions.subscribe_booking(pending, **Phone(str(number)).fields)

    assert owner.push_subscriptions.count() == subscriptions.MAX_PER_USER
    assert pending.push_subscriptions.count() == subscriptions.MAX_PER_BOOKING
    assert owner.push_subscriptions.filter(endpoint__endswith="/13").exists()


@pytest.mark.parametrize(
    "url",
    [
        "https://fcm.googleapis.com/fcm/send/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://web.push.apple.com/abc",
        "https://wns2-bl2p.notify.windows.com/w/?token=abc",
    ],
)
def test_the_push_services_of_the_browsers_are_known(url):
    assert push.is_push_endpoint(url)


@pytest.mark.parametrize(
    "url",
    [
        "http://fcm.googleapis.com/fcm/send/abc",
        "https://localhost/x",
        "https://169.254.169.254/latest/meta-data",
        "https://fcm.googleapis.com.evil.example/x",
        "https://evilpush.apple.com/x",
        "https://fcm.googleapis.com@evil.example/x",
        "https://fcm.googleapis.com:8443/x",
        "https://[mal",
        "",
    ],
)
def test_no_other_address_can_be_called_through_us(url):
    assert not push.is_push_endpoint(url)


def test_without_a_domain_the_booking_emails_stay_off_and_the_phones_are_still_told(
    posted, owner, pending, settings
):
    settings.EMAIL_NOTICES = False
    subscriptions.subscribe_user(owner, **Phone().fields)

    events.booking_created_online(pending, "tok")
    events.booking_confirmed(pending)

    assert mail.outbox == []
    assert posted.call_count == 1
