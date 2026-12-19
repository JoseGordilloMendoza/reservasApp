from django.db.models import Prefetch
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.api.errors import error_response
from apps.api.push import PushEndpointSerializer, PushKeySerializer, PushSubscriptionSerializer
from apps.accounts.google import GoogleSignInError, GoogleEmailNotVerified, verify_google_credential
from apps.availability.hours import opening_hours
from apps.availability.rental import rental_day
from apps.availability.slots import get_available_slots
from apps.billing.services import is_operational
from apps.businesses.search import normalize_for_search
from apps.reviews import services as reviews
from apps.customers import session as customer_session
from apps.customers.models import CustomerAccount
from apps.bookings.models import ACTIVE_STATUSES, Booking
from apps.bookings import services
from apps.businesses.models import Business
from apps.catalog.models import Resource, Service
from apps.notifications import push, subscriptions

from . import serializers as s

def business_or_404(slug):
    return get_object_or_404(Business, slug=slug)


def operational_business_or_404(slug):
    """For what only makes sense while the business takes bookings: asking for slots or booking.

    A suspended business, or one past its subscription's grace days, is reported as not found.
    Its public page is the exception (see BusinessProfileView): that one explains itself.
    """
    business = business_or_404(slug)
    if not is_operational(business):
        raise Http404
    return business


