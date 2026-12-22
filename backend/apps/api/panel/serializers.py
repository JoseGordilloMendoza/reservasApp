from datetime import time
from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from drf_spectacular.utils import extend_schema_field, inline_serializer
from rest_framework import serializers

from apps.api.public.serializers import (
    CustomerInputSerializer,
    ErrorSerializer,
    ResourceRefSerializer,
    ServiceRefSerializer,
)
from apps.availability.models import AvailabilityRule, Block
from apps.billing.services import standing
from apps.bookings.models import Booking, BookingEvent, BookingStatus, PaymentMethod, PaymentStatus
from apps.bookings.phone import InvalidPhone, normalize_phone
from apps.businesses.categories import CATEGORIES, suggested_service_kind
from apps.businesses.payments import clean_payment_methods
from apps.businesses.features import FEATURES
from apps.businesses.links import clean_facebook, clean_instagram, clean_maps_url, clean_tiktok, clean_website
from apps.businesses.models import Business
from apps.reviews.models import Review
from apps.businesses.presets import preset_for
from apps.businesses.settings_schema import effective_settings, validate_settings
from apps.catalog.models import RentalRate, Resource, Service
from apps.customers import trust
from apps.customers.models import Customer
from apps.images.storage import public_url


class PanelBusinessSerializer(serializers.ModelSerializer):
    settings = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    suggested_service_duration_minutes = serializers.SerializerMethodField()
    suggested_service_kind = serializers.SerializerMethodField()
    subscription = serializers.SerializerMethodField()
    support = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    cover_url = serializers.SerializerMethodField()
    open_override = serializers.SerializerMethodField()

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
            "listed",
            "payment_instructions",
            "payment_methods",
            "features",
            "instagram",
            "facebook",
            "tiktok",
            "website",
            "maps_url",
            "house_rules",
            "business_type",
            "category",
            "timezone",
            "status",
            "subscription",
            "support",
            "settings",
            "suggested_service_duration_minutes",
            "suggested_service_kind",
            "role",
            "open_override",
        ]

    @extend_schema_field(serializers.ChoiceField(choices=["open", "closed"], allow_null=True))
    def get_open_override(self, business):
        """`open` or `closed` when set by hand for today; null when the weekly hours decide (D127)."""
        return business.open_override_today()

    def get_logo_url(self, business) -> str | None:
        return public_url(business.logo)

    def get_cover_url(self, business) -> str | None:
        return public_url(business.cover)

    def get_settings(self, business) -> dict:
        """Every option with its effective value (defaults filled in)."""
        return effective_settings(business)

    def get_subscription(self, business) -> dict | None:
        """Where the subscription stands, so the panel can warn before the page closes. Null when
        the business has none (it never expires). Only what the warning needs: plan and price are
        managed from the platform panel."""
        current = standing(business)
        if current.state == "none":
            return None
        return {
            "state": current.state,
            "valid_until": current.valid_until,
            "grace_ends_on": current.grace_ends_on,
            "days_left": current.days_left,
        }

    def get_support(self, business) -> dict | None:
        """Set only while the platform team is inside, so the screen can say so."""
        membership = self.context["membership"]
        if not getattr(membership, "is_support", False):
            return None
        return {
            "session": membership.session.pk,
            "reason": membership.session.reason,
            "expires_at": membership.session.expires_at,
            "user": membership.user.email,
        }

    def get_role(self, business) -> str:
        return self.context["membership"].role

    def get_suggested_service_duration_minutes(self, business) -> int:
        """Starting duration for a new service, from the business type's preset."""
        return preset_for(business.business_type).service_duration_minutes

    @extend_schema_field(serializers.ChoiceField(choices=Service.Kind.choices))
    def get_suggested_service_kind(self, business) -> str:
        """How a new service should start in the form: by time for deportes and salas (RN-105)."""
        return suggested_service_kind(business.category)


def _optional_phone(value):
    if not value:
        return ""
    try:
        return normalize_phone(value)
    except InvalidPhone:
        raise serializers.ValidationError("El número de teléfono no es válido.")


