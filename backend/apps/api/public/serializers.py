from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.bookings.models import Booking, BookingStatus
from apps.bookings.phone import InvalidPhone, normalize_phone
from apps.bookings.services import attendance_is_open, cancellation_deadline
from apps.businesses.models import Business
from apps.businesses.settings_schema import effective_settings
from apps.catalog.models import Resource, Service
from apps.images.storage import public_url
from apps.reviews.models import Review
from apps.reviews.services import review_is_open


class ErrorSerializer(serializers.Serializer):
    code = serializers.CharField()
    detail = serializers.CharField()


# --- business profile ---------------------------------------------------------


class RentalRatePublicSerializer(serializers.Serializer):
    weekdays = serializers.ListField(child=serializers.IntegerField(), help_text="0 = Monday ... 6 = Sunday")
    starts_at = serializers.TimeField()
    ends_at = serializers.TimeField(help_text="00:00 means until midnight.")
    price_per_hour = serializers.DecimalField(max_digits=8, decimal_places=2)


class ServicePublicSerializer(serializers.ModelSerializer):
    includes = serializers.SerializerMethodField(help_text="What it includes, one item each; empty when not said.")
    rates = RentalRatePublicSerializer(
        many=True, read_only=True, help_text="By time only: prices per hour by day and time (RN-107)."
    )
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "kind",
            "duration_minutes",
            "max_duration_minutes",
            "block_minutes",
            "reference_price",
            "rates",
            "description",
            "includes",
            "image_url",
        ]
        extra_kwargs = {
            "kind": {"help_text": "fixed: by appointment. rental: by time (D135)."},
            "duration_minutes": {"help_text": "Fixed: the duration. By time: the shortest booking."},
            "reference_price": {"help_text": "Fixed: the price. By time: the price per hour outside any rate."},
        }

    def get_includes(self, service) -> list[str]:
        return [line for line in service.includes.splitlines() if line.strip()]

    def get_image_url(self, service) -> str | None:
        return public_url(service.image)


class ResourcePublicSerializer(serializers.ModelSerializer):
    services = ServicePublicSerializer(source="active_services", many=True)

    class Meta:
        model = Resource
        fields = ["id", "name", "services"]


class LogoUrlMixin(serializers.Serializer):
    """The address of the business's logo, or null when it has none."""

    logo_url = serializers.SerializerMethodField()

    def get_logo_url(self, business) -> str | None:
        return public_url(business.logo)


class ReviewsSummarySerializer(serializers.Serializer):
    count = serializers.IntegerField(help_text="Visible reviews.")
    average = serializers.FloatField(allow_null=True, help_text="One decimal; null with fewer than 3 reviews (RN-104).")


class OpeningWindowSerializer(serializers.Serializer):
    opens = serializers.CharField(help_text="Local time, HH:MM.")
    closes = serializers.CharField(help_text="Local time, HH:MM; 24:00 means midnight at the end of the day.")


class OpeningDaySerializer(serializers.Serializer):
    weekday = serializers.IntegerField(help_text="0 is Monday, 6 is Sunday.")
    windows = OpeningWindowSerializer(many=True, help_text="Empty on a day the business is closed.")


class BusinessPublicSerializer(LogoUrlMixin, serializers.ModelSerializer):
    open_override = serializers.SerializerMethodField(
        help_text="\"open\" or \"closed\" when the owner set it by hand for today; null means the weekly hours decide."
    )
    resources = ResourcePublicSerializer(source="active_resources", many=True)
    reviews = ReviewsSummarySerializer(source="reviews_summary", read_only=True, help_text="How many visible reviews, and their average from three on.")
    opening_hours = OpeningDaySerializer(
        many=True,
        read_only=True,
        help_text="The weekly hours of its active resources together, Monday first. Blocks are not taken into account.",
    )
    cover_url = serializers.SerializerMethodField()
    booking_mode = serializers.SerializerMethodField()
    block_minutes = serializers.SerializerMethodField()
    accepting_bookings = serializers.BooleanField(
        read_only=True,
        help_text="False when the business is suspended or past due: no resources are offered.",
    )

    class Meta:
        model = Business
        fields = [
            "name",
            "slug",
            "logo_url",
            "cover_url",
            "description",
            "address",
            "phone",
            "whatsapp",
            "accent",
            "features",
            "instagram",
            "facebook",
            "tiktok",
            "website",
            "maps_url",
            "house_rules",
            "payment_methods",
            "business_type",
            "category",
            "timezone",
            "booking_mode",
            "block_minutes",
            "accepting_bookings",
            "resources",
            "opening_hours",
            "open_override",
            "reviews",
        ]

    def get_cover_url(self, business) -> str | None:
        return public_url(business.cover)

    def get_booking_mode(self, business) -> str:
        return effective_settings(business)["booking_mode"]

    def get_block_minutes(self, business) -> int:
        return effective_settings(business)["default_block_minutes"]

    @extend_schema_field(serializers.ChoiceField(choices=["open", "closed"], allow_null=True))
    def get_open_override(self, business):
        return business.open_override_today()


