import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.throttling import SimpleRateThrottle

pytestmark = pytest.mark.django_db
URL = "/admin/login/"


@pytest.fixture(autouse=True)
def few_attempts(monkeypatch):
    monkeypatch.setattr(
        SimpleRateThrottle, "THROTTLE_RATES", {"auth_login": "4/min", "auth_login_email": "2/min"}
    )
    cache.clear()
    yield
    cache.clear()


def attempt(client, email="equipo@example.com", password="mala", **extra):
    return client.post(URL, {"username": email, "password": password}, **extra)


def test_guesses_at_one_account_are_limited_whatever_address_they_come_from(client):
    codes = [attempt(client, REMOTE_ADDR=f"10.0.0.{n}").status_code for n in range(3)]
    assert codes == [200, 200, 429]


def test_guesses_from_one_address_are_limited_whatever_account_they_try(client):
    codes = [attempt(client, email=f"persona{n}@example.com").status_code for n in range(5)]
    assert codes == [200, 200, 200, 200, 429]


def test_the_page_still_opens_and_lets_the_team_in(client):
    get_user_model().objects.create_superuser("equipo@example.com", "una-clave-larga-123")

    assert client.get(URL).status_code == 200
    response = attempt(client, password="una-clave-larga-123")
    assert response.status_code == 302


def test_opening_the_page_does_not_count_as_an_attempt(client):
    for _ in range(8):
        assert client.get(URL).status_code == 200