def _clean_link(cleaner, value):
    try:
        return cleaner(value)
    except DjangoValidationError as error:
        raise serializers.ValidationError(error.messages)


class BusinessUpdateSerializer(serializers.ModelSerializer):
    """What the owner may change. The link, type, timezone and status are not editable."""

    settings = serializers.DictField(
        required=False,
        help_text="Only the options to change; the others keep their value.",
    )

    class Meta:
        model = Business
        fields = [
            "name",
            "description",
            "address",
            "phone",
            "whatsapp",
            "accent",
            "listed",
            "payment_instructions",
            "features",
            "instagram",
            "facebook",
            "tiktok",
            "website",
            "maps_url",
            "house_rules",
            "settings",
            "category",
            "payment_methods",
        ]

    payment_methods = serializers.JSONField(
        required=False,
        help_text=(
            'Yape, Plin, transfer and cash (D132): {"yape": {"phone", "holder"}, "plin": {...}, '
            '"transfer": {"bank", "account", "cci", "holder"}, "cash": true}. A method without its data is dropped.'
        ),
    )

    def validate_payment_methods(self, value):
        try:
            return clean_payment_methods(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.message_dict if hasattr(error, "error_dict") else error.messages)

    category = serializers.ChoiceField(
        choices=CATEGORIES,
        required=False,
        error_messages={"invalid_choice": "Elige una categoría de la lista."},
        help_text="What customers look for it as (D129).",
    )

    features = serializers.ListField(
        child=serializers.ChoiceField(choices=FEATURES, error_messages={"invalid_choice": "Esa característica no existe."}),
        required=False,
        max_length=len(FEATURES),
        help_text="What the place has, from a fixed list of keys.",
    )

    def validate_phone(self, value):
        return _optional_phone(value)

    def validate_whatsapp(self, value):
        return _optional_phone(value)

    def validate_features(self, value):
        # Keep the order the owner picked, drop repeats.
        return list(dict.fromkeys(value))

    def validate_instagram(self, value):
        return _clean_link(clean_instagram, value)

    def validate_facebook(self, value):
        return _clean_link(clean_facebook, value)

    def validate_tiktok(self, value):
        return _clean_link(clean_tiktok, value)

    def validate_website(self, value):
        return _clean_link(clean_website, value)

    def validate_maps_url(self, value):
        return _clean_link(clean_maps_url, value)

    def validate_house_rules(self, value):
        # One rule per line: tidy the lines and drop the empty ones.
        lines = [" ".join(line.split()) for line in value.splitlines()]
        rules = [line for line in lines if line]
        if len(rules) > 8:
            raise serializers.ValidationError("Escribe hasta 8 reglas, una por línea.")
        return "\n".join(rules)

    def validate_settings(self, value):
        try:
            validate_settings(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)
        return value

    def update(self, business, validated):
        if "settings" in validated:
            validated["settings"] = {**business.settings, **validated["settings"]}
        return super().update(business, validated)


class PanelCustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "email", "is_blocked"]


class BookingEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = BookingEvent
        fields = ["from_status", "to_status", "actor", "moved_from", "created_at"]


class TrustSerializer(serializers.Serializer):
    level = serializers.ChoiceField(choices=[trust.VERIFIED, trust.KNOWN, trust.NEW, trust.FLAGGED])
    completed = serializers.IntegerField(help_text="Bookings of this customer that were attended here.")
    no_shows = serializers.IntegerField(help_text="Bookings of this customer they did not show up for here.")


