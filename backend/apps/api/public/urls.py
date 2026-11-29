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
        "businesses/<slug:slug>/bookings/",
        views.CreateBookingView.as_view(),
        name="public-create-booking",
    ),
    path("businesses/<slug:slug>/reviews/", views.BusinessReviewsView.as_view(), name="public-reviews"),
    path("bookings/<str:token>/", views.BookingDetailView.as_view(), name="public-booking"),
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
]