class BusinessSearchResultSerializer(LogoUrlMixin, serializers.ModelSerializer):
    matched_service = serializers.SerializerMethodField(
        help_text="The service it was found by, when the name did not match (D131); null otherwise."
    )

    class Meta:
        model = Business
        fields = ["name", "slug", "logo_url", "business_type", "category", "accent", "address", "matched_service"]

    def get_matched_service(self, business) -> str | None:
        return getattr(business, "matched_service", None)


class BusinessCardSerializer(LogoUrlMixin, serializers.ModelSerializer):
    """A card of the home page showcase: the cover is its picture."""

    cover_url = serializers.SerializerMethodField()

    class Meta:
        model = Business
        fields = ["name", "slug", "logo_url", "cover_url", "business_type", "category", "accent", "address", "description"]

    def get_cover_url(self, business) -> str | None:
        return public_url(business.cover)


# --- availability -------------------------------------------------------------


class AvailabilityQuerySerializer(serializers.Serializer):
    resource = serializers.IntegerField()
    service = serializers.IntegerField()
    date = serializers.DateField()
    to_date = serializers.DateField(required=False)


class SlotSerializer(serializers.Serializer):
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()


class AvailabilityResponseSerializer(serializers.Serializer):
    timezone = serializers.CharField(help_text="Business timezone; slots are in UTC.")
    slots = SlotSerializer(many=True)


class RentalDayQuerySerializer(serializers.Serializer):
    resource = serializers.IntegerField()
    service = serializers.IntegerField()
    date = serializers.DateField(help_text="A local date of the business.")


class RentalBlockSerializer(serializers.Serializer):
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    state = serializers.ChoiceField(
        choices=["free", "taken", "unavailable"],
        help_text="taken: a booking or a block, never whose. unavailable: too soon to book, or gone.",
    )
    price = serializers.DecimalField(
        max_digits=8, decimal_places=2, allow_null=True, required=False, help_text="Price for this block, or null."
    )


class RentalEndSerializer(serializers.Serializer):
    ends_at = serializers.DateTimeField()
    price = serializers.DecimalField(
        max_digits=8, decimal_places=2, allow_null=True, help_text="Null when some part has no price."
    )


class RentalStartSerializer(serializers.Serializer):
    starts_at = serializers.DateTimeField()
    ends = RentalEndSerializer(many=True, help_text="From the shortest to the longest booking.")


class RentalDayResponseSerializer(serializers.Serializer):
    timezone = serializers.CharField(help_text="Business timezone; times are in UTC.")
    block_minutes = serializers.IntegerField()
    blocks = RentalBlockSerializer(many=True)
    starts = RentalStartSerializer(many=True)


# --- creating a booking -------------------------------------------------------


class CustomerInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    phone = serializers.CharField(
        max_length=30, help_text="Peruvian mobile (987654321) or international (+57...)."
    )
    email = serializers.EmailField(required=False, allow_blank=True, default="")

    def validate_phone(self, value):
        try:
            return normalize_phone(value)
        except InvalidPhone:
            raise serializers.ValidationError("El número de celular no es válido.")


class SlotInputSerializer(serializers.Serializer):
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()


class CreateBookingSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    starts_at = serializers.DateTimeField(
        required=False, help_text="Start of a slot returned by availability."
    )
    ends_at = serializers.DateTimeField(
        required=False,
        help_text=(
            "By time only: one of the ends the rental day offers for that start. Without it, the shortest "
            "booking. A fixed service ignores it."
        ),
    )
    slots = SlotInputSerializer(
        many=True,
        required=False,
        help_text="Multiple selected blocks/intervals in blocks mode.",
    )
    customer = CustomerInputSerializer()
    accepted_terms = serializers.BooleanField()
    google_credential = serializers.CharField(
        required=False,
        allow_blank=True,
        write_only=True,
        help_text=(
            "The ID token Google gave the customer, when they signed in with it. The server verifies it; "
            "the booking is then made by a verified customer."
        ),
    )

    def validate_accepted_terms(self, value):
        if not value:
            raise serializers.ValidationError("Debes aceptar los términos para reservar.")
        return value

    def validate(self, attrs):
        if not attrs.get("slots") and not attrs.get("starts_at"):
            raise serializers.ValidationError({"starts_at": "Elige al menos un horario."})
        return attrs


