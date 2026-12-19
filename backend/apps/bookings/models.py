import uuid

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import ArrayField, DateTimeRangeField, RangeBoundary, RangeOperators
from django.db import models
from django.db.models import F, Func, Q

from .codes import new_code


class BookingStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    CONFIRMED = "confirmed", "Confirmed"
    COMPLETED = "completed", "Completed"
    CANCELLED = "cancelled", "Cancelled"
    EXPIRED = "expired", "Expired"
    NO_SHOW = "no_show", "No show"


# Only these statuses give the slot back to the resource.
SLOT_RELEASING_STATUSES = (BookingStatus.CANCELLED, BookingStatus.EXPIRED)


# Statuses of a booking the customer still intends to attend.
ACTIVE_STATUSES = (BookingStatus.PENDING, BookingStatus.CONFIRMED)


class PaymentStatus(models.TextChoices):
    UNPAID = "unpaid", "Unpaid"
    DEPOSIT = "deposit", "Deposit"
    PAID = "paid", "Paid"


class PaymentMethod(models.TextChoices):
    YAPE = "yape", "Yape"
    PLIN = "plin", "Plin"
    TRANSFER = "transfer", "Transfer"
    CASH = "cash", "Cash"
    OTHER = "other", "Other"


class TsTzRange(Func):
    function = "TSTZRANGE"
    output_field = DateTimeRangeField()


class Booking(models.Model):
    class Source(models.TextChoices):
        CUSTOMER = "customer", "Customer"
        BUSINESS = "business", "Business"

    business = models.ForeignKey(
        "businesses.Business", on_delete=models.CASCADE, related_name="bookings"
    )
    resource = models.ForeignKey(
        "catalog.Resource", on_delete=models.RESTRICT, related_name="bookings"
    )
    service = models.ForeignKey(
        "catalog.Service", on_delete=models.RESTRICT, related_name="bookings"
    )
    customer = models.ForeignKey(
        "customers.Customer", on_delete=models.RESTRICT, related_name="bookings"
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(
        max_length=20, choices=BookingStatus.choices, default=BookingStatus.PENDING
    )
    expires_at = models.DateTimeField(null=True, blank=True)
    # When to tell the business that a pending booking is about to be released; emptied once told (D140).
    remind_at = models.DateTimeField(null=True, blank=True, editable=False)
    price_snapshot = models.DecimalField(
        max_digits=8, decimal_places=2, null=True, blank=True
    )
    duration_snapshot = models.PositiveSmallIntegerField()
    source = models.CharField(
        max_length=20, choices=Source.choices, default=Source.CUSTOMER
    )
    # The weekly deal it belongs to, when it is one of a regular customer (D141).
    series = models.ForeignKey(
        "BookingSeries", null=True, blank=True, on_delete=models.SET_NULL, related_name="bookings"
    )
    manage_token_hash = models.CharField(max_length=64, null=True, blank=True, unique=True)
    # What the customer shows at the business, and what the owner writes down about it. The platform
    # does not charge anything: these only record what happened between the two of them.
    code = models.CharField(max_length=6, blank=True)
    payment_status = models.CharField(
        max_length=10, choices=PaymentStatus.choices, default=PaymentStatus.UNPAID
    )
    amount_paid = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    payment_method = models.CharField(max_length=10, choices=PaymentMethod.choices, blank=True)
    arrived_at = models.DateTimeField(null=True, blank=True)
    # Whether the customer proved who they are with Google when they made this booking.
    verified = models.BooleanField(default=False)
    # When the customer said they are coming, from their ticket, in the day before the booking.
    customer_confirmed_at = models.DateTimeField(null=True, blank=True)
    internal_note = models.CharField(max_length=500, blank=True)
    # What the customer wanted the business to know when booking (D144). Only the two of them see it.
    customer_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def save(self, *args, **kwargs):
        if not self.code:
            taken = set(
                Booking.objects.filter(business_id=self.business_id).values_list("code", flat=True)
            )
            self.code = new_code(taken)
        super().save(*args, **kwargs)

    class Meta:
        ordering = ["starts_at"]
        indexes = [
            models.Index(fields=["business", "starts_at"], name="booking_business_start_idx"),
            # Very few are pending at once; the clock asks for the next of them.
            models.Index(fields=["expires_at"], name="booking_pending_expiry_idx", condition=Q(status="pending")),
        ]
        constraints = [
            models.UniqueConstraint(fields=["business", "code"], name="booking_code_per_business"),
            models.CheckConstraint(
                condition=Q(ends_at__gt=F("starts_at")),
                name="booking_ends_after_start",
            ),
            ExclusionConstraint(
                name="booking_no_overlap",
                expressions=[
                    (TsTzRange("starts_at", "ends_at", RangeBoundary()), RangeOperators.OVERLAPS),
                    ("resource", RangeOperators.EQUAL),
                ],
                condition=~Q(status__in=SLOT_RELEASING_STATUSES),
            ),
        ]

    def __str__(self):
        return f"{self.resource} {self.starts_at:%Y-%m-%d %H:%M} ({self.status})"


class BookingSeries(models.Model):
    """What was agreed with a regular customer (D141): the same time every week, until a date."""

    class Billing(models.TextChoices):
        EACH = "each", "Each date"
        MONTH = "month", "By the month"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey("businesses.Business", on_delete=models.CASCADE, related_name="booking_series")
    customer = models.ForeignKey("customers.Customer", on_delete=models.RESTRICT, related_name="booking_series")
    service = models.ForeignKey("catalog.Service", on_delete=models.RESTRICT, related_name="booking_series")
    weekdays = ArrayField(models.PositiveSmallIntegerField())
    start_time = models.TimeField()
    # At or before the start means the next day.
    end_time = models.TimeField()
    starts_on = models.DateField()
    ends_on = models.DateField()
    billing = models.CharField(max_length=10, choices=Billing.choices, default=Billing.EACH)
    # For each date (empty: the usual price) or for each month, as they agreed.
    price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    # The owner said not to ask about renewing it.
    renewal_off = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(billing="month") | Q(price__isnull=False), name="series_by_month_has_a_price"
            ),
        ]

    def __str__(self):
        return f"{self.customer} {self.starts_on} - {self.ends_on}"


class SeriesPayment(models.Model):
    """What a regular customer who pays by the month paid for one month. Only a record, like the bookings'."""

    series = models.ForeignKey(BookingSeries, on_delete=models.CASCADE, related_name="payments")
    month = models.DateField(help_text="The first day of the month.")
    amount = models.DecimalField(max_digits=8, decimal_places=2)
    method = models.CharField(max_length=10, choices=PaymentMethod.choices, blank=True)
    # They agreed on less for this month (it began late, a holiday): nothing else is owed for it.
    settled = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["month"]
        constraints = [models.UniqueConstraint(fields=["series", "month"], name="one_payment_per_series_month")]


class BookingEvent(models.Model):
    """One row per status change, so a booking's history can be reconstructed."""

    class Actor(models.TextChoices):
        CUSTOMER = "customer", "Customer"
        BUSINESS = "business", "Business"
        SYSTEM = "system", "System"

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="events")
    from_status = models.CharField(max_length=20, blank=True)
    to_status = models.CharField(max_length=20, choices=BookingStatus.choices)
    actor = models.CharField(max_length=20, choices=Actor.choices)
    # When the business moved it (D144): the time it had before. The status is the same on both sides then.
    moved_from = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.booking_id}: {self.from_status or '-'} -> {self.to_status} ({self.actor})"