class PanelBookingSerializer(serializers.ModelSerializer):
    resource = ResourceRefSerializer()
    service = ServiceRefSerializer()
    customer = PanelCustomerSerializer()
    price = serializers.DecimalField(
        source="price_snapshot", max_digits=8, decimal_places=2, allow_null=True
    )
    duration_minutes = serializers.IntegerField(source="duration_snapshot")
    balance = serializers.SerializerMethodField(help_text="What is still owed; null when there is no price.")
    series = serializers.UUIDField(
        source="series_id", allow_null=True, read_only=True, help_text="The weekly deal it is part of (D141)."
    )
    paid_by_month = serializers.SerializerMethodField(
        help_text="Part of a weekly deal that is paid by the month, so it has no price of its own."
    )
    customer_trust = serializers.SerializerMethodField(
        help_text="How far the business can trust who booked: verified, known, new or flagged, with their history here."
    )

    class Meta:
        model = Booking
        fields = [
            "id",
            "code",
            "status",
            "payment_status",
            "amount_paid",
            "payment_method",
            "balance",
            "arrived_at",
            "customer_confirmed_at",
            "internal_note",
            "customer_note",
            "starts_at",
            "ends_at",
            "expires_at",
            "source",
            "resource",
            "service",
            "customer",
            "customer_trust",
            "price",
            "duration_minutes",
            "series",
            "paid_by_month",
            "created_at",
        ]

    def get_paid_by_month(self, booking) -> bool:
        return booking.series is not None and booking.series.billing == "month"

    @extend_schema_field(TrustSerializer())
    def get_customer_trust(self, booking):
        return trust_of(booking)

    @extend_schema_field(serializers.DecimalField(max_digits=8, decimal_places=2, allow_null=True))
    def get_balance(self, booking):
        balance = balance_of(booking)
        # A string with two decimals, like the other amounts of the API.
        return None if balance is None else f"{balance:.2f}"


def trust_of(booking):
    """The trust signal of a booking: from the counts the list already asked for, or asked for here."""
    completed = getattr(booking, "customer_completed", None)
    no_shows = getattr(booking, "customer_no_shows", None)
    if completed is None or no_shows is None:
        completed, no_shows = trust.history(booking.customer)
    return {
        "level": trust.level_of_booking(
            verified=booking.verified, blocked=booking.customer.is_blocked, no_shows=no_shows, completed=completed
        ),
        "completed": completed,
        "no_shows": no_shows,
    }


def balance_of(booking):
    """What the customer still owes, or None when the booking has no price. Never negative."""
    if booking.price_snapshot is None:
        return None
    return max(booking.price_snapshot - booking.amount_paid, Decimal("0.00"))


class BookingRecordSerializer(serializers.Serializer):
    """What the owner may write down about a booking. Everything is optional; only what comes is changed."""

    payment_status = serializers.ChoiceField(choices=PaymentStatus.choices, required=False)
    amount_paid = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=0, required=False)
    payment_method = serializers.ChoiceField(choices=PaymentMethod.choices, required=False, allow_blank=True)
    internal_note = serializers.CharField(max_length=500, required=False, allow_blank=True)
    arrived = serializers.BooleanField(required=False)

    def validate(self, attrs):
        booking = self.context["booking"]
        status = attrs.get("payment_status", booking.payment_status)
        if "payment_status" not in attrs and "amount_paid" not in attrs:
            return attrs

        amount = attrs.get("amount_paid", booking.amount_paid)
        price = booking.price_snapshot
        if status == PaymentStatus.UNPAID:
            attrs["amount_paid"] = Decimal("0.00")
            attrs["payment_method"] = ""
        elif status == PaymentStatus.PAID:
            # Paid in full is the price, unless the owner says another amount (a discount).
            if "amount_paid" not in attrs:
                attrs["amount_paid"] = price if price is not None else amount
            if attrs["amount_paid"] <= 0:
                raise serializers.ValidationError({"amount_paid": "Indica cuánto pagó."})
        else:
            if amount <= 0:
                raise serializers.ValidationError({"amount_paid": "Indica cuánto adelantó."})
            if price is not None and amount >= price:
                raise serializers.ValidationError(
                    {"amount_paid": "Si pagó todo, márcala como pagada."}
                )
        return attrs


class PanelBookingDetailSerializer(PanelBookingSerializer):
    events = BookingEventSerializer(many=True)

    class Meta(PanelBookingSerializer.Meta):
        fields = PanelBookingSerializer.Meta.fields + ["events"]


class PanelBookingCreateSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField(
        required=False,
        help_text="By time only: any end after the start (RN-111). Without it, the shortest booking.",
    )
    customer = CustomerInputSerializer()