# --- booking details ----------------------------------------------------------


class ResourceRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Resource
        fields = ["id", "name"]


class ServiceRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = ["id", "name"]


class BusinessRefSerializer(serializers.ModelSerializer):
    """The business on a booking: what the customer needs to find the place and to behave once there."""

    class Meta:
        model = Business
        fields = ["name", "slug", "address", "maps_url", "house_rules"]


class ReviewPublicSerializer(serializers.ModelSerializer):
    """A review as anyone sees it: the author's first name and initial, never how to reach them (RN-101)."""

    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "author_name", "created_at", "reply", "replied_at"]


class BookingPublicSerializer(serializers.ModelSerializer):
    business = BusinessRefSerializer()
    resource = ResourceRefSerializer()
    service = ServiceRefSerializer()
    customer_name = serializers.CharField(source="customer.name")
    price = serializers.DecimalField(
        source="price_snapshot", max_digits=8, decimal_places=2, allow_null=True
    )
    duration_minutes = serializers.IntegerField(source="duration_snapshot")
    can_cancel = serializers.SerializerMethodField()
    cancel_deadline = serializers.SerializerMethodField()
    attendance_confirmed = serializers.SerializerMethodField(help_text="Whether the customer already said they are coming.")
    can_confirm_attendance = serializers.SerializerMethodField(
        help_text="Whether they can say it now: a confirmed booking, in the day before it starts."
    )
    payment_instructions = serializers.CharField(source="business.payment_instructions")
    payment_methods = serializers.JSONField(source="business.payment_methods", help_text="How the business gets paid (D132).")
    can_review = serializers.SerializerMethodField(
        help_text="Whether a review can be written or changed now: completed, booked with Google, within 30 days."
    )
    review = serializers.SerializerMethodField(help_text="The review of this booking, if there is one.")
    series_bookings = serializers.SerializerMethodField(
        help_text="When multiple non-contiguous intervals were booked together, all intervals in the series."
    )
    total_duration_minutes = serializers.SerializerMethodField()
    total_price = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "code",
            "payment_status",
            "payment_instructions",
            "payment_methods",
            "status",
            "starts_at",
            "ends_at",
            "expires_at",
            "business",
            "resource",
            "service",
            "customer_name",
            "price",
            "duration_minutes",
            "total_duration_minutes",
            "total_price",
            "series_bookings",
            "can_cancel",
            "cancel_deadline",
            "attendance_confirmed",
            "can_confirm_attendance",
            "can_review",
            "review",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_can_cancel(self, booking):
        if booking.status == BookingStatus.PENDING:
            return True
        return (
            booking.status == BookingStatus.CONFIRMED
            and timezone.now() <= cancellation_deadline(booking)
        )

    @extend_schema_field(serializers.BooleanField())
    def get_attendance_confirmed(self, booking):
        return booking.customer_confirmed_at is not None

    @extend_schema_field(serializers.BooleanField())
    def get_can_confirm_attendance(self, booking):
        return attendance_is_open(booking, timezone.now())

    @extend_schema_field(serializers.BooleanField())
    def get_can_review(self, booking):
        return review_is_open(booking, timezone.now())

    @extend_schema_field(ReviewPublicSerializer(allow_null=True))
    def get_review(self, booking):
        review = getattr(booking, "review", None)
        return ReviewPublicSerializer(review).data if review else None

    @extend_schema_field(serializers.DateTimeField())
    def get_cancel_deadline(self, booking):
        """Last moment to cancel a confirmed booking online. Pending ones can always be cancelled."""
        return cancellation_deadline(booking)

    def _series_qs(self, booking):
        if not booking.series_id:
            return []
        if not hasattr(booking, "_cached_series"):
            booking._cached_series = list(
                Booking.objects.filter(series_id=booking.series_id).order_by("starts_at", "id")
            )
        return booking._cached_series

    def get_series_bookings(self, booking) -> list[dict]:
        items = self._series_qs(booking)
        if len(items) <= 1:
            return []
        return [
            {
                "code": item.code,
                "starts_at": item.starts_at,
                "ends_at": item.ends_at,
                "duration_minutes": item.duration_snapshot,
                "price": f"{item.price_snapshot:.2f}" if item.price_snapshot is not None else None,
                "status": item.status,
            }
            for item in items
        ]

    def get_total_duration_minutes(self, booking) -> int:
        items = self._series_qs(booking)
        if len(items) <= 1:
            return booking.duration_snapshot
        return sum(item.duration_snapshot for item in items)

    def get_total_price(self, booking) -> str | None:
        items = self._series_qs(booking)
        if len(items) <= 1:
            return f"{booking.price_snapshot:.2f}" if booking.price_snapshot is not None else None
        if any(item.price_snapshot is None for item in items):
            return None
        total = sum(item.price_snapshot for item in items)
        return f"{total:.2f}"


