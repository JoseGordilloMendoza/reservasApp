import logging
import re
from datetime import datetime, time, timedelta
from datetime import timezone as dt_timezone
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Count, Exists, Max, OuterRef, Q, RestrictedError, Subquery
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.api.errors import error_response
from apps.api.push import PushEndpointSerializer, PushSentSerializer, PushSubscriptionSerializer
from apps.availability.models import AvailabilityRule, Block
from apps.reviews.models import Review
from apps.bookings import services
from apps.bookings import codes
from apps.bookings.models import ACTIVE_STATUSES, Booking, BookingStatus, PaymentStatus
from apps.catalog.models import Resource, Service
from apps.customers.models import Customer
from apps.images import storage as image_storage
from apps.images.processing import CONTENT_TYPE, InvalidImage, process_image
from apps.notifications import subscriptions
from apps.notifications.push import send_push

from . import serializers as s
from .permissions import HasBusiness


logger = logging.getLogger("images")


class PanelAPIView(APIView):
    """Base for the business panel: signed in, and acting on one of the user's businesses."""

    permission_classes = [HasBusiness]


class BusinessView(PanelAPIView):
    @extend_schema(
        summary="The business you are managing",
        description="Its details and the effective value of every setting.",
        responses=s.PanelBusinessSerializer,
    )
    def get(self, request):
        return self.respond(request)

    @extend_schema(
        summary="Edit the business page and options",
        description=(
            "Name, description, address, phone, WhatsApp and settings. Settings are merged: "
            "send only the ones to change. The link, type and timezone cannot be changed."
        ),
        request=s.BusinessUpdateSerializer,
        responses={200: s.PanelBusinessSerializer, 400: OpenApiResponse(description="Invalid data.")},
    )
    def patch(self, request):
        update = s.BusinessUpdateSerializer(request.business, data=request.data, partial=True)
        update.is_valid(raise_exception=True)
        update.save()
        return self.respond(request)

    @staticmethod
    def respond(request):
        serializer = s.PanelBusinessSerializer(
            request.business, context={"membership": request.membership}
        )
        return Response(serializer.data)


class BusinessOpenNowView(PanelAPIView):
    @extend_schema(
        summary="Say by hand whether the business is open",
        description=(
            "Only changes what the public page says (\"Abierto ahora\" or \"Cerrado\"), not which hours can be "
            "booked. \"open\" or \"closed\" holds until the end of today in the business's calendar; then, or with "
            "\"auto\", the weekly hours decide again."
        ),
        request=s.OpenNowSerializer,
        responses={200: s.PanelBusinessSerializer, 400: OpenApiResponse(description="Unknown mode.")},
    )
    def put(self, request):
        data = s.OpenNowSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        business = request.business
        mode = data.validated_data["mode"]
        business.open_override = "" if mode == "auto" else mode
        business.open_override_on = None if mode == "auto" else business.local_today()
        business.save(update_fields=["open_override", "open_override_on"])
        return BusinessView.respond(request)


