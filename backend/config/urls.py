from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    path("api/v1/", include("locations.urls")),
    path("api/v1/", include("accounts.urls")),
    path("api/v1/", include("interactions.urls")),
    path("api/v1/", include("stores.urls")),
    path("api/v1/", include("security.urls")),
    path("api/v1/", include("audit.urls")),
    path("api/v1/", include("catalog.urls")),
    path("api/v1/", include("promotions.urls")),
    path("api/v1/", include("coordinator.urls")),
    path("api/v1/", include("orders.urls")),
    path("api/v1/", include("notifications.urls")),
    path("api/v1/", include("messaging.urls")),
    path("api/v1/", include("support.urls")),
]

if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT,
    )