class BookingCreatedSerializer(BookingPublicSerializer):
    manage_token = serializers.CharField(
        read_only=True,
        help_text="Shown only once. Needed to view or cancel the booking later.",
    )

    class Meta(BookingPublicSerializer.Meta):
        fields = BookingPublicSerializer.Meta.fields + ["manage_token"]


# --- reviews (D123) -------------------------------------------------------------


class BusinessReviewsSerializer(ReviewsSummarySerializer):
    results = ReviewPublicSerializer(many=True, help_text="The latest visible reviews, newest first.")


class WriteReviewSerializer(serializers.Serializer):
    google_credential = serializers.CharField(
        required=False, help_text="The ID token of the Google account the booking was made with. Not needed signed in."
    )
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate_comment(self, value):
        # Tidy the spaces of each line, keep the line breaks the person wrote.
        return "\n".join(" ".join(line.split()) for line in value.splitlines()).strip()


class DeleteReviewSerializer(serializers.Serializer):
    google_credential = serializers.CharField(required=False, help_text="Not needed signed in.")


# --- the customer's account (D130) ---------------------------------------------------

MAX_FAVORITES = 30


class SignInSerializer(serializers.Serializer):
    google_credential = serializers.CharField(help_text="The ID token Google gave the customer.")


class FavoriteBusinessSerializer(LogoUrlMixin, serializers.ModelSerializer):
    """A saved business, with what a list of favorites shows of it."""

    class Meta:
        model = Business
        fields = ["slug", "name", "accent", "business_type", "category", "address", "logo_url"]


class AccountSerializer(serializers.Serializer):
    name = serializers.CharField()
    email = serializers.EmailField()
    phone = serializers.CharField(help_text="The phone remembered for the next booking; empty when none.")
    favorites = serializers.SerializerMethodField(help_text="The saved businesses, newest first.")

    @extend_schema_field(FavoriteBusinessSerializer(many=True))
    def get_favorites(self, account):
        found = {business.slug: business for business in Business.objects.filter(slug__in=account.favorites)}
        # In the order saved; a business that no longer exists is left out.
        return FavoriteBusinessSerializer([found[slug] for slug in account.favorites if slug in found], many=True).data


class CustomerSessionSerializer(serializers.Serializer):
    token = serializers.CharField(help_text="Send it in the X-Customer-Session header. It lasts 30 days.")
    account = AccountSerializer()


class AccountUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)

    def validate_name(self, value):
        return " ".join(value.split())

    def validate_phone(self, value):
        if not value.strip():
            return ""
        try:
            return normalize_phone(value)
        except InvalidPhone as error:
            raise serializers.ValidationError(str(error))


class FavoritesUpdateSerializer(serializers.Serializer):
    slugs = serializers.ListField(
        child=serializers.SlugField(max_length=60), max_length=MAX_FAVORITES, help_text="All of them, newest first."
    )

    def validate_slugs(self, value):
        # Once each, in the order given, only businesses that exist.
        unique = list(dict.fromkeys(value))
        existing = set(Business.objects.filter(slug__in=unique).values_list("slug", flat=True))
        return [slug for slug in unique if slug in existing]


class AccountBookingSerializer(serializers.ModelSerializer):
    """One booking in "Mis reservas", opened by its id with the session."""

    business = BusinessRefSerializer()
    service = ServiceRefSerializer()
    resource = ResourceRefSerializer()
    timezone = serializers.CharField(source="business.timezone")

    class Meta:
        model = Booking
        fields = ["id", "code", "status", "starts_at", "ends_at", "business", "service", "resource", "timezone"]
