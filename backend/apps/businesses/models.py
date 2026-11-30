from zoneinfo import ZoneInfo

from django.db import models
from django.utils import timezone

from .categories import CATEGORIES, DEFAULT_FOR_TYPE
from .features import validate_features
from .presets import preset_settings
from .search import normalize_for_search
from .settings_schema import validate_settings
from .validators import validate_slug_not_reserved


class OpenOverride(models.TextChoices):
    OPEN = "open", "Open"
    CLOSED = "closed", "Closed"


class Business(models.Model):
    class BusinessType(models.TextChoices):
        GENERIC = "generic", "Generic"
        COURT = "court", "Court"
        PSYCHOLOGIST = "psychologist", "Psychologist"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspended"

    class Accent(models.TextChoices):
        """Color the business's public page is built around. The frontend defines the shades."""

        BRAND = "brand", "Brand"
        TANGERINE = "tangerine", "Tangerine"
        SUNFLOWER = "sunflower", "Sunflower"
        MINT = "mint", "Mint"
        SKY = "sky", "Sky"
        ROSE = "rose", "Rose"

    slug = models.SlugField(max_length=63, unique=True, validators=[validate_slug_not_reserved])
    name = models.CharField(max_length=120)
    # Public page. Phone numbers are stored in international format (+51987654321).
    description = models.TextField(blank=True)
    address = models.CharField(max_length=200, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    whatsapp = models.CharField(max_length=20, blank=True)
    accent = models.CharField(max_length=20, choices=Accent.choices, default=Accent.BRAND)
    business_type = models.CharField(
        max_length=20, choices=BusinessType.choices, default=BusinessType.GENERIC
    )
    # What customers look for (D129): set from the type when created, then chosen by the owner.
    category = models.CharField(max_length=20, choices=CATEGORIES, blank=True)
    timezone = models.CharField(max_length=64, default="America/Lima")
    settings = models.JSONField(default=dict, blank=True, validators=[validate_settings])
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    # Whether the home page may show it, in the search and in the directory. On unless its owner turns it off.
    listed = models.BooleanField(default=True)
    # How a customer pays this business (a Yape number, an account). Shown on the booking, never used by the platform.
    payment_instructions = models.CharField(max_length=300, blank=True)
    # Yape, Plin, transfer and cash, each with its data (D132); see payments.py.
    payment_methods = models.JSONField(default=dict, blank=True)
    # What the place has, from the fixed list in features.py; shown as chips on the public page.
    features = models.JSONField(default=list, blank=True, validators=[validate_features])
    # Links the page shows, already cleaned by links.py (https only, on the right site).
    instagram = models.CharField(max_length=200, blank=True)
    facebook = models.CharField(max_length=200, blank=True)
    tiktok = models.CharField(max_length=200, blank=True)
    website = models.CharField(max_length=200, blank=True)
    # A Google Maps link to the place. Without it the page searches the address.
    maps_url = models.CharField(max_length=300, blank=True)
    # What the business asks of whoever comes, one rule per line. Shown on the page and on the booking.
    house_rules = models.CharField(max_length=600, blank=True)
    # Where its logo and cover are kept (D119): only the key, e.g. "b12/logo-3fa9c1d2e4b56789.webp". The address
    # a browser uses is made from it by images.storage.public_url, so a new domain changes nothing stored.
    logo = models.CharField(max_length=120, blank=True, editable=False)
    cover = models.CharField(max_length=120, blank=True, editable=False)
    # The owner can say "open now" or "closed today" by hand (D127). It is worth only on the day it was set, in
    # the business's calendar, so a forgotten switch goes back to the weekly hours the next day.
    open_override = models.CharField(max_length=6, choices=OpenOverride.choices, blank=True, editable=False)
    open_override_on = models.DateField(null=True, blank=True, editable=False)
    # The name as the search compares it: lowercase, no accents. Kept up to date by save().
    search_name = models.CharField(max_length=120, blank=True, editable=False, db_index=True)
    # Why and when the platform team suspended it; cleared on reactivation.
    suspended_reason = models.CharField(max_length=200, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name_plural = "businesses"

    def save(self, *args, **kwargs):
        # A new business starts from its type's preset unless settings were given.
        if self._state.adding and not self.settings:
            self.settings = preset_settings(self.business_type)
        if self._state.adding and not self.category:
            self.category = DEFAULT_FOR_TYPE.get(self.business_type, "otros")

        self.search_name = normalize_for_search(self.name)
        # A save that names its fields must carry the search name along when the name is among them.
        fields = kwargs.get("update_fields")
        if fields is not None and "name" in fields:
            kwargs["update_fields"] = {*fields, "search_name"}
        super().save(*args, **kwargs)

    def local_today(self):
        return timezone.now().astimezone(ZoneInfo(self.timezone)).date()

    def open_override_today(self) -> str | None:
        """`open` or `closed` when the owner set it by hand today; None means the weekly hours decide (D127)."""
        if self.open_override and self.open_override_on == self.local_today():
            return self.open_override
        return None

    def __str__(self):
        return self.name
