"""Regular customers in the panel (D141)."""

from drf_spectacular.utils import OpenApiResponse, extend_schema
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.api.errors import error_response
from apps.api.public.serializers import CustomerInputSerializer, ErrorSerializer, ResourceRefSerializer, ServiceRefSerializer
from apps.bookings import series as deals
from apps.bookings.models import Booking, BookingSeries, PaymentMethod, SeriesPayment
from apps.bookings.services import BookingError
from apps.catalog.models import Service

from .serializers import PanelBookingSerializer, PanelCustomerSerializer
from .views import PanelAPIView, bookings_of


class SeriesPlanSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    weekdays = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6), min_length=1, max_length=7, help_text="0 = Monday ... 6 = Sunday"
    )
    start_time = serializers.TimeField()
    end_time = serializers.TimeField(help_text="At or before start_time means the next day.")
    starts_on = serializers.DateField()
    ends_on = serializers.DateField()

    def validate(self, attrs):
        if attrs["start_time"] == attrs["end_time"]:
            raise serializers.ValidationError({"end_time": "Debe terminar después de empezar."})
        return attrs


class SeriesCreateSerializer(SeriesPlanSerializer):
    customer = CustomerInputSerializer()
    billing = serializers.ChoiceField(choices=BookingSeries.Billing.choices, default=BookingSeries.Billing.EACH)
    price = serializers.DecimalField(
        max_digits=8,
        decimal_places=2,
        min_value=0,
        required=False,
        allow_null=True,
        default=None,
        help_text="What was agreed: for each date (without it, the usual price) or for each month (required).",
    )
    skip = serializers.ListField(
        child=serializers.DateField(), required=False, default=list, max_length=deals.MAX_DATES,
        help_text="Dates to leave out. Every taken date must be here, so nobody is surprised.",
    )  # fmt: skip

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if attrs["billing"] == BookingSeries.Billing.MONTH and attrs["price"] is None:
            raise serializers.ValidationError({"price": "Escribe cuánto paga al mes."})
        return attrs


class SeriesExtendSerializer(serializers.Serializer):
    ends_on = serializers.DateField()
    skip = serializers.ListField(child=serializers.DateField(), required=False, default=list, max_length=deals.MAX_DATES)


class SeriesCancelSerializer(serializers.Serializer):
    from_date = serializers.DateField(help_text="Dates from this one on are cancelled.")


class SeriesCancelledSerializer(serializers.Serializer):
    cancelled = serializers.IntegerField()


class SeriesUpdateSerializer(serializers.Serializer):
    renewal_off = serializers.BooleanField(help_text="Stop asking whether to renew.")


class SeriesPaymentSerializer(serializers.Serializer):
    month = serializers.DateField(help_text="Any day of the month that is paid.")
    amount = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=0, help_text="0 removes what was written down, unless settled.")
    method = serializers.ChoiceField(choices=PaymentMethod.choices, required=False, allow_blank=True, default="")
    settled = serializers.BooleanField(required=False, default=False, help_text="Nothing else is owed for the month.")


class SeriesDateSerializer(serializers.Serializer):
    date = serializers.DateField(source="day")
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    state = serializers.ChoiceField(choices=["free", "taken", "blocked"])
    price = serializers.DecimalField(max_digits=8, decimal_places=2, allow_null=True)


class SeriesMonthSerializer(serializers.Serializer):
    month = serializers.DateField()
    dates = serializers.IntegerField()
    amount_paid = serializers.DecimalField(max_digits=8, decimal_places=2)
    method = serializers.CharField()
    settled = serializers.BooleanField()
    balance = serializers.DecimalField(max_digits=8, decimal_places=2)


class SeriesSerializer(serializers.ModelSerializer):
    """A deal and where it stands. The view puts `state` on each one."""

    customer = PanelCustomerSerializer()
    service = ServiceRefSerializer()
    resource = ResourceRefSerializer(source="service.resource")
    remaining = serializers.IntegerField(source="state.remaining", help_text="Dates still to come.")
    next_at = serializers.DateTimeField(source="state.next_at", allow_null=True)
    owed = serializers.DecimalField(
        source="state.owed", max_digits=8, decimal_places=2, help_text="Dates gone, or months begun, not fully paid."
    )
    ending_soon = serializers.BooleanField(source="state.ending_soon")

    class Meta:
        model = BookingSeries
        fields = [
            "id",
            "customer",
            "service",
            "resource",
            "weekdays",
            "start_time",
            "end_time",
            "starts_on",
            "ends_on",
            "billing",
            "price",
            "remaining",
            "next_at",
            "owed",
            "ending_soon",
        ]


class SeriesDetailSerializer(SeriesSerializer):
    months = SeriesMonthSerializer(source="state.months", many=True, help_text="Only when it is paid by the month.")
    bookings = serializers.SerializerMethodField()

    class Meta(SeriesSerializer.Meta):
        fields = SeriesSerializer.Meta.fields + ["months", "bookings"]

    @extend_schema(responses=PanelBookingSerializer(many=True))
    def get_bookings(self, series) -> list[dict]:
        dates = bookings_of(series.business).filter(series=series).order_by("starts_at")
        return PanelBookingSerializer(dates, many=True).data


