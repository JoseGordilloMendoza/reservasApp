"""Notices on the phone (D139): Web Push, the standard every browser speaks, free and without an account.

The browser gives us an address of its own push service (Google, Mozilla, Apple or Microsoft) and two keys.
We encrypt the notice with them (RFC 8291), sign who sends it (VAPID, RFC 8292) and post it there; the
service wakes the phone even with the page closed.
"""

import base64
import hashlib
import json
import logging
import os
import time
from functools import lru_cache
from urllib.parse import urlsplit

import http_ece
import jwt
import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.conf import settings

from .models import PushSubscription

logger = logging.getLogger("notifications")

# The only places a notice may be posted to. The address comes from the visitor's browser, so without this
# list anyone could make the server call any address, even inside its own network.
PUSH_HOSTS = ("fcm.googleapis.com", "updates.push.services.mozilla.com")
PUSH_HOST_SUFFIXES = (".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com")

# A notice nobody saw in four hours is old news: the phone was off and the booking has moved on.
TTL_SECONDS = 4 * 60 * 60
TIMEOUT_SECONDS = 10
_P256_ORDER = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


def is_push_endpoint(url):
    """Whether `url` is an address of a known push service."""
    try:
        parts = urlsplit(url)
        host, port = (parts.hostname or "").lower(), parts.port
    except ValueError:
        return False
    if parts.scheme != "https" or parts.username or parts.password or port not in (None, 443):
        return False
    return host in PUSH_HOSTS or host.endswith(PUSH_HOST_SUFFIXES)


def b64encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64decode(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


@lru_cache(maxsize=2)
def _signing_key(secret):
    """The key that says the notices are ours, made from SECRET_KEY so there is nothing more to set up.

    If SECRET_KEY changes, the phones subscribe again by themselves the next time the panel is opened.
    """
    digest = hashlib.sha512(b"mireserva web push v1:" + secret.encode()).digest()
    return ec.derive_private_key(int.from_bytes(digest, "big") % (_P256_ORDER - 1) + 1, ec.SECP256R1())


def public_key():
    """What a browser needs to subscribe to our notices and nobody else's."""
    point = _signing_key(settings.SECRET_KEY).public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    return b64encode(point)


def _authorization(endpoint):
    parts = urlsplit(endpoint)
    token = jwt.encode(
        {
            "aud": f"{parts.scheme}://{parts.netloc}",
            "exp": int(time.time()) + 12 * 60 * 60,
            "sub": settings.FRONTEND_URL,
        },
        _signing_key(settings.SECRET_KEY),
        algorithm="ES256",
    )
    return f"vapid t={token}, k={public_key()}"


def _deliver(subscription, payload):
    """Post one notice. Returns the status code of the push service."""
    body = http_ece.encrypt(
        payload,
        salt=os.urandom(16),
        private_key=ec.generate_private_key(ec.SECP256R1()),
        dh=b64decode(subscription.p256dh),
        auth_secret=b64decode(subscription.auth),
        version="aes128gcm",
    )
    response = requests.post(
        subscription.endpoint,
        data=body,
        headers={
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            "TTL": str(TTL_SECONDS),
            "Urgency": "high",
            "Authorization": _authorization(subscription.endpoint),
        },
        timeout=TIMEOUT_SECONDS,
        allow_redirects=False,
    )
    return response.status_code


def send_push(subscriptions, *, title, body, url, tag, event):
    """Send a notice to each phone. Returns how many took it, and never raises: like the emails, a notice
    that cannot be delivered must not undo what caused it. A phone that is gone is forgotten."""
    payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag}, ensure_ascii=False).encode()
    sent, total = 0, 0
    for subscription in subscriptions:
        total += 1
        try:
            status = _deliver(subscription, payload)
        except Exception:
            logger.exception("push failed event=%s", event)
            continue
        if status in (404, 410):
            # The person turned notices off or uninstalled the browser.
            PushSubscription.objects.filter(pk=subscription.pk).delete()
        elif 200 <= status < 300:
            sent += 1
        else:
            logger.warning("push refused event=%s status=%s", event, status)
    if total:
        logger.info("push event=%s sent=%d of=%d", event, sent, total)
    return sent
