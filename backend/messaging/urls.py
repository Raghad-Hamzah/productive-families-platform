from django.urls import path

from .views import (
    ConversationMarkReadView,
    ConversationMessageListCreateView,
    CustomerConversationListCreateView,
    StoreConversationListView,
)

urlpatterns = [
    path(
        "conversations",
        CustomerConversationListCreateView.as_view(),
        name="conversation-list-create",
    ),
    path(
        "stores/<int:store_id>/conversations",
        StoreConversationListView.as_view(),
        name="store-conversation-list",
    ),
    path(
        "conversations/<int:conversation_id>/messages",
        ConversationMessageListCreateView.as_view(),
        name="conversation-message-list-create",
    ),
    path(
        "conversations/<int:conversation_id>/read",
        ConversationMarkReadView.as_view(),
        name="conversation-mark-read",
    ),
]