class PublicAPIView(APIView):
    """No login required; throttled per client address to limit abuse."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public_read"


class BusinessProfileView(PublicAPIView):
    @extend_schema(
        summary="Business public page",
        description="Resources and services a customer can book.",
        responses={200: s.BusinessPublicSerializer, 404: OpenApiResponse(description="Unknown business.")},
    )
    def get(self, request, slug):
        business = business_or_404(slug)
        # Not taking bookings (suspended or past due): the page still answers, so customers see
        # an explanation instead of an error, but offers nothing to book (D78).
        business.accepting_bookings = is_operational(business)
        business.active_resources = (
            list(
                Resource.objects.filter(business=business, is_active=True).prefetch_related(
                    Prefetch(
                        "services",
                        queryset=Service.objects.filter(is_active=True).prefetch_related("rates"),
                        to_attr="active_services",
                    )
                )
            )
            if business.accepting_bookings
            else []
        )
        business.opening_hours = opening_hours(business.active_resources)
        business.reviews_summary = reviews.summary(business)
        return Response(s.BusinessPublicSerializer(business).data)


class AvailabilityView(PublicAPIView):
    @extend_schema(
        summary="Free slots",
        description="Free start times for a service between two local dates (at most 62 days).",
        parameters=[s.AvailabilityQuerySerializer],
        responses={200: s.AvailabilityResponseSerializer, 400: s.ErrorSerializer},
    )
    def get(self, request, slug):
        business = operational_business_or_404(slug)
        query = s.AvailabilityQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = query.validated_data

        resource = get_object_or_404(
            Resource, pk=data["resource"], business=business, is_active=True
        )
        service = get_object_or_404(
            Service, pk=data["service"], resource=resource, business=business, is_active=True
        )
        try:
            slots = get_available_slots(resource, service, data["date"], data.get("to_date"))
        except ValueError as error:
            raise serializers.ValidationError({"detail": str(error)})

        return Response(
            {"timezone": business.timezone, "slots": s.SlotSerializer(slots, many=True).data}
        )


class RentalDayView(PublicAPIView):
    @extend_schema(
        summary="One day of a rental",
        description=(
            "For a service booked by time (D135): the day's blocks, free or taken (never by whom), and "
            "every start that can be booked with its possible ends and prices (RN-109)."
        ),
        parameters=[s.RentalDayQuerySerializer],
        responses={200: s.RentalDayResponseSerializer, 400: s.ErrorSerializer},
    )
    def get(self, request, slug):
        business = operational_business_or_404(slug)
        query = s.RentalDayQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = query.validated_data

        resource = get_object_or_404(Resource, pk=data["resource"], business=business, is_active=True)
        service = get_object_or_404(
            Service.objects.prefetch_related("rates"),
            pk=data["service"],
            resource=resource,
            business=business,
            is_active=True,
        )
        if not service.is_rental:
            raise serializers.ValidationError({"service": "This service is not booked by time."})

        blocks, starts = rental_day(resource, service, data["date"])
        return Response(
            {
                "timezone": business.timezone,
                "block_minutes": service.block_minutes,
                "blocks": s.RentalBlockSerializer(blocks, many=True).data,
                "starts": s.RentalStartSerializer(starts, many=True).data,
            }
        )


class CreateBookingView(PublicAPIView):
    throttle_scope = "public_booking"

    @extend_schema(
        summary="Create a booking",
        description=(
            "Books a slot returned by the availability endpoint. No account needed. "
            "The response includes `manage_token` once; keep it to view or cancel the booking."
        ),
        request=s.CreateBookingSerializer,
        responses={
            201: s.BookingCreatedSerializer,
            400: OpenApiResponse(description="Invalid data."),
            403: s.ErrorSerializer,
            409: s.ErrorSerializer,
            429: OpenApiResponse(description="Too many requests."),
        },
    )
    def post(self, request, slug):
        business = operational_business_or_404(slug)
        body = s.CreateBookingSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data

        service = get_object_or_404(
            Service, pk=data["service"], business=business, is_active=True
        )

        identity = None
        if data.get("google_credential"):
            try:
                identity = verify_google_credential(data["google_credential"])
                if identity.get("email_verified") is not True:
                    raise GoogleEmailNotVerified()
            except GoogleSignInError as error:
                return Response({"code": error.code, "detail": error.message}, status=status.HTTP_400_BAD_REQUEST)
        else:
            # Signed in on the site (D130): the account already proved its Google identity.
            identity = account_identity(customer_session.account_of(request))

        try:
            booking, token = services.create_booking(
                business=business,
                service=service,
                starts_at=data["starts_at"],
                ends_at=data.get("ends_at"),
                customer_note=data["note"],
                customer_name=data["customer"]["name"],
                customer_phone=data["customer"]["phone"],
                customer_email=data["customer"]["email"],
                google_identity=identity,
            )
        except services.BookingError as error:
            return error_response(error)

        # Reload with related objects for the serializer; the token exists only here.
        booking = services.find_booking_by_token(token)
        booking.manage_token = token
        return Response(s.BookingCreatedSerializer(booking).data, status=status.HTTP_201_CREATED)


def account_identity(account):
    """The Google identity an account proved when it signed in, as booking and reviews expect it."""
    if account is None:
        return None
    return {"sub": account.google_sub, "email": account.email, "email_verified": True}


class ManagedBookingView(PublicAPIView):
    """A booking reached through the secret link of its ticket. AccountBookingMixin reaches it by the session."""

    throttle_scope = "public_manage"

    def booking_or_404(self, token):
        booking = services.find_booking_by_token(token)
        if booking is None:
            return None
        return services.refresh_if_stale(booking)

    def reload(self, token):
        return services.find_booking_by_token(token)

    def identity(self, request, credential):
        """Who is asking, for what needs the Google account of the booking: checked with Google now."""
        if not credential:
            raise GoogleSignInError("Entra con Google para continuar.")
        identity = verify_google_credential(credential)
        if identity.get("email_verified") is not True:
            raise GoogleEmailNotVerified()
        return identity


class BookingDetailView(ManagedBookingView):
    @extend_schema(
        summary="View a booking",
        description="Looks up a booking by the token returned when it was created.",
        responses={200: s.BookingPublicSerializer, 404: OpenApiResponse(description="Unknown token.")},
    )
    def get(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        return Response(s.BookingPublicSerializer(booking).data)


class PushKeyView(PublicAPIView):
    @extend_schema(summary="Key to subscribe to notices on the phone", responses={200: PushKeySerializer})
    def get(self, request):
        return Response({"public_key": push.public_key()})


class BookingPushView(ManagedBookingView):
    """Tell this phone what happens to this booking (D139)."""

    @extend_schema(
        summary="Be told on this device about a booking",
        description="Send the subscription as the browser gives it. Only while the booking still stands.",
        request=PushSubscriptionSerializer,
        responses={204: None, 404: OpenApiResponse(description="Unknown token."), 409: s.ErrorSerializer},
    )
    def put(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        if booking.status not in ACTIVE_STATUSES:
            return Response({"code": "booking_over", "detail": "Esta reserva ya no tiene avisos pendientes."}, status=409)
        data = PushSubscriptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        subscriptions.subscribe_booking(booking, **data.fields_of())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        summary="Stop being told on this device", request=PushEndpointSerializer, responses={204: None}
    )
    def delete(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        data = PushEndpointSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        subscriptions.of_booking(booking).filter(endpoint=data.validated_data["endpoint"]).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class CancelBookingView(ManagedBookingView):
    @extend_schema(
        summary="Cancel a booking",
        description="Allowed until the business's cancellation deadline; after that the customer must contact the business.",
        request=None,
        responses={
            200: s.BookingPublicSerializer,
            403: s.ErrorSerializer,
            404: OpenApiResponse(description="Unknown token."),
            409: s.ErrorSerializer,
        },
    )
    def post(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        try:
            booking = services.cancel_booking_by_customer(booking, now=timezone.now())
        except services.BookingError as error:
            return error_response(error)
        booking = self.reload(token)
        return Response(s.BookingPublicSerializer(booking).data)


class ConfirmAttendanceView(ManagedBookingView):
    @extend_schema(
        summary="Say you are coming",
        description=(
            "Only for a confirmed booking, from a day before it starts. It tells the business; nothing else "
            "changes. Saying it again is fine."
        ),
        request=None,
        responses={
            200: s.BookingPublicSerializer,
            404: OpenApiResponse(description="Unknown token."),
            409: s.ErrorSerializer,
        },
    )
    def post(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        try:
            services.confirm_attendance(booking, now=timezone.now())
        except services.BookingError as error:
            return error_response(error)
        booking = self.reload(token)
        return Response(s.BookingPublicSerializer(booking).data)


SEARCH_MIN_LETTERS = 2
SEARCH_RESULTS = 8
# More than will be shown, so that removing the ones that are not taking bookings still leaves enough.
SEARCH_CANDIDATES = 40
DIRECTORY_SIZE = 12
DIRECTORY_CANDIDATES = 40


class BusinessSearchView(PublicAPIView):
    throttle_scope = "public_search"

    @extend_schema(
        summary="Find a business by its name or a service it offers",
        description=(
            "For the home page. A business matches by its name or by an active service it offers (D131), "
            "which then comes as `matched_service`. Only businesses that chose to appear (`listed`) and are taking "
            "bookings show up, and only when at least two letters are typed: there is no way to "
            "list them all. Case and accents do not matter. Names that start with what was typed "
            "come first. At most eight results."
        ),
        parameters=[OpenApiParameter("q", str, description="Part of the name; at least two letters.")],
        responses={200: s.BusinessSearchResultSerializer(many=True)},
    )
    def get(self, request):
        typed = normalize_for_search(request.query_params.get("q", ""))
        if len(typed) < SEARCH_MIN_LETTERS:
            return Response({"results": []})

        by_name = list(
            Business.objects.filter(listed=True, status=Business.Status.ACTIVE, search_name__contains=typed)
            .select_related("subscription")
            .order_by("search_name")[:SEARCH_CANDIDATES]
        )
        for business in by_name:
            business.matched_service = None

        # Also the businesses that offer what was typed (D131): "hydrafacial" finds the spa that offers it.
        offering = (
            Service.objects.filter(
                is_active=True,
                resource__is_active=True,
                search_name__contains=typed,
                business__listed=True,
                business__status=Business.Status.ACTIVE,
            )
            .exclude(business__in=by_name)
            .select_related("business__subscription")
            .order_by("business__search_name", "search_name")[: SEARCH_CANDIDATES * 3]
        )
        by_service = {}
        for service in offering:
            current = by_service.get(service.business_id)
            # The service whose name starts with what was typed says it best.
            if current is None or (service.search_name.startswith(typed) and not current.matched_service_key.startswith(typed)):
                business = service.business
                business.matched_service = service.name
                business.matched_service_key = service.search_name
                by_service[service.business_id] = business

        def rank(item):
            if item.matched_service is None:
                return (0 if item.search_name.startswith(typed) else 1, item.search_name)
            return (2, item.search_name)

        ordered = sorted([*by_name, *by_service.values()], key=rank)
        return Response({"results": s.BusinessSearchResultSerializer(taking_bookings(ordered, SEARCH_RESULTS), many=True).data})


class BusinessDirectoryView(PublicAPIView):
    throttle_scope = "public_search"

    @extend_schema(
        summary="Businesses shown on the home page",
        description=(
            "The newest businesses that chose to appear (`listed`) and are taking bookings, "
            f"at most {DIRECTORY_SIZE}. It is a showcase, not a full list."
        ),
        responses={200: s.BusinessCardSerializer(many=True)},
    )
    def get(self, request):
        candidates = (
            Business.objects.filter(listed=True, status=Business.Status.ACTIVE)
            .select_related("subscription")
            .order_by("-created_at")[:DIRECTORY_CANDIDATES]
        )

        return Response({"results": s.BusinessCardSerializer(taking_bookings(candidates, DIRECTORY_SIZE), many=True).data})


def taking_bookings(businesses, limit):
    """The first `limit` of them whose subscription lets them take bookings."""
    found = []
    for business in businesses:
        try:
            subscription = business.subscription
        except Business.subscription.RelatedObjectDoesNotExist:
            subscription = None
        if is_operational(business, subscription=subscription):
            found.append(business)
        if len(found) == limit:
            break
    return found


# --- reviews (D123) -------------------------------------------------------------

LATEST_REVIEWS = 30


class BusinessReviewsView(PublicAPIView):
    @extend_schema(
        summary="Reviews of a business",
        description=(
            "The latest visible reviews, newest first, with how many there are. The average is null "
            "until there are three (RN-104)."
        ),
        responses={200: s.BusinessReviewsSerializer, 404: OpenApiResponse(description="Unknown business.")},
    )
    def get(self, request, slug):
        business = business_or_404(slug)
        data = {**reviews.summary(business), "results": reviews.visible(business)[:LATEST_REVIEWS]}
        return Response(s.BusinessReviewsSerializer(data).data)


class BookingReviewView(ManagedBookingView):
    """The review of one booking, written from its ticket by the Google account that made it (RN-99)."""

    @extend_schema(
        summary="Write or change the review of a booking",
        description=(
            "Only for a completed booking made with Google, within 30 days, and with a token of that same "
            "Google account."
        ),
        request=s.WriteReviewSerializer,
        responses={200: s.BookingPublicSerializer, 400: s.ErrorSerializer, 403: s.ErrorSerializer, 404: OpenApiResponse(description="Unknown token.")},
    )
    def put(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        body = s.WriteReviewSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            identity = self.identity(request, body.validated_data.get("google_credential"))
            reviews.save_review(
                booking,
                identity,
                rating=body.validated_data["rating"],
                comment=body.validated_data["comment"],
                now=timezone.now(),
            )
        except GoogleSignInError as error:
            return Response({"code": error.code, "detail": error.message}, status=status.HTTP_400_BAD_REQUEST)
        except reviews.ReviewError as error:
            return Response({"code": error.code, "detail": error.message}, status=error.status)
        return Response(s.BookingPublicSerializer(self.reload(token)).data)

    @extend_schema(
        summary="Remove the review of a booking",
        description="Its author can remove it at any time, with a token of the same Google account.",
        request=s.DeleteReviewSerializer,
        responses={200: s.BookingPublicSerializer, 400: s.ErrorSerializer, 403: s.ErrorSerializer, 404: OpenApiResponse(description="Unknown token.")},
    )
    def delete(self, request, token):
        booking = self.booking_or_404(token)
        if booking is None:
            return Response({"code": "not_found", "detail": "Reserva no encontrada."}, status=404)
        body = s.DeleteReviewSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            reviews.delete_review(booking, self.identity(request, body.validated_data.get("google_credential")))
        except GoogleSignInError as error:
            return Response({"code": error.code, "detail": error.message}, status=status.HTTP_400_BAD_REQUEST)
        except reviews.ReviewError as error:
            return Response({"code": error.code, "detail": error.message}, status=error.status)
        return Response(s.BookingPublicSerializer(self.reload(token)).data)


# --- the customer's account (D130) ---------------------------------------------------

NOT_SIGNED_IN = {"code": "not_signed_in", "detail": "Entra con Google para ver tu cuenta."}


class SignInView(PublicAPIView):
    throttle_scope = "public_manage"

    @extend_schema(
        summary="Sign in as a customer",
        description=(
            "Checks the Google token and returns a session of the public site, apart from the panel's, with the "
            "account. The account is created the first time."
        ),
        request=s.SignInSerializer,
        responses={200: s.CustomerSessionSerializer, 400: s.ErrorSerializer},
    )
    def post(self, request):
        body = s.SignInSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            identity = verify_google_credential(body.validated_data["google_credential"])
            if identity.get("email_verified") is not True:
                raise GoogleEmailNotVerified()
        except GoogleSignInError as error:
            return Response({"code": error.code, "detail": error.message}, status=status.HTTP_400_BAD_REQUEST)

        account, _ = CustomerAccount.objects.get_or_create(google_sub=identity["sub"])
        account.email = identity.get("email", "")
        # The name Google gives is a start; once the person changes it, theirs stays.
        if not account.name:
            account.name = (identity.get("name") or "").strip()[:120]
        account.last_seen_at = timezone.now()
        account.save()
        return Response(s.CustomerSessionSerializer({"token": customer_session.issue(account), "account": account}).data)


class AccountView(PublicAPIView):
    throttle_scope = "public_manage"

    @extend_schema(summary="Your account", responses={200: s.AccountSerializer, 401: s.ErrorSerializer})
    def get(self, request):
        account = customer_session.account_of(request)
        if account is None:
            return Response(NOT_SIGNED_IN, status=status.HTTP_401_UNAUTHORIZED)
        return Response(s.AccountSerializer(account).data)

    @extend_schema(
        summary="Change the data remembered for your bookings",
        request=s.AccountUpdateSerializer,
        responses={200: s.AccountSerializer, 400: OpenApiResponse(description="Invalid data."), 401: s.ErrorSerializer},
    )
    def patch(self, request):
        account = customer_session.account_of(request)
        if account is None:
            return Response(NOT_SIGNED_IN, status=status.HTTP_401_UNAUTHORIZED)
        body = s.AccountUpdateSerializer(data=request.data, partial=True)
        body.is_valid(raise_exception=True)
        for field, value in body.validated_data.items():
            setattr(account, field, value)
        account.save()
        return Response(s.AccountSerializer(account).data)


class AccountFavoritesView(PublicAPIView):
    throttle_scope = "public_manage"

    @extend_schema(
        summary="Replace your saved businesses",
        description="All of them, newest first, at most 30. Unknown links are dropped.",
        request=s.FavoritesUpdateSerializer,
        responses={200: s.AccountSerializer, 401: s.ErrorSerializer},
    )
    def put(self, request):
        account = customer_session.account_of(request)
        if account is None:
            return Response(NOT_SIGNED_IN, status=status.HTTP_401_UNAUTHORIZED)
        body = s.FavoritesUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        account.favorites = body.validated_data["slugs"]
        account.save(update_fields=["favorites"])
        return Response(s.AccountSerializer(account).data)


def account_bookings(account):
    """The bookings made with this account's Google identity, at any business (D130)."""
    return Booking.objects.filter(customer__google_sub=account.google_sub, verified=True).select_related(
        "business", "resource", "service", "customer"
    )


