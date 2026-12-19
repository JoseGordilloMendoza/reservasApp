"""Who is told what when a booking changes. Each function tells the phones that asked for it
(D139) and sends its emails, and returns nothing.

They are safe to call from anywhere: sending never raises (see mail.send_email and push.send_push). The services call
them once the change is committed, so nobody is notified about something that was rolled back.
"""

from django.conf import settings

from apps.accounts.models import Membership
from apps.bookings.models import Booking, BookingStatus

from . import messages, subscriptions
from .mail import send_email
from .push import send_push


def _team_emails(business):
    """Everyone who works the panel of the business, owner and staff."""
    return list(
        Membership.objects.filter(business=business, user__is_active=True).values_list(
            "user__email", flat=True
        )
    )


def _notice(booking, event, phones, title, url):
    """The same short notice on every phone. The tag makes a later one about the booking replace the earlier."""
    send_push(
        phones,
        title=title,
        body=messages.push_body(booking),
        url=url,
        tag=f"reserva-{booking.pk}",
        event=event,
    )


def _push_team(booking, event, title):
    # The business goes in the address: someone with several may have another one open.
    url = f"/panel/reservas/{booking.pk}?negocio={booking.business.slug}"
    _notice(booking, event, subscriptions.of_team(booking.business), title, url)


def _push_customer(booking, event, title):
    # Not the ticket: its link is secret and only its customer keeps it. "Mis reservas" on their phone has it.
    _notice(booking, event, subscriptions.of_booking(booking), title, "/mis-reservas")


def _tell_customer(booking, event, subject_and_body):
    # The email is optional for customers; without it there is nobody to write to.
    if booking.customer.email and settings.EMAIL_NOTICES:
        subject, body = subject_and_body
        send_email([booking.customer.email], subject, body, event=event)


def _tell_team(booking, event, subject_and_body):
    if settings.EMAIL_NOTICES:
        subject, body = subject_and_body
        send_email(_team_emails(booking.business), subject, body, event=event)


def booking_created_online(booking, token):
    """A customer booked: the team hears about it, and the customer gets a receipt."""
    waiting = booking.expires_at is not None
    _push_team(booking, "booking_created", "Nueva reserva por confirmar" if waiting else "Nueva reserva")
    _tell_team(booking, "booking_created", messages.business_new_booking(booking))
    if booking.expires_at is not None:
        _tell_customer(booking, "booking_received", messages.customer_received(booking, token))
    else:
        # Automatic confirmation: it is confirmed from the start.
        _tell_customer(booking, "booking_confirmed", messages.customer_confirmed(booking, token))


def booking_created_by_business(booking, token):
    """The business wrote it down itself: only the customer needs to know."""
    _tell_customer(booking, "booking_confirmed", messages.customer_confirmed(booking, token))


def booking_confirmed(booking):
    _push_customer(booking, "booking_confirmed", "Tu reserva está confirmada")
    _tell_customer(booking, "booking_confirmed", messages.customer_confirmed(booking))


def booking_rejected(booking):
    _push_customer(booking, "booking_rejected", "No pudieron confirmar tu reserva")
    _tell_customer(booking, "booking_rejected", messages.customer_rejected(booking))


def booking_cancelled_by_business(booking):
    _push_customer(booking, "booking_cancelled", "El negocio canceló tu reserva")
    _tell_customer(booking, "booking_cancelled", messages.customer_cancelled_by_business(booking))


def booking_moved(booking):
    """The business changed the time or the place (D144): the notice says the new one."""
    _push_customer(booking, "booking_moved", "El negocio cambió tu reserva")
    _tell_customer(booking, "booking_moved", messages.customer_moved(booking))


def booking_cancelled_by_customer(booking):
    _push_team(booking, "booking_cancelled_by_customer", "Cancelaron una reserva")
    _tell_team(booking, "booking_cancelled_by_customer", messages.business_cancelled_by_customer(booking))


def _find(booking_id):
    return (
        Booking.objects.select_related("business", "service", "resource", "customer")
        .filter(pk=booking_id)
        .first()
    )


def booking_about_to_expire(booking_id):
    """Nobody answered yet (D140). Only on the phone: an email could be read when it is already too late."""
    booking = _find(booking_id)
    # It may have been answered in the moment between the clock and this thread.
    if booking is not None and booking.status == BookingStatus.PENDING:
        _push_team(booking, "booking_about_to_expire", f"Se libera a las {messages.clock_time(booking.expires_at, booking.business)}: confírmala")


def booking_expired(booking_id):
    """The hold ran out. Takes the id because it is called when the booking was just updated."""
    booking = _find(booking_id)
    if booking is not None:
        _push_customer(booking, "booking_expired", "Tu reserva venció sin respuesta")
        _tell_customer(booking, "booking_expired", messages.customer_expired(booking))
