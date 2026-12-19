from django.urls import path

from . import views

urlpatterns = [
    path("search/", views.BusinessSearchView.as_view(), name="public-search"),
    path("directory/", views.BusinessDirectoryView.as_view(), name="public-directory"),
    path("businesses/<slug:slug>/", views.BusinessProfileView.as_view(), name="public-business"),
    path(
        "businesses/<slug:slug>/availability/",
        views.AvailabilityView.as_view(),
        name="public-availability",
    ),
    path(
        "businesses/<slug:slug>/availability/day/",
        views.RentalDayView.as_view(),
        name="public-rental-day",
    ),
    path(
        "businesses/<slug:slug>/bookings/",
        views.CreateBookingView.as_view(),
        name="public-create-booking",
    ),
    path("businesses/<slug:slug>/reviews/", views.BusinessReviewsView.as_view(), name="public-reviews"),
    path("bookings/<str:token>/", views.BookingDetailView.as_view(), name="public-booking"),
    path("push-key/", views.PushKeyView.as_view(), name="public-push-key"),
    path("bookings/<str:token>/push/", views.BookingPushView.as_view(), name="public-booking-push"),
    path("bookings/<str:token>/review/", views.BookingReviewView.as_view(), name="public-booking-review"),
    path(
        "bookings/<str:token>/attendance/",
        views.ConfirmAttendanceView.as_view(),
        name="public-confirm-attendance",
    ),
    path(
        "bookings/<str:token>/cancel/",
        views.CancelBookingView.as_view(),
        name="public-cancel-booking",
    ),
    # The customer's account (D130): the same booking actions, reached by id with the session.
    path("me/session/", views.SignInView.as_view(), name="public-sign-in"),
    path("me/", views.AccountView.as_view(), name="public-account"),
    path("me/favorites/", views.AccountFavoritesView.as_view(), name="public-account-favorites"),
    path("me/bookings/", views.AccountBookingsView.as_view(), name="public-account-bookings"),
    path("me/bookings/<int:token>/", views.AccountBookingDetailView.as_view(), name="public-account-booking"),
    path("me/bookings/<int:token>/push/", views.AccountBookingPushView.as_view(), name="public-account-booking-push"),
    path("me/bookings/<int:token>/review/", views.AccountBookingReviewView.as_view(), name="public-account-booking-review"),
    path(
        "me/bookings/<int:token>/attendance/",
        views.AccountConfirmAttendanceView.as_view(),
        name="public-account-confirm-attendance",
    ),
    path("me/bookings/<int:token>/cancel/", views.AccountCancelBookingView.as_view(), name="public-account-cancel-booking"),
]
