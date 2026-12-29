from django.urls import path

from .views import (
    AdminNotificationSendView,
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationMarkReadView,
    NotificationPreferenceView,
    NotificationUnreadCountView,
)

urlpatterns = [
    path(
        "notifications",
        NotificationListView.as_view(),
        name="notification-list",
    ),
    path(
        "notifications/unread-count",
        NotificationUnreadCountView.as_view(),
        name="notification-unread-count",
    ),
    path(
        "notifications/<int:notification_id>/read",
        NotificationMarkReadView.as_view(),
        name="notification-mark-read",
    ),
    path(
        "notifications/read-all",
        NotificationMarkAllReadView.as_view(),
        name="notification-mark-all-read",
    ),
    path(
        "notifications/preferences",
        NotificationPreferenceView.as_view(),
        name="notification-preferences",
    ),
    path(
        "admin/notifications/send",
        AdminNotificationSendView.as_view(),
        name="admin-notification-send",
    ),
]
