from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.text import slugify

from apps.accounts.models import Membership
from apps.accounts.password_reset import reset_link
from apps.billing import services as billing
from apps.businesses.models import Business
from apps.businesses.validators import RESERVED_SLUGS
from apps.notifications import messages
from apps.notifications.mail import send_email

from . import activity

User = get_user_model()

SLUG_MAX = 63


class SlugTaken(Exception):
    """The requested link is already used, or reserved."""


def unique_slug(name):
    """A free link made from the name: 'Canchas Los Andes' -> 'canchas-los-andes', then '-2', '-3'."""
    base = (slugify(name) or "negocio")[: SLUG_MAX - 4]
    candidate, number = base, 1
    while candidate in RESERVED_SLUGS or Business.objects.filter(slug=candidate).exists():
        number += 1
        candidate = f"{base}-{number}"
    return candidate


def _notify_after_commit(function, *args):
    def send_notice():
        function(*args)

    transaction.on_commit(send_notice, robust=True)


def send_access_email(user, business):
    """Let someone into a business: a link to choose a password if they never signed in, otherwise
    a reminder of where to sign in. Never raises (see send_email)."""
    if user.has_usable_password() or user.last_login is not None:
        subject, body = messages.user_added(user, business)
    else:
        subject, body = messages.owner_welcome(user, business, reset_link(user))
    send_email([user.email], subject, body, event="access_email")


def add_member(*, actor, business, email, first_name="", last_name="", role=Membership.Role.STAFF, notify=True):
    """Give someone a place in the business, creating their account when they have none.

    A new account has no password: the access email lets them choose one. An existing account
    keeps everything it had. Returns (membership, account_created). With notify=False no email is
    sent: the team hands over a temporary password instead.
    """
    email = User.objects.normalize_email(email)
    with transaction.atomic():
        user = User.objects.filter(email=email).first()
        created = user is None
        if created:
            user = User.objects.create_user(email, None, first_name=first_name, last_name=last_name)
        membership, _ = Membership.objects.get_or_create(user=user, business=business, defaults={"role": role})
        activity.record(actor, activity.USER_ADDED, business, email=email, role=membership.role, account_created=created)
        if notify:
            _notify_after_commit(send_access_email, user, business)
    return membership, created


def create_business(
    *,
    actor,
    name,
    owner,
    subscription,
    slug=None,
    business_type="generic",
    category="",
    timezone="America/Lima",
    notify=True,
):
    """Open a business: the business, its owner, and its subscription, in one go.

    `owner` is {email, first_name, last_name}; `subscription` is {price, valid_until, plan_name}.
    Raises SlugTaken when a link was asked for and cannot be used.
    """
    if slug is not None and (slug in RESERVED_SLUGS or Business.objects.filter(slug=slug).exists()):
        raise SlugTaken()

    with transaction.atomic():
        business = Business.objects.create(
            name=name,
            slug=slug or unique_slug(name),
            business_type=business_type,
            category=category,
            timezone=timezone,
        )
        membership, account_created = add_member(
            actor=actor,
            business=business,
            email=owner["email"],
            first_name=owner.get("first_name", ""),
            last_name=owner.get("last_name", ""),
            role=Membership.Role.OWNER,
            notify=notify,
        )
        billing.start_subscription(business=business, **subscription)
        activity.record(
            actor,
            activity.BUSINESS_CREATED,
            business,
            business_type=business_type,
            owner=membership.user.email,
            valid_until=str(subscription["valid_until"]),
        )
    return business, membership.user, account_created


# What a new branch takes from the business it comes from (D150): how it works and how it is paid, not where it
# is. The pictures are left out on purpose: two businesses sharing one file would lose it when either replaced it.
BRANCH_COPIES = ["business_type", "category", "timezone", "settings", "accent", "phone", "whatsapp", "features",
                 "house_rules", "payment_methods", "payment_instructions", "instagram", "facebook", "tiktok", "website", "listed"]


def copy_catalog(origin, branch):
    """The spaces with their weekly hours, and the services with their rates, as the origin has them. No bookings."""
    from apps.availability.models import AvailabilityRule
    from apps.catalog.models import RentalRate, Resource, Service

    for resource in Resource.objects.filter(business=origin):
        copy = Resource.objects.create(business=branch, name=resource.name, is_active=resource.is_active, position=resource.position)
        AvailabilityRule.objects.bulk_create(
            AvailabilityRule(business=branch, resource=copy, weekday=rule.weekday, start_time=rule.start_time, end_time=rule.end_time)
            for rule in resource.availability_rules.all()
        )
        for service in Service.objects.filter(resource=resource).prefetch_related("rates"):
            twin = Service.objects.create(
                business=branch, resource=copy, name=service.name, kind=service.kind,
                duration_minutes=service.duration_minutes, max_duration_minutes=service.max_duration_minutes,
                block_minutes=service.block_minutes, reference_price=service.reference_price, settings=service.settings,
                is_active=service.is_active, description=service.description, includes=service.includes,
            )
            RentalRate.objects.bulk_create(
                RentalRate(service=twin, weekdays=rate.weekdays, starts_at=rate.starts_at, ends_at=rate.ends_at, price_per_hour=rate.price_per_hour)
                for rate in service.rates.all()
            )


def create_branch(*, actor, origin, name, address, subscription, slug=None, with_catalog=False):
    """Another branch of a business (D150): its own page and subscription, the same owners.

    The owners keep their accounts and passwords: the branch just appears in their panel, beside the other.
    Returns the branch and its owners.
    """
    if slug is not None and (slug in RESERVED_SLUGS or Business.objects.filter(slug=slug).exists()):
        raise SlugTaken()

    with transaction.atomic():
        branch = Business.objects.create(
            name=name, slug=slug or unique_slug(name), address=address,
            **{field: getattr(origin, field) for field in BRANCH_COPIES},
        )
        owners = [membership.user for membership in origin.memberships.filter(role=Membership.Role.OWNER).select_related("user")]
        for owner in owners:
            Membership.objects.create(user=owner, business=branch, role=Membership.Role.OWNER)
            activity.record(actor, activity.USER_ADDED, branch, email=owner.email, role=Membership.Role.OWNER, account_created=False)
        billing.start_subscription(business=branch, **subscription)
        if with_catalog:
            copy_catalog(origin, branch)
        activity.record(
            actor, activity.BUSINESS_CREATED, branch, business_type=branch.business_type,
            owner=", ".join(owner.email for owner in owners), valid_until=str(subscription["valid_until"]),
            branch_of=origin.slug, with_catalog=with_catalog,
        )
    return branch, owners


def businesses_of(email):
    """The businesses this email is an owner of, to warn before opening another under it."""
    email = User.objects.normalize_email(email).strip()
    return Business.objects.filter(memberships__role=Membership.Role.OWNER, memberships__user__email__iexact=email).order_by("name")


def owner_index():
    """For every business, the other businesses that share one of its owners: {business id: [(slug, name), ...]}."""
    rows = Membership.objects.filter(role=Membership.Role.OWNER).values_list("user_id", "business_id", "business__slug", "business__name")
    by_user = {}
    for user_id, business_id, slug, name in rows:
        by_user.setdefault(user_id, []).append((business_id, slug, name))
    index = {}
    for businesses in by_user.values():
        for business_id, _, _ in businesses:
            siblings = index.setdefault(business_id, {})
            for other_id, slug, name in businesses:
                if other_id != business_id:
                    siblings[slug] = name
    return {business_id: sorted(siblings.items(), key=lambda pair: pair[1]) for business_id, siblings in index.items()}