class MoveBookingSerializer(serializers.Serializer):
    """The new time of a booking (D144)."""

    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField(required=False, help_text="Without it, it lasts the same.")
    service = serializers.IntegerField(required=False, help_text="Another service of the business, maybe in another space.")
    keep_price = serializers.BooleanField(
        required=False, default=False, help_text="Do not work out the price again for the new time or service."
    )


class PanelBookingCreatedSerializer(PanelBookingDetailSerializer):
    manage_token = serializers.CharField(
        read_only=True,
        help_text="Link token the customer can use to view or cancel; shown only once.",
    )

    class Meta(PanelBookingDetailSerializer.Meta):
        fields = PanelBookingDetailSerializer.Meta.fields + ["manage_token"]


class CustomerListSerializer(serializers.ModelSerializer):
    bookings_count = serializers.IntegerField(read_only=True)
    last_booking_at = serializers.DateTimeField(read_only=True, allow_null=True)

    class Meta:
        model = Customer
        fields = [
            "id",
            "name",
            "phone",
            "email",
            "is_blocked",
            "created_at",
            "bookings_count",
            "last_booking_at",
        ]


class CustomerBookingSerializer(serializers.ModelSerializer):
    resource = ResourceRefSerializer()
    service = ServiceRefSerializer()

    class Meta:
        model = Booking
        fields = ["id", "status", "starts_at", "ends_at", "resource", "service"]


class CustomerDetailSerializer(CustomerListSerializer):
    bookings = serializers.SerializerMethodField()

    class Meta(CustomerListSerializer.Meta):
        fields = CustomerListSerializer.Meta.fields + ["bookings"]

    @extend_schema_field(CustomerBookingSerializer(many=True))
    def get_bookings(self, customer):
        history = customer.bookings.select_related("resource", "service").order_by("-starts_at")
        return CustomerBookingSerializer(history, many=True).data


class CustomerUpdateSerializer(serializers.ModelSerializer):
    """The phone identifies the customer and cannot be changed."""

    class Meta:
        model = Customer
        fields = ["name", "email", "is_blocked"]


class ResourceSerializer(serializers.ModelSerializer):
    has_hours = serializers.SerializerMethodField(
        help_text="Whether it has a weekly schedule. Without one nothing can be booked in it."
    )

    class Meta:
        model = Resource
        fields = ["id", "name", "is_active", "position", "has_hours"]

    def get_has_hours(self, resource) -> bool:
        # The list annotates it; a single resource (just created or edited) asks.
        annotated = getattr(resource, "has_hours", None)
        return annotated if annotated is not None else resource.availability_rules.exists()

    def validate_name(self, value):
        business = self.context["request"].business
        taken = Resource.objects.filter(business=business, name=value)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        if taken.exists():
            raise serializers.ValidationError("Ya tienes un espacio con ese nombre.")
        return value


MAX_INCLUDES = 8
MAX_INCLUDE_LENGTH = 80
MAX_RATES = 20
DEFAULT_LONGEST_RENTAL = 180


def _minutes_of_day(moment, *, is_end=False):
    minutes = moment.hour * 60 + moment.minute
    return 24 * 60 if is_end and minutes == 0 else minutes


class RentalRateSerializer(serializers.ModelSerializer):
    weekdays = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        min_length=1,
        max_length=7,
        help_text="0 = Monday ... 6 = Sunday",
    )
    price_per_hour = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=0)

    class Meta:
        model = RentalRate
        fields = ["weekdays", "starts_at", "ends_at", "price_per_hour"]
        extra_kwargs = {"ends_at": {"help_text": "00:00 means until midnight."}}

    def validate(self, attrs):
        attrs["weekdays"] = sorted(set(attrs["weekdays"]))
        start = _minutes_of_day(attrs["starts_at"])
        end = _minutes_of_day(attrs["ends_at"], is_end=True)
        if end <= start:
            raise serializers.ValidationError(
                "La franja debe terminar después de empezar. Si pasa la medianoche, crea dos: hasta las 00:00 y desde las 00:00."
            )
        return attrs


