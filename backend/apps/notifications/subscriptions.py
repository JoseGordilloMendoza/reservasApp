"""Keeping and forgetting the phones that asked to be told (D139)."""

from django.db import transaction

from .models import PushSubscription

# More than anyone has; keeps a script from filling the table.
MAX_PER_USER = 10
MAX_PER_BOOKING = 3


def subscribe_user(user, *, endpoint, p256dh, auth):
    """This browser tells this person, and no longer whoever used the panel on it before."""
    with transaction.atomic():
        subscription, _ = PushSubscription.objects.update_or_create(
            endpoint=endpoint, user__isnull=False, defaults={"user": user, "p256dh": p256dh, "auth": auth}
        )
        _keep_newest(PushSubscription.objects.filter(user=user), MAX_PER_USER)
    return subscription


def subscribe_booking(booking, *, endpoint, p256dh, auth):
    with transaction.atomic():
        subscription, _ = PushSubscription.objects.update_or_create(
            endpoint=endpoint, booking=booking, defaults={"p256dh": p256dh, "auth": auth}
        )
        _keep_newest(PushSubscription.objects.filter(booking=booking), MAX_PER_BOOKING)
    return subscription


def _keep_newest(subscriptions, limit):
    extra = list(subscriptions.order_by("-created_at", "-pk").values_list("pk", flat=True)[limit:])
    if extra:
        PushSubscription.objects.filter(pk__in=extra).delete()


def of_team(business):
    """The phones of everyone who works the panel of the business now."""
    return PushSubscription.objects.filter(user__is_active=True, user__memberships__business=business).distinct()


def of_booking(booking):
    return PushSubscription.objects.filter(booking=booking)
