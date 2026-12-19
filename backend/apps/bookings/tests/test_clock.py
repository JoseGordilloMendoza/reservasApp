from datetime import datetime, timedelta, timezone
from unittest import mock

import pytest

from apps.bookings import clock, services
from apps.bookings.models import BookingStatus
from apps.notifications import events

NOW = datetime(2030, 1, 7, 15, 0, tzinfo=timezone.utc)
MINUTE = timedelta(minutes=1)

pytestmark = pytest.mark.django_db


@pytest.fixture
def told(django_capture_on_commit_callbacks):
    """Run something and say which bookings were told about, by event."""

    def _run(action):
        with mock.patch.object(events, "booking_about_to_expire") as remind:
            with mock.patch.object(events, "booking_expired") as expire:
                with django_capture_on_commit_callbacks(execute=True):
                    result = action()
        return result, [c.args[0] for c in remind.call_args_list], [c.args[0] for c in expire.call_args_list]

    return _run


@pytest.mark.parametrize(
    ("hold", "before_the_end"), [(30, 15), (60, 30), (120, 30), (720, 30), (10, 5), (9, None)]
)
def test_the_business_is_reminded_with_time_to_answer(hold, before_the_end):
    end = NOW + hold * MINUTE
    expected = None if before_the_end is None else end - before_the_end * MINUTE
    assert services.reminder_time(NOW, end) == expected


def test_a_confirmed_booking_has_nothing_to_remind():
    assert services.reminder_time(NOW, None) is None


def test_it_reminds_once_and_only_when_it_is_time(make_booking, told):
    booking = make_booking(remind_at=NOW + 15 * MINUTE, expires_at=NOW + 30 * MINUTE)

    assert told(lambda: clock.tick(NOW))[1:] == ([], [])
    assert told(lambda: clock.tick(NOW + 15 * MINUTE))[1:] == ([booking.pk], [])
    assert told(lambda: clock.tick(NOW + 16 * MINUTE))[1:] == ([], [])


def test_an_answered_booking_is_left_alone(make_booking, told):
    make_booking(status=BookingStatus.CONFIRMED, remind_at=NOW - MINUTE, expires_at=NOW + MINUTE)
    assert told(lambda: clock.tick(NOW))[1:] == ([], [])


def test_after_being_asleep_it_releases_what_ran_out_without_reminding(make_booking, told):
    booking = make_booking(remind_at=NOW - 60 * MINUTE, expires_at=NOW - 45 * MINUTE)

    _, reminded, expired = told(lambda: clock.tick(NOW))

    assert (reminded, expired) == ([], [booking.pk])
    booking.refresh_from_db()
    assert booking.status == BookingStatus.EXPIRED


def test_it_sleeps_until_the_next_thing_to_do(make_booking, told):
    assert told(lambda: clock.tick(NOW))[0] == clock.LONGEST_SLEEP

    make_booking(remind_at=NOW + 15 * MINUTE, expires_at=NOW + 30 * MINUTE)
    assert told(lambda: clock.tick(NOW))[0] == 15 * 60 + 1
    # Reminded, what comes next is the end of the hold.
    assert told(lambda: clock.tick(NOW + 15 * MINUTE))[0] == 15 * 60 + 1


def test_a_booking_answered_at_the_last_moment_is_not_bothered(make_booking):
    booking = make_booking(status=BookingStatus.CONFIRMED, expires_at=NOW)
    with mock.patch.object(events, "_push_team") as push:
        events.booking_about_to_expire(booking.pk)
    push.assert_not_called()


def test_the_notice_says_until_when_there_is_time(make_booking):
    booking = make_booking(expires_at=NOW)  # 10:00 in Lima
    with mock.patch.object(events, "_push_team") as push:
        events.booking_about_to_expire(booking.pk)
    assert push.call_args.args[2] == "Se libera a las 10:00: confírmala"
