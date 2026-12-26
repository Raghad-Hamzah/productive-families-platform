from django.urls import path

from .views import (
    AdminSupportTicketListView,
    AdminSupportTicketUpdateView,
    SupportTicketListCreateView,
)

urlpatterns = [
    path(
        "support/tickets",
        SupportTicketListCreateView.as_view(),
        name="support-ticket-list-create",
    ),
    path(
        "admin/support/tickets",
        AdminSupportTicketListView.as_view(),
        name="admin-support-ticket-list",
    ),
    path(
        "admin/support/tickets/<int:ticket_id>",
        AdminSupportTicketUpdateView.as_view(),
        name="admin-support-ticket-update",
    ),
]
