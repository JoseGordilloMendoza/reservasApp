from django.contrib.postgres.fields import ArrayField
from django.db import models

from apps.businesses.search import normalize_for_search
from apps.businesses.settings_schema import validate_settings


class Resource(models.Model):
    business = models.ForeignKey(
        "businesses.Business", on_delete=models.CASCADE, related_name="resources"
    )
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "name"], name="resource_unique_name_per_business"
            ),
        ]

    def __str__(self):
        return self.name


class Service(models.Model):
    class Kind(models.TextChoices):
        # By appointment: a fixed duration and price (a 50-minute session, a haircut).
        FIXED = "fixed", "Fixed"
        # By time (D135): a rental; the customer picks the start and how long, in blocks.
        RENTAL = "rental", "Rental"

    business = models.ForeignKey(
        "businesses.Business", on_delete=models.CASCADE, related_name="services"
    )
    resource = models.ForeignKey(
        Resource, on_delete=models.CASCADE, related_name="services"
    )
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.FIXED)
    # Fixed: the duration. Rental: the shortest booking.
    duration_minutes = models.PositiveSmallIntegerField()
    # Rental only: the longest booking, and the block it grows by (RN-106).
    max_duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    block_minutes = models.PositiveSmallIntegerField(default=30)
    # Fixed: the price. Rental: the price per hour outside any rate (RN-107).
    reference_price = models.DecimalField(
        max_digits=8, decimal_places=2, null=True, blank=True
    )
    settings = models.JSONField(default=dict, blank=True, validators=[validate_settings])
    is_active = models.BooleanField(default=True)
    # What the customer reads before choosing it (D128): a few words, and what it includes, one item per line.
    description = models.CharField(max_length=300, blank=True)
    includes = models.CharField(max_length=600, blank=True)
    # Where the service thumbnail is kept (D119): key like "b12/service-3fa9c1d2e4b56789.webp".
    image = models.CharField(max_length=120, blank=True, editable=False)
    # The name as the search compares it: lowercase, no accents (D131). Kept up to date by save().
    search_name = models.CharField(max_length=120, blank=True, editable=False, db_index=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(duration_minutes__gt=0),
                name="service_duration_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(block_minutes__in=[30, 60]),
                name="service_block_30_or_60",
            ),
            models.CheckConstraint(
                condition=~models.Q(kind="rental")
                | models.Q(max_duration_minutes__gte=models.F("duration_minutes")),
                name="service_rental_max_not_below_min",
            ),
        ]

    @property
    def is_rental(self):
        return self.kind == self.Kind.RENTAL

    def save(self, *args, **kwargs):
        self.search_name = normalize_for_search(self.name)
        fields = kwargs.get("update_fields")
        if fields is not None and "name" in fields:
            kwargs["update_fields"] = {*fields, "search_name"}
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.resource} - {self.name}"


class RentalRate(models.Model):
    """The price per hour of a rental on some days, between two times (RN-107): the night, the weekend.

    `ends_at` 00:00 means until midnight. Rates of one service must not overlap; the API checks it.
    """

    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name="rates")
    # Monday is 0, as in date.weekday().
    weekdays = ArrayField(models.PositiveSmallIntegerField())
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    price_per_hour = models.DecimalField(max_digits=8, decimal_places=2)

    class Meta:
        ordering = ["starts_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price_per_hour__gte=0), name="rental_rate_price_not_negative"
            ),
        ]

    def __str__(self):
        return f"{self.service} {self.starts_at}-{self.ends_at} {self.price_per_hour}"