class ServiceSerializer(serializers.ModelSerializer):
    resource = ResourceRefSerializer(read_only=True)
    resource_id = serializers.IntegerField(
        write_only=True, required=False, help_text="Required when creating; cannot be changed."
    )
    duration_minutes = serializers.IntegerField(
        min_value=5,
        max_value=1440,
        required=False,
        help_text="Defaults to the duration the business type suggests.",
    )
    also_in = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False,
        max_length=50,
        help_text="Only when creating: other resources of the business that get the same service, each its own (D143).",
    )
    reference_price = serializers.DecimalField(
        max_digits=8,
        decimal_places=2,
        min_value=0,
        required=False,
        allow_null=True,
        help_text="Fixed: the price. By time: the price per hour outside any rate.",
    )
    kind = serializers.ChoiceField(
        choices=Service.Kind.choices,
        required=False,
        help_text=(
            "fixed: by appointment (the default). rental: by time (D135). The form suggests rental "
            "for the rubros canchas and salas (RN-105)."
        ),
    )
    max_duration_minutes = serializers.IntegerField(
        min_value=30,
        max_value=1440,
        required=False,
        allow_null=True,
        help_text="By time only: the longest booking. Defaults to 3 hours.",
    )
    block_minutes = serializers.ChoiceField(
        choices=[30, 60], required=False, help_text="By time only: the block a booking grows by."
    )
    rates = RentalRateSerializer(
        many=True,
        required=False,
        help_text="By time only: prices per hour by day and time (RN-107). Sending it replaces them all.",
    )
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = [
            "id",
            "resource",
            "resource_id",
            "also_in",
            "name",
            "kind",
            "duration_minutes",
            "max_duration_minutes",
            "block_minutes",
            "reference_price",
            "rates",
            "settings",
            "is_active",
            "description",
            "includes",
            "image_url",
        ]
        extra_kwargs = {
            "description": {"help_text": "A few words the customer reads before choosing it (D128)."},
            "includes": {"help_text": f"What it includes, one item per line, up to {MAX_INCLUDES}."},
        }

    def get_image_url(self, service) -> str | None:
        return public_url(service.image)

    def validate_description(self, value):
        return " ".join(value.split())

    def validate_includes(self, value):
        # One item per line: tidy the lines and drop the empty ones.
        items = [" ".join(line.split()) for line in value.splitlines()]
        items = [item for item in items if item]
        if len(items) > MAX_INCLUDES:
            raise serializers.ValidationError(f"Escribe hasta {MAX_INCLUDES} cosas, una por línea.")
        if any(len(item) > MAX_INCLUDE_LENGTH for item in items):
            raise serializers.ValidationError(f"Cada línea puede tener hasta {MAX_INCLUDE_LENGTH} letras.")
        return "\n".join(items)

    def validate_settings(self, value):
        try:
            validate_settings(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)
        return value

    def validate(self, attrs):
        business = self.context["request"].business
        resource_id = attrs.pop("resource_id", None)

        if self.instance is None:
            if resource_id is None:
                raise serializers.ValidationError({"resource_id": "Elige en qué espacio se atiende."})
            # A resource of another business is reported like a missing one.
            resource = Resource.objects.filter(business=business, pk=resource_id).first()
            if resource is None:
                raise serializers.ValidationError({"resource_id": "No existe ese espacio."})
            attrs["resource"] = resource
            others_ids = set(attrs.get("also_in", [])) - {resource.pk}
            others = list(Resource.objects.filter(business=business, pk__in=others_ids))
            if len(others) != len(others_ids):
                raise serializers.ValidationError({"also_in": "Alguno de esos espacios no existe."})
            attrs["also_in"] = others
            attrs.setdefault(
                "duration_minutes", preset_for(business.business_type).service_duration_minutes
            )
        elif resource_id is not None and resource_id != self.instance.resource_id:
            raise serializers.ValidationError(
                {"resource_id": "Un servicio no se puede mover a otro espacio."}
            )
        if self.instance is not None:
            attrs.pop("also_in", None)
        self._validate_rental(attrs)
        return attrs

    def _validate_rental(self, attrs):
        def current(name, default=None):
            if name in attrs:
                return attrs[name]
            return getattr(self.instance, name, default)

        kind = current("kind", Service.Kind.FIXED)
        rates = attrs.get("rates")
        if kind != Service.Kind.RENTAL:
            if rates:
                raise serializers.ValidationError(
                    {"rates": "Las tarifas por franja son solo para los servicios por tiempo."}
                )
            return

        block = int(current("block_minutes", 30) or 30)
        attrs["block_minutes"] = block
        shortest = current("duration_minutes")
        longest = current("max_duration_minutes")
        if longest is None:
            longest = max(shortest, DEFAULT_LONGEST_RENTAL)
            attrs["max_duration_minutes"] = longest
        errors = {}
        if shortest % block:
            errors["duration_minutes"] = f"La duración mínima debe ser de bloques enteros de {block} minutos."
        if longest % block:
            errors["max_duration_minutes"] = f"La duración máxima debe ser de bloques enteros de {block} minutos."
        elif longest < shortest:
            errors["max_duration_minutes"] = "La duración máxima no puede ser menor que la mínima."
        if rates is not None:
            message = self._rates_error(rates)
            if message:
                errors["rates"] = message
        if errors:
            raise serializers.ValidationError(errors)

    def _rates_error(self, rates):
        if len(rates) > MAX_RATES:
            return f"Puedes tener hasta {MAX_RATES} franjas."
        taken = {}
        for rate in rates:
            start = _minutes_of_day(rate["starts_at"])
            end = _minutes_of_day(rate["ends_at"], is_end=True)
            for weekday in rate["weekdays"]:
                for other_start, other_end in taken.get(weekday, []):
                    if start < other_end and end > other_start:
                        return f"Dos franjas se pisan el {WEEKDAY_NAMES[weekday]}. Cada hora puede tener un solo precio."
                taken.setdefault(weekday, []).append((start, end))
        return None

    def create(self, validated_data):
        rates = validated_data.pop("rates", None)
        others = validated_data.pop("also_in", [])
        with transaction.atomic():
            service = super().create(validated_data)
            self._replace_rates(service, rates)
            for resource in others:
                copy = Service.objects.create(**{**validated_data, "resource": resource})
                self._replace_rates(copy, rates)
        return service

    def update(self, instance, validated_data):
        rates = validated_data.pop("rates", None)
        service = super().update(instance, validated_data)
        if service.kind != Service.Kind.RENTAL:
            # Back to a fixed service: its rates no longer mean anything.
            service.rates.all().delete()
        else:
            self._replace_rates(service, rates)
        return service

    def _replace_rates(self, service, rates):
        if rates is None:
            return
        service.rates.all().delete()
        RentalRate.objects.bulk_create(RentalRate(service=service, **rate) for rate in rates)


WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MAX_SCHEDULE_RULES = 50


class ScheduleRuleSerializer(serializers.ModelSerializer):
    weekday = serializers.IntegerField(min_value=0, max_value=6, help_text="0 = Monday ... 6 = Sunday")

    class Meta:
        model = AvailabilityRule
        fields = ["weekday", "start_time", "end_time"]

    def validate(self, attrs):
        start, end = attrs["start_time"], attrs["end_time"]
        # An end of 00:00 means midnight; 00:00-00:00 is open all day.
        if end != time.min and end <= start:
            raise serializers.ValidationError(
                {"end_time": "Debe ser posterior a la hora de inicio (00:00 significa medianoche)."}
            )
        return attrs


class ScheduleSerializer(serializers.Serializer):
    rules = ScheduleRuleSerializer(many=True, max_length=MAX_SCHEDULE_RULES)
    also_to = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        write_only=True,
        max_length=50,
        help_text="Other resources of the business that get the same hours, replacing theirs (D135).",
    )

    def validate_rules(self, rules):
        by_day = {}
        for rule in rules:
            end = rule["end_time"] if rule["end_time"] != time.min else time.max
            by_day.setdefault(rule["weekday"], []).append((rule["start_time"], end))

        for weekday, windows in by_day.items():
            windows.sort()
            for (_, earlier_end), (later_start, _) in zip(windows, windows[1:]):
                if later_start < earlier_end:
                    raise serializers.ValidationError(
                        f"Los horarios del {WEEKDAY_NAMES[weekday]} se solapan."
                    )
        return rules


