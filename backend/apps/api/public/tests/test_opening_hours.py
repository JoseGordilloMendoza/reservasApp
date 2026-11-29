from datetime import time

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.availability.hours import merge
from apps.availability.models import AvailabilityRule
from apps.businesses.models import Business

MONDAY, TUESDAY, SUNDAY = 0, 1, 6


@pytest.fixture
def api(db):
    return APIClient()


def rule(resource, weekday, start, end):
    return AvailabilityRule.objects.create(
        business=resource.business, resource=resource, weekday=weekday, start_time=start, end_time=end
    )


def hours_of(api, business):
    return api.get(reverse("public-business", kwargs={"slug": business.slug})).json()["opening_hours"]


def test_windows_that_overlap_or_touch_become_one():
    assert merge([(480, 720), (660, 840)]) == [(480, 840)]
    assert merge([(480, 720), (720, 840)]) == [(480, 840)]
    assert merge([(900, 1200), (480, 720)]) == [(480, 720), (900, 1200)]
    assert merge([]) == []


def test_the_page_gives_seven_days_monday_first_and_a_closed_day_has_no_windows(api, business, resource):
    rule(resource, MONDAY, time(8), time(12))
    rule(resource, MONDAY, time(16), time(22))

    hours = hours_of(api, business)

    assert [day["weekday"] for day in hours] == list(range(7))
    assert hours[MONDAY]["windows"] == [{"opens": "08:00", "closes": "12:00"}, {"opens": "16:00", "closes": "22:00"}]
    assert hours[TUESDAY]["windows"] == []


def test_two_spaces_with_different_hours_make_one_longer_day(api, business, resource, other_resource):
    rule(resource, TUESDAY, time(8), time(14))
    rule(other_resource, TUESDAY, time(12), time(20))

    assert hours_of(api, business)[TUESDAY]["windows"] == [{"opens": "08:00", "closes": "20:00"}]


def test_until_midnight_reads_as_twenty_four(api, business, resource):
    rule(resource, SUNDAY, time(18), time(0))

    assert hours_of(api, business)[SUNDAY]["windows"] == [{"opens": "18:00", "closes": "24:00"}]


def test_a_space_that_is_switched_off_does_not_count(api, business, resource, other_resource):
    rule(resource, MONDAY, time(8), time(12))
    rule(other_resource, MONDAY, time(18), time(22))
    other_resource.is_active = False
    other_resource.save()

    assert hours_of(api, business)[MONDAY]["windows"] == [{"opens": "08:00", "closes": "12:00"}]


def test_a_business_that_is_not_taking_bookings_shows_no_hours(api, business, resource):
    rule(resource, MONDAY, time(8), time(12))
    business.status = Business.Status.SUSPENDED
    business.save()

    data = api.get(reverse("public-business", kwargs={"slug": business.slug})).json()

    assert data["accepting_bookings"] is False
    assert all(day["windows"] == [] for day in data["opening_hours"])
