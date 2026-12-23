from datetime import time

import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import Membership
from apps.availability.models import AvailabilityRule
from apps.bookings.models import Booking
from apps.businesses.models import Business
from apps.catalog.models import RentalRate, Resource, Service
from apps.platformadmin.models import ActivityLog


@pytest.fixture
def origin(team, db, django_capture_on_commit_callbacks):
    """A business opened by the team, with a space, its hours, a rental service with a night rate."""
    with django_capture_on_commit_callbacks(execute=True):
        team.post(
            reverse("platform-businesses"),
            {"name": "Peloteros", "category": "canchas", "delivery": "credentials",
             "owner": {"email": "dueno@example.com"}, "subscription": {"price": "80.00", "trial_days": 30}},
            format="json",
        )
    business = Business.objects.get(slug="peloteros")
    business.whatsapp = "+51987654321"
    business.features = ["parking", "lighting"]
    business.payment_methods = {"cash": True}
    business.logo = "b1/logo-0123456789abcdef.webp"
    business.save()
    court = Resource.objects.create(business=business, name="Cancha 1")
    AvailabilityRule.objects.create(business=business, resource=court, weekday=0, start_time=time(8), end_time=time(23))
    rental = Service.objects.create(
        business=business, resource=court, name="Alquiler", kind="rental", duration_minutes=60,
        max_duration_minutes=180, block_minutes=30, reference_price=70, image="b1/service-0123456789abcdef.webp",
    )
    RentalRate.objects.create(service=rental, weekdays=[0, 1, 2, 3, 4], starts_at=time(18), ends_at=time(23), price_per_hour=90)
    return business


def branch(team, slug="peloteros", **overrides):
    data = {"name": "Peloteros Miraflores", "address": "Miraflores, Arequipa", "subscription": {"price": "80.00", "trial_days": 30}}
    data.update(overrides)
    return team.post(reverse("platform-branch", kwargs={"slug": slug}), data, format="json")


def test_a_branch_has_the_same_owner_and_how_the_business_works_but_its_own_page(team, origin):
    response = branch(team)

    assert response.status_code == 201
    new = Business.objects.get(slug="peloteros-miraflores")
    assert new.address == "Miraflores, Arequipa"
    assert (new.category, new.whatsapp, new.features, new.payment_methods) == ("canchas", "+51987654321", ["parking", "lighting"], {"cash": True})
    assert new.settings == origin.settings
    # Its own pictures, never the other's: replacing one would remove the other's file.
    assert new.logo == ""
    owner = Membership.objects.get(business=origin, role="owner").user
    assert Membership.objects.get(business=new).user == owner
    assert response.json()["owner"]["email"] == "dueno@example.com"
    assert new.subscription.price == 80
    assert not Resource.objects.filter(business=new).exists()
    log = ActivityLog.objects.get(business=new, action="business.created")
    assert log.detail["branch_of"] == "peloteros"


def test_it_can_start_with_the_same_spaces_hours_and_services_but_no_bookings_or_pictures(team, origin):
    branch(team, copy_catalog=True)

    new = Business.objects.get(slug="peloteros-miraflores")
    (court,) = Resource.objects.filter(business=new)
    assert court.name == "Cancha 1"
    assert AvailabilityRule.objects.filter(resource=court, weekday=0, start_time=time(8), end_time=time(23)).exists()
    (rental,) = Service.objects.filter(business=new)
    assert (rental.kind, rental.reference_price, rental.image) == ("rental", 70, "")
    assert RentalRate.objects.get(service=rental).price_per_hour == 90
    assert not Booking.objects.filter(business=new).exists()
    # The original keeps its own.
    assert Service.objects.filter(business=origin).count() == 1


def test_the_link_must_be_free(team, origin):
    response = branch(team, slug="peloteros", name="Peloteros 2")
    assert response.status_code == 201  # made from the name
    taken = team.post(
        reverse("platform-branch", kwargs={"slug": "peloteros"}),
        {"name": "Otra", "slug": "peloteros", "subscription": {"price": "80.00", "trial_days": 30}},
        format="json",
    )
    assert taken.status_code == 400
    assert taken.json()["slug"] == "Ese link ya está en uso."


def test_the_list_says_which_businesses_share_an_owner(team, origin):
    branch(team)

    rows = {row["slug"]: row for row in team.get(reverse("platform-businesses")).json()["results"]}

    assert rows["peloteros"]["same_owner"] == [{"slug": "peloteros-miraflores", "name": "Peloteros Miraflores"}]
    assert rows["peloteros-miraflores"]["same_owner"] == [{"slug": "peloteros", "name": "Peloteros"}]
    detail = team.get(reverse("platform-business", kwargs={"slug": "peloteros"})).json()
    assert detail["same_owner"] == [{"slug": "peloteros-miraflores", "name": "Peloteros Miraflores"}]


def test_the_team_can_ask_what_an_email_already_owns(team, origin):
    found = team.get(reverse("platform-owner-businesses"), {"email": " Dueno@Example.com "}).json()
    assert found["businesses"] == [{"slug": "peloteros", "name": "Peloteros"}]
    assert team.get(reverse("platform-owner-businesses"), {"email": "nadie@example.com"}).json()["businesses"] == []


def test_only_the_team_can_open_branches(origin):
    assert branch(APIClient()).status_code in (401, 403)
