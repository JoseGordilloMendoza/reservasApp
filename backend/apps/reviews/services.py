"""The rules of reviews (D123): who may write one, and what the page shows of them."""

from datetime import timedelta

from django.db.models import Avg, Count

from apps.bookings.models import BookingStatus

from .models import Review

WRITE_WINDOW = timedelta(days=30)
MIN_FOR_AVERAGE = 3


class ReviewError(Exception):
    code = "review_not_allowed"
    status = 403
    message = "Solo puede reseñar quien reservó entrando con Google y ya fue."

    def __init__(self, message=None):
        self.message = message or self.message
        super().__init__(self.message)


class NotTheSamePerson(ReviewError):
    code = "review_wrong_account"
    message = "Entra con la misma cuenta de Google con la que reservaste."


def author_name(full_name: str) -> str:
    """ "Omar Gutiérrez Paz" -> "Omar G."; a single name stays as it is (RN-101)."""
    words = full_name.split()
    if not words:
        return "Cliente"
    if len(words) == 1:
        return words[0][:60]
    return f"{words[0]} {words[1][0].upper()}."[:60]


def review_is_open(booking, now) -> bool:
    """Whether a review can be written or changed for this booking now (RN-99)."""
    return (
        booking.status == BookingStatus.COMPLETED
        and booking.verified
        and bool(booking.customer.google_sub)
        and now <= booking.starts_at + WRITE_WINDOW
    )


def _same_person(booking, identity):
    if not identity or identity.get("sub") != booking.customer.google_sub:
        raise NotTheSamePerson()


def save_review(booking, identity, *, rating, comment, now):
    """Writes or changes the review of a booking, for the Google account that made it."""
    if not review_is_open(booking, now):
        raise ReviewError()
    _same_person(booking, identity)
    review, _ = Review.objects.update_or_create(
        booking=booking,
        defaults={
            "business": booking.business,
            "rating": rating,
            "comment": comment,
            "author_name": author_name(booking.customer.name),
        },
    )
    return review


def delete_review(booking, identity):
    """Its author can remove it at any time (RN-100)."""
    _same_person(booking, identity)
    Review.objects.filter(booking=booking).delete()


def visible(business):
    return Review.objects.filter(business=business, hidden=False, hidden_by_business=False)


def summary(business) -> dict:
    """How many visible reviews there are, and their average only from three on (RN-104)."""
    data = visible(business).aggregate(count=Count("id"), average=Avg("rating"))
    count = data["count"]
    average = round(float(data["average"]), 1) if count >= MIN_FOR_AVERAGE else None
    return {"count": count, "average": average}
