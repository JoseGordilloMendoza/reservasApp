"""What has to happen at a given moment, with no scheduled jobs to rely on (D140): the free server has none.

One thread sleeps until the next pending booking needs something: telling the business it is about to be
released, or releasing it. It asks the database only then, or when a new booking arrives, so the database can
rest in between. After a restart, or if the server was asleep, it starts by catching up.
"""

import logging
import threading

from django.db import connections
from django.db.models import Min
from django.utils import timezone

from . import services
from .models import Booking, BookingStatus

logger = logging.getLogger("bookings.clock")

# With nothing pending it still looks now and then, for what another process may have added.
LONGEST_SLEEP = 3 * 60 * 60
AFTER_AN_ERROR = 60

_wake = threading.Event()
_start = threading.Lock()
_thread = None


def tick(now=None):
    """Do what is due. Returns the seconds until there is something else to do."""
    now = now or timezone.now()
    services.expire_stale_bookings(now)
    services.remind_expiring_bookings(now)

    following = Booking.objects.filter(status=BookingStatus.PENDING).aggregate(
        remind=Min("remind_at"), expire=Min("expires_at")
    )
    moments = [moment for moment in following.values() if moment is not None]
    if not moments:
        return LONGEST_SLEEP
    # A little after the moment, never before it, and never in a tight loop.
    return min(max((min(moments) - now).total_seconds(), 0) + 1, LONGEST_SLEEP)


def _run():
    while True:
        _wake.clear()
        try:
            delay = tick()
        except Exception:
            logger.exception("the clock failed; trying again")
            delay = AFTER_AN_ERROR
        finally:
            # Not a request: nobody else closes this thread's connection, and an open one keeps the database up.
            connections.close_all()
        _wake.wait(delay)


def start():
    """Called once per server process (config/wsgi.py). Commands and tests do not have a clock."""
    global _thread
    with _start:
        if _thread is None:
            _thread = threading.Thread(target=_run, name="bookings-clock", daemon=True)
            _thread.start()


def wake():
    """A new pending booking may be due before what the clock is waiting for."""
    _wake.set()
