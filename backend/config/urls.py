from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView

from apps.core.admin_login import limited_admin_login
from apps.core.views import health, ping

urlpatterns = [
    # Before the admin's own: its sign-in page, with a limit on attempts.
    path("admin/login/", limited_admin_login),
    path("admin/", admin.site.urls),
    path("api/health/", health, name="health"),
    path("api/ping/", ping, name="ping"),
    path("api/v1/auth/", include("apps.api.auth.urls")),
    path("api/v1/panel/", include("apps.api.panel.urls")),
    path("api/v1/platform/", include("apps.api.platformadmin.urls")),
    path("api/v1/public/", include("apps.api.public.urls")),
]

if settings.DEBUG:
    # Development keeps business images on disk; production serves them from a Worker of ours (D119).
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

if settings.API_DOCS_ENABLED:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
        path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    ]
