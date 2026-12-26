from django.urls import path

from .views import (
    AdminStoreSupportChatListView,
    AdminStoreSupportMessageListCreateView,
    AdminSupportTicketListView,
    AdminSupportTicketUpdateView,
    StoreSupportChatListCreateView,
    SupportTicketListCreateView,
)

urlpatterns = [
    path(
        "support/tickets",
        SupportTicketListCreateView.as_view(),
        name="support-ticket-list-create",
    ),
    path(
        "stores/<int:store_id>/support-chat",
        StoreSupportChatListCreateView.as_view(),
        name="store-support-chat",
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
    path(
        "admin/support/store-chats",
        AdminStoreSupportChatListView.as_view(),
        name="admin-support-store-chat-list",
    ),
    path(
        "admin/support/store-chats/<int:store_id>/messages",
        AdminStoreSupportMessageListCreateView.as_view(),
        name="admin-support-store-chat-messages",
    ),
]