def series_of(business):
    return (
        BookingSeries.objects.filter(business=business)
        .select_related("business", "customer", "service__resource")
        .prefetch_related(Prefetch("bookings", queryset=Booking.objects.order_by("starts_at")), "payments")
    )


class SeriesView(PanelAPIView):
    def series_or_404(self, pk):
        return get_object_or_404(series_of(self.request.business), pk=pk)

    def detail(self, pk, http_status=status.HTTP_200_OK):
        series = self.series_or_404(pk)
        series.state = deals.summary(series)
        return Response(SeriesDetailSerializer(series).data, status=http_status)

    def service(self, pk):
        return get_object_or_404(
            Service.objects.select_related("business", "resource").prefetch_related("rates"),
            pk=pk,
            business=self.request.business,
            is_active=True,
        )


class SeriesPlanView(SeriesView):
    @extend_schema(
        summary="See the dates of a weekly deal before saving it",
        request=SeriesPlanSerializer,
        responses={200: SeriesDateSerializer(many=True), 400: ErrorSerializer},
    )
    def post(self, request):
        body = SeriesPlanSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        try:
            dates = deals.plan(self.service(data.pop("service")), **data)
        except BookingError as error:
            return error_response(error)
        return Response(SeriesDateSerializer(dates, many=True).data)


class SeriesListView(SeriesView):
    @extend_schema(
        summary="Regular customers",
        description="The weekly deals, those with dates to come first; the ones that ended, after.",
        responses=SeriesSerializer(many=True),
    )
    def get(self, request):
        found = list(series_of(request.business).order_by("-created_at")[:200])
        for series in found:
            series.state = deals.summary(series)
        found.sort(key=lambda s: (s.state.next_at is None, s.state.next_at.timestamp() if s.state.next_at else 0))
        return Response(SeriesSerializer(found, many=True).data)

    @extend_schema(
        summary="Write down a weekly deal",
        description="Books every free date, confirmed. A taken date that is not in `skip` stops it all with a 409.",
        request=SeriesCreateSerializer,
        responses={201: SeriesDetailSerializer, 400: ErrorSerializer, 409: ErrorSerializer},
    )
    def post(self, request):
        body = SeriesCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        try:
            series = deals.create(self.service(data.pop("service")), **data)
        except BookingError as error:
            return error_response(error)
        return self.detail(series.pk, status.HTTP_201_CREATED)


class SeriesDetailView(SeriesView):
    @extend_schema(summary="A weekly deal with its dates", responses=SeriesDetailSerializer)
    def get(self, request, pk):
        return self.detail(pk)

    @extend_schema(
        summary="Stop or resume asking to renew", request=SeriesUpdateSerializer, responses=SeriesDetailSerializer
    )
    def patch(self, request, pk):
        series = self.series_or_404(pk)
        body = SeriesUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        series.renewal_off = body.validated_data["renewal_off"]
        series.save(update_fields=["renewal_off"])
        return self.detail(pk)


class SeriesExtendView(SeriesView):
    @extend_schema(
        summary="Renew a weekly deal",
        request=SeriesExtendSerializer,
        responses={200: SeriesDetailSerializer, 400: ErrorSerializer, 409: ErrorSerializer},
    )
    def post(self, request, pk):
        series = self.series_or_404(pk)
        body = SeriesExtendSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            deals.extend(series, **body.validated_data)
        except BookingError as error:
            return error_response(error)
        return self.detail(pk)


class SeriesCancelView(SeriesView):
    @extend_schema(
        summary="End a weekly deal from a date on", request=SeriesCancelSerializer, responses=SeriesCancelledSerializer
    )
    def post(self, request, pk):
        series = self.series_or_404(pk)
        body = SeriesCancelSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response({"cancelled": deals.cancel_from(series, body.validated_data["from_date"])})


class SeriesPaymentView(SeriesView):
    @extend_schema(
        summary="Write down what was paid for a month",
        description="Replaces what was written for that month; 0 removes it. Only for deals paid by the month.",
        request=SeriesPaymentSerializer,
        responses={200: SeriesDetailSerializer, 400: OpenApiResponse(description="Not paid by the month.")},
    )
    def put(self, request, pk):
        series = self.series_or_404(pk)
        if series.billing != BookingSeries.Billing.MONTH:
            raise serializers.ValidationError({"month": "Este cliente paga por fecha. Anota el pago en cada reserva."})
        body = SeriesPaymentSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        month = data["month"].replace(day=1)
        if data["amount"] == 0 and not data["settled"]:
            SeriesPayment.objects.filter(series=series, month=month).delete()
        else:
            SeriesPayment.objects.update_or_create(
                series=series,
                month=month,
                defaults={"amount": data["amount"], "method": data["method"], "settled": data["settled"]},
            )
        return self.detail(pk)
