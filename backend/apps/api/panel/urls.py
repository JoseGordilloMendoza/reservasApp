from django.urls import path

from . import series, views

urlpatterns = [
    path("business/", views.BusinessView.as_view(), name="panel-business"),
    path("business/open-now/", views.BusinessOpenNowView.as_view(), name="panel-business-open-now"),
    path("business/logo/", views.BusinessLogoView.as_view(), name="panel-business-logo"),
    path("business/cover/", views.BusinessCoverView.as_view(), name="panel-business-cover"),
    path("reviews/", views.ReviewListView.as_view(), name="panel-reviews"),
    path("reviews/<int:pk>/reply/", views.ReviewReplyView.as_view(), name="panel-review-reply"),
    path("reviews/<int:pk>/visibility/", views.ReviewVisibilityView.as_view(), name="panel-review-visibility"),
    path("resources/", views.ResourceListCreateView.as_view(), name="panel-resources"),
    path("resources/<int:pk>/", views.ResourceDetailView.as_view(), name="panel-resource"),
    path(
        "resources/<int:pk>/schedule/",
        views.ResourceScheduleView.as_view(),
        name="panel-resource-schedule",
    ),
    path("services/", views.ServiceListCreateView.as_view(), name="panel-services"),
    path("services/<int:pk>/", views.ServiceDetailView.as_view(), name="panel-service"),
    path("services/<int:pk>/image/", views.ServiceImageView.as_view(), name="panel-service-image"),
    path("series/", series.SeriesListView.as_view(), name="panel-series-list"),
    path("series/plan/", series.SeriesPlanView.as_view(), name="panel-series-plan"),
    path("series/<uuid:pk>/", series.SeriesDetailView.as_view(), name="panel-series"),
    path("series/<uuid:pk>/extend/", series.SeriesExtendView.as_view(), name="panel-series-extend"),
    path("series/<uuid:pk>/cancel/", series.SeriesCancelView.as_view(), name="panel-series-cancel"),
    path("series/<uuid:pk>/payments/", series.SeriesPaymentView.as_view(), name="panel-series-payments"),
    path("push/", views.PushView.as_view(), name="panel-push"),
    path("push/test/", views.PushTestView.as_view(), name="panel-push-test"),
    path("blocks/", views.BlockListCreateView.as_view(), name="panel-blocks"),
    path("blocks/<int:pk>/", views.BlockDetailView.as_view(), name="panel-block"),
    path("customers/", views.CustomerListView.as_view(), name="panel-customers"),
    path("customers/<int:pk>/", views.CustomerDetailView.as_view(), name="panel-customer"),
    path("bookings/", views.BookingListView.as_view(), name="panel-bookings"),
    path("bookings/<int:pk>/", views.BookingDetailView.as_view(), name="panel-booking"),
    path("bookings/<int:pk>/move/", views.MoveBookingView.as_view(), name="panel-booking-move"),
    path(
        "bookings/<int:pk>/confirm/",
        views.ConfirmBookingView.as_view(),
        name="panel-booking-confirm",
    ),
    path(
        "bookings/<int:pk>/reject/", views.RejectBookingView.as_view(), name="panel-booking-reject"
    ),
    path(
        "bookings/<int:pk>/cancel/", views.CancelBookingView.as_view(), name="panel-booking-cancel"
    ),
    path(
        "bookings/<int:pk>/complete/",
        views.CompleteBookingView.as_view(),
        name="panel-booking-complete",
    ),
    path(
        "bookings/<int:pk>/dismiss/",
        views.DismissBookingView.as_view(),
        name="panel-booking-dismiss",
    ),
    path(
        "bookings/<int:pk>/no-show/",
        views.NoShowBookingView.as_view(),
        name="panel-booking-no-show",
    ),
]