class BlockSerializer(serializers.ModelSerializer):
    resource = ResourceRefSerializer(allow_null=True, read_only=True)

    class Meta:
        model = Block
        fields = ["id", "resource", "starts_at", "ends_at", "reason"]


class ConflictingBookingSerializer(serializers.ModelSerializer):
    resource = ResourceRefSerializer()
    customer_name = serializers.CharField(source="customer.name")

    class Meta:
        model = Booking
        fields = ["id", "status", "starts_at", "ends_at", "resource", "customer_name"]


class BlockCreatedSerializer(BlockSerializer):
    conflicting_bookings = ConflictingBookingSerializer(many=True, read_only=True)

    class Meta(BlockSerializer.Meta):
        fields = BlockSerializer.Meta.fields + ["conflicting_bookings"]


class BlockCreateSerializer(serializers.Serializer):
    resource = serializers.IntegerField(
        required=False,
        allow_null=True,
        default=None,
        help_text="Resource id, or empty to close the whole business.",
    )
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    reason = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["ends_at"] <= attrs["starts_at"]:
            raise serializers.ValidationError({"ends_at": "Must be after starts_at."})
        return attrs


class BookingFilterSerializer(serializers.Serializer):
    status = serializers.CharField(
        required=False, help_text="One or more statuses, comma separated."
    )
    resource = serializers.IntegerField(required=False)
    date_from = serializers.DateField(required=False, help_text="Local date, inclusive.")
    date_to = serializers.DateField(required=False, help_text="Local date, inclusive.")
    q = serializers.CharField(required=False, help_text="Customer name or phone, or the booking code.")
    balance = serializers.BooleanField(
        required=False, help_text="Only bookings that still stand or were attended and are not fully paid."
    )
    ordering = serializers.ChoiceField(
        choices=["starts_at", "-starts_at"], required=False, default="starts_at"
    )

    def validate_status(self, value):
        statuses = [item.strip() for item in value.split(",") if item.strip()]
        invalid = [item for item in statuses if item not in BookingStatus.values]
        if invalid:
            raise serializers.ValidationError(f"Unknown status: {', '.join(invalid)}")
        return statuses

    def validate(self, attrs):
        start, end = attrs.get("date_from"), attrs.get("date_to")
        if start and end and end < start:
            raise serializers.ValidationError("date_to must not be before date_from.")
        return attrs


class OpenNowSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(
        choices=["auto", "open", "closed"],
        help_text='"auto" follows the weekly hours; "open" or "closed" holds until the end of today (D127).',
    )


class PanelReviewSerializer(serializers.ModelSerializer):
    """A review of the business, with the booking it is about, and whether the team or the owner hid it."""

    booking = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "author_name", "created_at", "reply", "replied_at", "hidden", "hidden_by_business", "booking"]

    @extend_schema_field(
        inline_serializer(
            "PanelReviewBooking",
            {"id": serializers.IntegerField(), "code": serializers.CharField(), "service": serializers.CharField(), "starts_at": serializers.DateTimeField()},
        )
    )
    def get_booking(self, review):
        booking = review.booking
        return {"id": booking.id, "code": booking.code, "service": booking.service.name, "starts_at": booking.starts_at}


class ReviewVisibilitySerializer(serializers.Serializer):
    hidden = serializers.BooleanField(help_text="True keeps it off the business's page and out of its average (D149).")


class ReviewReplySerializer(serializers.Serializer):
    reply = serializers.CharField(
        max_length=500, allow_blank=True, help_text="The public answer of the business. Empty removes it."
    )

    def validate_reply(self, value):
        return "\n".join(" ".join(line.split()) for line in value.splitlines()).strip()
