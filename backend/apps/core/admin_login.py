"""The admin's sign-in page, with the same limits on attempts as the panel's. A
second door to the same accounts needs the same lock, and Django's own has none."""

import hashlib

from django.contrib import admin
from django.http import HttpResponse
from rest_framework.throttling import SimpleRateThrottle


class _AddressThrottle(SimpleRateThrottle):
    scope = "auth_login"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class _EmailThrottle(SimpleRateThrottle):
    """Shares its count with the panel's sign-in: five guesses at one account, through either door."""

    scope = "auth_login_email"

    def get_cache_key(self, request, view):
        email = request.POST.get("username", "").strip().lower()
        if not email:
            return None
        return self.cache_format % {"scope": self.scope, "ident": hashlib.sha256(email.encode()).hexdigest()}


def limited_admin_login(request):
    if request.method == "POST":
        # Both are asked, so an attempt always counts for the address and for the account.
        allowed = [throttle().allow_request(request, None) for throttle in (_AddressThrottle, _EmailThrottle)]
        if not all(allowed):
            return HttpResponse(
                "Demasiados intentos. Espera un minuto y vuelve a probar.",
                status=429,
                content_type="text/plain; charset=utf-8",
                headers={"Retry-After": "60"},
            )
    return admin.site.login(request)
