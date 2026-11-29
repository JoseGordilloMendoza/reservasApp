from datetime import UTC, datetime, timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

URL = "panel-business-open-now"

# 10:00 in Lima (UTC-5) on Monday, November 16, 2026.
MORNING = datetime(2026, 11, 16, 15, 0, tzinfo=UTC)


@pytest.fixture
def clock(monkeypatch):
    """Sets the clock the views and the model read."""

    def set_to(moment):
        monkeypatch.setattr(timezone, "now", lambda: moment)

    set_to(MORNING)
    return set_to


def public_override(client, business):
    return client.get(reverse("public-business", kwargs={"slug": business.slug})).json()["open_override"]


@pytest.mark.parametrize("mode", ["open", "closed"])
def test_the_owner_says_by_hand_whether_it_is_open_and_the_page_says_so(panel, api_client, business, clock, mode):
    response = panel.put(reverse(URL), {"mode": mode}, format="json")

    assert response.status_code == 200
    assert response.json()["open_override"] == mode
    assert public_override(api_client, business) == mode


def test_back_to_the_weekly_hours(panel, api_client, business, clock):
    panel.put(reverse(URL), {"mode": "closed"}, format="json")

    response = panel.put(reverse(URL), {"mode": "auto"}, format="json")

    assert response.json()["open_override"] is None
    assert public_override(api_client, business) is None


def test_it_lasts_until_the_end_of_the_day_in_the_business_calendar(panel, api_client, business, clock):
    panel.put(reverse(URL), {"mode": "closed"}, format="json")

    # 23:30 in Lima is still the same day, although it is already the next day in UTC.
    clock(MORNING + timedelta(hours=13, minutes=30))
    assert public_override(api_client, business) == "closed"

    # Past midnight in Lima the weekly hours decide again: a forgotten switch does not stay "closed".
    clock(MORNING + timedelta(hours=14, minutes=1))
    assert public_override(api_client, business) is None


def test_nothing_is_said_by_hand_unless_the_owner_did(api_client, business, clock):
    assert public_override(api_client, business) is None


def test_an_unknown_mode_is_refused(panel, business, clock):
    response = panel.put(reverse(URL), {"mode": "maybe"}, format="json")

    assert response.status_code == 400
    business.refresh_from_db()
    assert business.open_override == ""


def test_only_people_of_the_business_can_change_it(other_panel, api_client, business, clock):
    other_panel.put(reverse(URL), {"mode": "closed"}, format="json")

    assert public_override(api_client, business) is None
