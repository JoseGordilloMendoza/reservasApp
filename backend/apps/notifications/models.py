from django.conf import settings
from django.db import models
from django.db.models import Q


class PushSubscription(models.Model):
    """A phone or computer that asked to be told (D139).

    Either of someone who works the panel (`user`: every booking of their businesses) or of the customer of
    one booking (`booking`: only what happens to it). The same browser can be in both.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="push_subscriptions"
    )
    booking = models.ForeignKey(
        "bookings.Booking", null=True, blank=True, on_delete=models.CASCADE, related_name="push_subscriptions"
    )
    # Where its browser's push service takes the notices, and the keys to encrypt them with.
    endpoint = models.TextField()
    p256dh = models.CharField(max_length=120)
    auth = models.CharField(max_length=40)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(user__isnull=False, booking__isnull=True) | Q(user__isnull=True, booking__isnull=False),
                name="push_of_a_user_or_a_booking",
            ),
            # One person at a time per browser on the panel: a shared phone tells whoever signed in last.
            models.UniqueConstraint(fields=["endpoint"], condition=Q(user__isnull=False), name="push_one_user_per_browser"),
            models.UniqueConstraint(
                fields=["endpoint", "booking"], condition=Q(booking__isnull=False), name="push_once_per_booking"
            ),
        ]

    def __str__(self):
        return f"push of {'user' if self.user_id else 'booking'} {self.user_id or self.booking_id}"
