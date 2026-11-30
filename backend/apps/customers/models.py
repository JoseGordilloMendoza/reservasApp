from django.db import models


class Customer(models.Model):
    business = models.ForeignKey(
        "businesses.Business", on_delete=models.CASCADE, related_name="customers"
    )
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, help_text="International format, e.g. +51987654321")
    email = models.EmailField(blank=True)
    is_blocked = models.BooleanField(default=False)
    # Set the first time the person proves who they are with Google while booking here. From then on
    # this number is trusted only when they prove it again (see trust.py).
    google_sub = models.CharField(max_length=64, null=True, blank=True, db_index=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["business", "phone"], name="customer_unique_phone_per_business"
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.phone})"


class CustomerAccount(models.Model):
    """A person who signed in with Google on the public site (D130): one for every business.

    It keeps what used to live only on their device, so it follows them to any phone: the businesses they
    saved, and the data they asked to remember. Their bookings are found through the Google account that
    made them (Customer.google_sub), not copied here.
    """

    google_sub = models.CharField(max_length=64, unique=True)
    email = models.EmailField(blank=True)
    name = models.CharField(max_length=120, blank=True)
    # Remembered for the next booking, as the person typed it (international format once checked).
    phone = models.CharField(max_length=20, blank=True)
    # Slugs of the saved businesses, newest first (at most 30, like on a device).
    favorites = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return self.email or self.google_sub
