"""The session of a customer on the public site (D130), apart from the one of the business panel.

The server checks the Google token once and hands back a signed token of its own, sent in the
`X-Customer-Session` header. It says which account it is and expires after 30 days. Signing out is
forgetting it on the device.
"""

from datetime import timedelta

from django.core import signing

from .models import CustomerAccount

HEADER = "HTTP_X_CUSTOMER_SESSION"
SALT = "customer-session"
LIFETIME = timedelta(days=30)


def issue(account: CustomerAccount) -> str:
    return signing.dumps({"account": account.pk}, salt=SALT, compress=True)


def account_of(request) -> CustomerAccount | None:
    """The account the request comes from, or None when there is no valid session."""
    token = request.META.get(HEADER, "")
    if not token:
        return None
    try:
        data = signing.loads(token, salt=SALT, max_age=LIFETIME)
    except signing.BadSignature:
        return None
    return CustomerAccount.objects.filter(pk=data.get("account")).first()