class BusinessImageView(PanelAPIView):
    """Upload, replace or remove one picture of the business page (D119). Subclasses say which."""

    kind = None  # "logo" or "cover"
    parser_classes = [MultiPartParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "panel_images"

    @extend_schema(
        summary="Upload or replace the picture",
        description=(
            "Send it as multipart with the field `file`. JPG, PNG or WebP up to 8 MB; it is reduced and "
            "saved as WebP, and what the camera wrote into it is dropped. The previous one is removed."
        ),
        request={"multipart/form-data": {"type": "object", "properties": {"file": {"type": "string", "format": "binary"}}, "required": ["file"]}},
        responses={
            200: s.PanelBusinessSerializer,
            400: OpenApiResponse(response=s.ErrorSerializer, description="Not a usable picture."),
            503: OpenApiResponse(response=s.ErrorSerializer, description="Pictures cannot be kept right now."),
        },
    )
    def put(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response({"code": "invalid_image", "detail": "Elige una imagen."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            data = process_image(upload.read(), self.kind)
        except InvalidImage as error:
            return Response({"code": "invalid_image", "detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)

        business = request.business
        key = image_storage.new_key(business.pk, self.kind)
        try:
            image_storage.get_storage().put(key, data, CONTENT_TYPE)
        except Exception:
            # Not configured, or R2 did not answer: either way nothing changed.
            logger.exception("could not keep a %s", self.kind)
            return Response(
                {"code": "images_unavailable", "detail": "No pudimos guardar la imagen ahora. Intenta de nuevo en un rato."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        previous = getattr(business, self.kind)
        setattr(business, self.kind, key)
        business.save(update_fields=[self.kind])
        image_storage.delete_quietly(previous)
        return BusinessView.respond(request)

    @extend_schema(
        summary="Remove the picture",
        description="The page goes back to showing none. Removing one that is not there changes nothing.",
        responses={200: s.PanelBusinessSerializer},
    )
    def delete(self, request):
        business = request.business
        previous = getattr(business, self.kind)
        if previous:
            setattr(business, self.kind, "")
            business.save(update_fields=[self.kind])
            image_storage.delete_quietly(previous)
        return BusinessView.respond(request)


class BusinessLogoView(BusinessImageView):
    kind = "logo"


class BusinessCoverView(BusinessImageView):
    kind = "cover"


def bookings_of(business):
    """The bookings of a business, with how many times each customer was attended or missed there."""
    history = Booking.objects.filter(customer=OuterRef("customer_id"))

    def counted(status_value):
        return Coalesce(
            Subquery(
                history.filter(status=status_value).order_by().values("customer").annotate(total=Count("id")).values("total")
            ),
            0,
        )

    return (
        Booking.objects.filter(business=business)
        .select_related("resource", "service", "customer", "series")
        .annotate(customer_completed=counted(BookingStatus.COMPLETED), customer_no_shows=counted(BookingStatus.NO_SHOW))
    )


class BookingPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200


def local_day_start(day, business):
    return datetime.combine(day, time.min, tzinfo=ZoneInfo(business.timezone)).astimezone(
        dt_timezone.utc
    )


class BookingListView(generics.ListAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.PanelBookingSerializer

    @extend_schema(
        summary="List bookings",
        description="Filter by status, resource, local dates or customer name and phone.",
        parameters=[s.BookingFilterSerializer],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        summary="Create a booking taken by phone or WhatsApp",
        description=(
            "Confirmed straight away. May fall outside opening hours and notice limits, but "
            "cannot overlap another booking or a block. Returns the customer's link token once."
        ),
        request=s.PanelBookingCreateSerializer,
        responses={
            201: s.PanelBookingCreatedSerializer,
            400: OpenApiResponse(description="Invalid data or a slot entirely in the past."),
            404: OpenApiResponse(description="No such active service in this business."),
            409: s.ErrorSerializer,
        },
    )
    def post(self, request):
        body = s.PanelBookingCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data

        service = get_object_or_404(
            Service, pk=data["service"], business=request.business, is_active=True
        )
        try:
            booking, token = services.create_booking_by_business(
                business=request.business,
                service=service,
                starts_at=data["starts_at"],
                ends_at=data.get("ends_at"),
                customer_name=data["customer"]["name"],
                customer_phone=data["customer"]["phone"],
                customer_email=data["customer"]["email"],
            )
        except services.BookingError as error:
            return error_response(error)

        booking = get_object_or_404(bookings_of(request.business), pk=booking.pk)
        booking.manage_token = token
        return Response(s.PanelBookingCreatedSerializer(booking).data, status=201)

    def get_queryset(self):
        business = self.request.business
        # Show an overdue pending booking as expired rather than as still pending.
        services.expire_stale_bookings(business=business)

        filters = s.BookingFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        params = filters.validated_data

        bookings = bookings_of(business)
        if "status" in params:
            bookings = bookings.filter(status__in=params["status"])
        if "resource" in params:
            bookings = bookings.filter(resource_id=params["resource"])
        if "date_from" in params:
            bookings = bookings.filter(starts_at__gte=local_day_start(params["date_from"], business))
        if "date_to" in params:
            after = params["date_to"] + timedelta(days=1)
            bookings = bookings.filter(starts_at__lt=local_day_start(after, business))
        if params.get("q"):
            bookings = bookings.filter(self._search(params["q"]))
        if params.get("balance"):
            bookings = bookings.filter(
                status__in=[BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.COMPLETED]
            ).exclude(payment_status=PaymentStatus.PAID)
            # Of a weekly deal, only the dates already gone; paid by the month, none: that is kept in the deal.
            bookings = bookings.filter(
                Q(series__isnull=True) | Q(series__billing="each", starts_at__lte=timezone.now())
            )
        return bookings.order_by(params["ordering"], "id")

    @staticmethod
    def _search(text):
        match = Q(customer__name__icontains=text)
        if codes.looks_like_code(text):
            match |= Q(code=codes.compact(text))
            # A code with letters has digits too, which must not be taken for part of a phone number.
            # One made only of digits could be either, so it is looked up as both.
            if re.search(r"[A-Za-z]", text):
                return match
        digits = re.sub(r"\D", "", text)
        if digits:
            match |= Q(customer__phone__contains=digits)
        return match


class BookingDetailView(PanelAPIView):
    @extend_schema(summary="A booking with its history", responses=s.PanelBookingDetailSerializer)
    def get(self, request, pk):
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        services.refresh_if_stale(booking)
        return Response(s.PanelBookingDetailSerializer(booking).data)

    @extend_schema(
        summary="Write down payment, arrival or a note",
        description=(
            "Records what happened between the business and its customer: nothing is charged here. "
            "Only what is sent changes. Marking arrival needs a booking that still stands or was attended."
        ),
        request=s.BookingRecordSerializer,
        responses={200: s.PanelBookingDetailSerializer, 409: s.ErrorSerializer},
    )
    def patch(self, request, pk):
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        record = s.BookingRecordSerializer(data=request.data, context={"booking": booking})
        record.is_valid(raise_exception=True)
        try:
            services.update_record(booking, **record.validated_data)
        except services.BookingError as error:
            return error_response(error)
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        return Response(s.PanelBookingDetailSerializer(booking).data)


def customers_of(business):
    return Customer.objects.filter(business=business).annotate(
        bookings_count=Count("bookings"), last_booking_at=Max("bookings__starts_at")
    )


class CustomerListView(generics.ListAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.CustomerListSerializer

    @extend_schema(
        summary="List customers",
        parameters=[
            OpenApiParameter("q", str, description="Name or phone."),
            OpenApiParameter("blocked", bool, description="Only blocked (true) or only allowed (false)."),
        ],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        customers = customers_of(self.request.business)

        text = self.request.query_params.get("q", "").strip()
        if text:
            match = Q(name__icontains=text)
            digits = re.sub(r"\D", "", text)
            if digits:
                match |= Q(phone__contains=digits)
            customers = customers.filter(match)

        blocked = self.request.query_params.get("blocked")
        if blocked in ("true", "1"):
            customers = customers.filter(is_blocked=True)
        elif blocked in ("false", "0"):
            customers = customers.filter(is_blocked=False)
        return customers.order_by("name", "id")


class CustomerDetailView(PanelAPIView):
    def customer(self, request, pk):
        return get_object_or_404(customers_of(request.business), pk=pk)

    @staticmethod
    def respond(customer):
        return Response(s.CustomerDetailSerializer(customer).data)

    @extend_schema(summary="A customer and their bookings", responses=s.CustomerDetailSerializer)
    def get(self, request, pk):
        return self.respond(self.customer(request, pk))

    @extend_schema(
        summary="Update or block a customer",
        description="Name, email and is_blocked. A blocked customer cannot book online.",
        request=s.CustomerUpdateSerializer,
        responses=s.CustomerDetailSerializer,
    )
    def patch(self, request, pk):
        customer = self.customer(request, pk)
        update = s.CustomerUpdateSerializer(customer, data=request.data, partial=True)
        update.is_valid(raise_exception=True)
        update.save()
        return self.respond(self.customer(request, pk))


HAS_BOOKINGS = {
    "code": "has_bookings",
    "detail": "Tiene reservas, así que no se puede borrar. Desactívalo para que no reciba nuevas.",
}


class ResourceListCreateView(generics.ListCreateAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.ResourceSerializer

    def get_queryset(self):
        return (
            Resource.objects.filter(business=self.request.business)
            .annotate(has_hours=Exists(AvailabilityRule.objects.filter(resource=OuterRef("pk"))))
            .order_by("position", "id")
        )

    def perform_create(self, serializer):
        business = self.request.business
        last = Resource.objects.filter(business=business).aggregate(last=Max("position"))["last"]
        serializer.save(
            business=business,
            position=serializer.validated_data.get("position", (last or 0) + 1),
        )

    @extend_schema(summary="List the resources (courts, professionals)")
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        summary="Create a resource",
        description="Something customers book. Add its services and weekly schedule next.",
    )
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)


class ResourceDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [HasBusiness]
    serializer_class = s.ResourceSerializer

    def get_queryset(self):
        return Resource.objects.filter(business=self.request.business)

    @extend_schema(
        summary="Delete a resource",
        description="Only when it has no bookings; otherwise deactivate it with PATCH is_active=false.",
        responses={204: None, 409: s.ErrorSerializer},
    )
    def delete(self, request, *args, **kwargs):
        try:
            return super().delete(request, *args, **kwargs)
        except RestrictedError:
            return Response(HAS_BOOKINGS, status=status.HTTP_409_CONFLICT)


class ResourceScheduleView(PanelAPIView):
    def resource(self, request, pk):
        return get_object_or_404(Resource, pk=pk, business=request.business)

    @staticmethod
    def respond(resource):
        rules = AvailabilityRule.objects.filter(resource=resource).order_by("weekday", "start_time")
        return Response({"rules": s.ScheduleRuleSerializer(rules, many=True).data})

    @extend_schema(
        summary="Weekly opening hours of a resource",
        description="Local time of the business. An empty list means the resource is closed.",
        responses=s.ScheduleSerializer,
    )
    def get(self, request, pk):
        return self.respond(self.resource(request, pk))

    @extend_schema(
        summary="Replace the weekly opening hours",
        description=(
            "Send the complete schedule; it replaces the current one. Several windows per day are "
            "allowed but must not overlap. An end of 00:00 means midnight, and 00:00-00:00 means "
            "open all day. Hours past midnight go in a second window on the next weekday. "
            "Existing bookings are not affected."
        ),
        request=s.ScheduleSerializer,
        responses={200: s.ScheduleSerializer, 400: OpenApiResponse(description="Invalid schedule.")},
    )
    def put(self, request, pk):
        resource = self.resource(request, pk)
        schedule = s.ScheduleSerializer(data=request.data)
        schedule.is_valid(raise_exception=True)

        # Copying the hours to other resources: all of them must be of this business.
        others_ids = set(schedule.validated_data.get("also_to", [])) - {resource.pk}
        others = list(Resource.objects.filter(business=request.business, pk__in=others_ids))
        if len(others) != len(others_ids):
            raise serializers.ValidationError({"also_to": "Alguno de esos espacios no existe."})

        with transaction.atomic():
            for target in [resource, *others]:
                AvailabilityRule.objects.filter(resource=target).delete()
                AvailabilityRule.objects.bulk_create(
                    AvailabilityRule(business=request.business, resource=target, **rule)
                    for rule in schedule.validated_data["rules"]
                )
        return self.respond(resource)


class ServiceListCreateView(generics.ListCreateAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.ServiceSerializer

    def get_queryset(self):
        services_ = Service.objects.filter(business=self.request.business).select_related("resource").prefetch_related("rates")
        resource = self.request.query_params.get("resource")
        if resource and resource.isdigit():
            services_ = services_.filter(resource_id=int(resource))
        return services_.order_by("resource__position", "resource_id", "id")

    def perform_create(self, serializer):
        serializer.save(business=self.request.business)

    @extend_schema(
        summary="List the services",
        parameters=[OpenApiParameter("resource", int, description="Only this resource's services.")],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        summary="Create a service",
        description=(
            "What a customer books on a resource, with its duration and reference price. "
            "The duration defaults to what the business type suggests. `settings` may override "
            "the business options for this service only."
        ),
    )
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)


class ServiceDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [HasBusiness]
    serializer_class = s.ServiceSerializer

    def get_queryset(self):
        return Service.objects.filter(business=self.request.business).select_related("resource").prefetch_related("rates")

    @extend_schema(
        summary="Delete a service",
        description="Only when it has no bookings; otherwise deactivate it with PATCH is_active=false.",
        responses={204: None, 409: s.ErrorSerializer},
    )
    def delete(self, request, *args, **kwargs):
        image = self.get_object().image
        try:
            response = super().delete(request, *args, **kwargs)
        except RestrictedError:
            return Response(HAS_BOOKINGS, status=status.HTTP_409_CONFLICT)
        image_storage.delete_quietly(image)
        return response


class ServiceImageView(PanelAPIView):
    """Upload, replace or remove a service's thumbnail image (D119)."""

    parser_classes = [MultiPartParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "panel_images"

    def _service(self, request, pk):
        return get_object_or_404(
            Service.objects.select_related("resource").prefetch_related("rates"),
            pk=pk,
            business=request.business,
        )

    @extend_schema(
        summary="Upload or replace the service image",
        request={"multipart/form-data": {"type": "object", "properties": {"file": {"type": "string", "format": "binary"}}, "required": ["file"]}},
        responses={200: s.ServiceSerializer, 400: s.ErrorSerializer, 503: s.ErrorSerializer},
    )
    def put(self, request, pk):
        service = self._service(request, pk)
        upload = request.FILES.get("file")
        if upload is None:
            return Response({"code": "invalid_image", "detail": "Elige una imagen."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            data = process_image(upload.read(), "service")
        except InvalidImage as error:
            return Response({"code": "invalid_image", "detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)

        key = image_storage.new_key(request.business.pk, "service")
        try:
            image_storage.get_storage().put(key, data, CONTENT_TYPE)
        except Exception:
            logger.exception("could not keep a service image")
            return Response(
                {"code": "images_unavailable", "detail": "No pudimos guardar la imagen ahora. Intenta de nuevo en un rato."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        previous = service.image
        service.image = key
        service.save(update_fields=["image"])
        image_storage.delete_quietly(previous)
        return Response(s.ServiceSerializer(service).data)

    @extend_schema(summary="Remove the service image", responses={200: s.ServiceSerializer})
    def delete(self, request, pk):
        service = self._service(request, pk)
        previous = service.image
        if previous:
            service.image = ""
            service.save(update_fields=["image"])
            image_storage.delete_quietly(previous)
        return Response(s.ServiceSerializer(service).data)


class PushView(PanelAPIView):
    """The notices on this phone for whoever is signed in (D139), about every business they work in."""

    @extend_schema(
        summary="Be told on this device about new bookings",
        description="Send the subscription as the browser gives it. Sending it again is fine.",
        request=PushSubscriptionSerializer,
        responses={204: None, 400: OpenApiResponse(description="Not a known push service, or invalid keys.")},
    )
    def put(self, request):
        data = PushSubscriptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        subscriptions.subscribe_user(request.user, **data.fields_of())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        summary="Stop being told on this device", request=PushEndpointSerializer, responses={204: None}
    )
    def delete(self, request):
        data = PushEndpointSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        request.user.push_subscriptions.filter(endpoint=data.validated_data["endpoint"]).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PushTestView(PanelAPIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "panel_push_test"

    @extend_schema(
        summary="Send yourself a test notice", request=None, responses={200: PushSentSerializer}
    )
    def post(self, request):
        sent = send_push(
            list(request.user.push_subscriptions.all()),
            title="Así te avisaremos",
            body=f"Cuando alguien reserve en {request.business.name}, te llegará un aviso como este.",
            url="/panel",
            tag="prueba",
            event="push_test",
        )
        return Response({"sent": sent})


class BlockListCreateView(generics.ListAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.BlockSerializer

    @extend_schema(
        summary="List blocks",
        description="Upcoming ones by default. Filtering by resource also includes business-wide blocks.",
        parameters=[
            OpenApiParameter("resource", int),
            OpenApiParameter("include_past", bool, description="Also blocks that already ended."),
        ],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        blocks = Block.objects.filter(business=self.request.business).select_related("resource")

        resource = self.request.query_params.get("resource")
        if resource and resource.isdigit():
            blocks = blocks.filter(Q(resource_id=int(resource)) | Q(resource__isnull=True))
        if self.request.query_params.get("include_past") not in ("true", "1"):
            blocks = blocks.filter(ends_at__gte=timezone.now())
        return blocks.order_by("starts_at", "id")

    @extend_schema(
        summary="Block a period",
        description=(
            "Closes one resource, or the whole business when no resource is given. Existing "
            "bookings are not cancelled; the ones in conflict are listed so the owner can decide."
        ),
        request=s.BlockCreateSerializer,
        responses={201: s.BlockCreatedSerializer, 400: OpenApiResponse(description="Invalid data.")},
    )
    def post(self, request):
        body = s.BlockCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data

        resource = None
        if data["resource"] is not None:
            # A resource of another business is reported like a missing one.
            resource = Resource.objects.filter(business=request.business, pk=data["resource"]).first()
            if resource is None:
                raise serializers.ValidationError({"resource": "No existe ese espacio."})

        block = Block.objects.create(
            business=request.business,
            resource=resource,
            starts_at=data["starts_at"],
            ends_at=data["ends_at"],
            reason=data["reason"],
        )
        block.conflicting_bookings = self._conflicts(block)
        return Response(s.BlockCreatedSerializer(block).data, status=201)

    @staticmethod
    def _conflicts(block):
        overlapping = Booking.objects.filter(
            business=block.business,
            status__in=ACTIVE_STATUSES,
            starts_at__lt=block.ends_at,
            ends_at__gt=block.starts_at,
        ).select_related("resource", "customer")
        if block.resource_id:
            overlapping = overlapping.filter(resource_id=block.resource_id)
        return list(overlapping.order_by("starts_at"))


class BlockDetailView(PanelAPIView):

    @extend_schema(
        summary="Remove a block",
        responses={204: None, 404: OpenApiResponse(description="No such block in this business.")},
    )
    def delete(self, request, pk):
        block = get_object_or_404(Block, pk=pk, business=request.business)
        block.delete()
        return Response(status=204)


class MoveBookingView(PanelAPIView):
    @extend_schema(
        summary="Move a booking to another time, length or space",
        description=(
            "Pending or confirmed bookings. May fall outside opening hours, but never over another booking or a "
            "block. The customer is told. The price is worked out again when it is rented by the hour or the "
            "service changes, unless `keep_price`."
        ),
        request=s.MoveBookingSerializer,
        responses={
            200: s.PanelBookingDetailSerializer,
            400: s.ErrorSerializer,
            404: OpenApiResponse(description="No such booking or service in this business."),
            409: s.ErrorSerializer,
        },
    )
    def post(self, request, pk):
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        body = s.MoveBookingSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        if "service" in data:
            data["service"] = get_object_or_404(
                Service.objects.prefetch_related("rates"), pk=data["service"], business=request.business
            )
        try:
            services.move_booking(booking, **data)
        except services.BookingError as error:
            return error_response(error)
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        return Response(s.PanelBookingDetailSerializer(booking).data)


class BookingActionView(PanelAPIView):
    """Applies one status change to a booking of the acting business."""

    perform = None  # set by each subclass to a function from apps.bookings.services

    def post(self, request, pk):
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        try:
            type(self).perform(booking)
        except services.BookingError as error:
            return error_response(error)
        booking = get_object_or_404(bookings_of(request.business), pk=pk)
        return Response(s.PanelBookingDetailSerializer(booking).data)


def action_docs(summary, description):
    return extend_schema(
        summary=summary,
        description=description,
        request=None,
        responses={
            200: s.PanelBookingDetailSerializer,
            404: OpenApiResponse(description="No such booking in this business."),
            409: s.ErrorSerializer,
        },
    )


@action_docs("Confirm a booking", "Only pending bookings; an overdue one answers booking_expired.")
class ConfirmBookingView(BookingActionView):
    perform = staticmethod(services.confirm_booking)


@action_docs("Reject a booking", "Only pending bookings. The slot becomes free.")
class RejectBookingView(BookingActionView):
    perform = staticmethod(services.reject_booking)


@action_docs(
    "Cancel a booking",
    "Pending or confirmed bookings, at any time (the customer's notice period does not apply).",
)
class CancelBookingView(BookingActionView):
    perform = staticmethod(services.cancel_booking_by_business)


@action_docs("Mark a booking as attended", "Only confirmed bookings that have already started.")
class CompleteBookingView(BookingActionView):
    perform = staticmethod(services.complete_booking)


@action_docs(
    "Turn down a booking as a joke",
    "Only pending bookings. The slot is freed, the customer is blocked in this business and is not written to. "
    "The block can be lifted from the customer's page.",
)
class DismissBookingView(BookingActionView):
    perform = staticmethod(services.dismiss_as_prank)


@action_docs("Mark a no-show", "Only confirmed bookings that have already started. Repeated no-shows block the customer.")
class NoShowBookingView(BookingActionView):
    perform = staticmethod(services.mark_no_show)


# --- reviews (D123) -------------------------------------------------------------


class ReviewListView(generics.ListAPIView):
    permission_classes = [HasBusiness]
    pagination_class = BookingPagination
    serializer_class = s.PanelReviewSerializer

    def get_queryset(self):
        return Review.objects.filter(business=self.request.business).select_related("booking__service")

    @extend_schema(summary="The reviews of the business", description="Newest first, the hidden ones too, marked.")
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class ReviewVisibilityView(PanelAPIView):
    @extend_schema(
        summary="Hide a review from the page, or show it again",
        description=(
            "The owner's choice (D149): a hidden review is not on the business's page and does not count for its "
            "average. One the platform team hid stays hidden whatever the owner sends."
        ),
        request=s.ReviewVisibilitySerializer,
        responses={200: s.PanelReviewSerializer, 404: OpenApiResponse(description="Not a review of this business.")},
    )
    def put(self, request, pk):
        review = get_object_or_404(Review.objects.select_related("booking__service"), pk=pk, business=request.business)
        body = s.ReviewVisibilitySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        review.hidden_by_business = body.validated_data["hidden"]
        review.save(update_fields=["hidden_by_business", "updated_at"])
        return Response(s.PanelReviewSerializer(review).data)


class ReviewReplyView(PanelAPIView):
    @extend_schema(
        summary="Answer a review",
        description="One public answer per review (RN-102). It can be changed, or removed by sending it empty.",
        request=s.ReviewReplySerializer,
        responses={200: s.PanelReviewSerializer, 404: OpenApiResponse(description="Not a review of this business.")},
    )
    def put(self, request, pk):
        review = get_object_or_404(Review.objects.select_related("booking__service"), pk=pk, business=request.business)
        body = s.ReviewReplySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        review.reply = body.validated_data["reply"]
        review.replied_at = timezone.now() if review.reply else None
        review.save(update_fields=["reply", "replied_at", "updated_at"])
        return Response(s.PanelReviewSerializer(review).data)
