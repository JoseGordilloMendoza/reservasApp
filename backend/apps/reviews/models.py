from django.db import models
from django.db.models import Q


class Review(models.Model):
    """What a customer who went says about a business (D123, RN-99 to RN-104). One per booking."""

    business = models.ForeignKey("businesses.Business", on_delete=models.CASCADE, related_name="reviews")
    booking = models.OneToOneField("bookings.Booking", on_delete=models.CASCADE, related_name="review")
    rating = models.PositiveSmallIntegerField()
    comment = models.CharField(max_length=500, blank=True)
    # "Omar G.": kept as it was when written, never the email or the phone (RN-101).
    author_name = models.CharField(max_length=60)
    # The owner's public answer (RN-102). They can change it.
    reply = models.CharField(max_length=500, blank=True)
    replied_at = models.DateTimeField(null=True, blank=True)
    # Set by the platform team for an offensive review, or one not about the visit (RN-103).
    hidden = models.BooleanField(default=False)
    hidden_reason = models.CharField(max_length=200, blank=True)
    # The owner's own choice to keep it off their page (D149). They can show it again; what the team hid stays hidden.
    hidden_by_business = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(rating__gte=1) & Q(rating__lte=5), name="review_rating_1_to_5"),
        ]

    def __str__(self):
        return f"{self.business} {self.rating}/5 by {self.author_name}"