class AccountBookingsView(PublicAPIView):
    throttle_scope = "public_manage"

    @extend_schema(
        summary="Your bookings",
        description="The bookings you made signed in with Google, at any business, the latest first (up to 100).",
        responses={200: s.AccountBookingSerializer(many=True), 401: s.ErrorSerializer},
    )
    def get(self, request):
        account = customer_session.account_of(request)
        if account is None:
            return Response(NOT_SIGNED_IN, status=status.HTTP_401_UNAUTHORIZED)
        bookings = account_bookings(account).order_by("-starts_at")[:100]
        return Response(s.AccountBookingSerializer(bookings, many=True).data)


class AccountBookingMixin:
    """Reaches a booking by its id with the session, instead of the ticket's secret link.

    The `token` in the address is the booking id here. The Google identity is the account's, proven when it
    signed in, so a review needs no new Google token.
    """

    def _account(self):
        return customer_session.account_of(self.request)

    def booking_or_404(self, token):
        account = self._account()
        if account is None:
            return None
        booking = account_bookings(account).filter(pk=token).first()
        return services.refresh_if_stale(booking) if booking else None

    def reload(self, token):
        return account_bookings(self._account()).get(pk=token)

    def identity(self, request, credential):
        return account_identity(self._account())


class AccountBookingDetailView(AccountBookingMixin, BookingDetailView):
    pass


class AccountBookingPushView(AccountBookingMixin, BookingPushView):
    pass


class AccountCancelBookingView(AccountBookingMixin, CancelBookingView):
    pass


class AccountConfirmAttendanceView(AccountBookingMixin, ConfirmAttendanceView):
    pass


class AccountBookingReviewView(AccountBookingMixin, BookingReviewView):
    pass
