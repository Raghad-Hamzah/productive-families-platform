
from django.urls import path

from .views import (
    MyStoresListView,
    StoreDetailView,
    StoreListCreateView,
    StoreVerificationDocumentListCreateView,
    VerificationDocumentFileView,
)

urlpatterns = [
    path("stores", StoreListCreateView.as_view(), name="store-list-create"),
    path("stores/my", MyStoresListView.as_view(), name="store-my-list"),
    path("stores/<int:store_id>", StoreDetailView.as_view(), name="store-detail"),
    path(
        "stores/<int:store_id>/verification-documents",
        StoreVerificationDocumentListCreateView.as_view(),
        name="store-verification-documents",
    ),
    path(
        "verification-documents/<int:document_id>/file",
        VerificationDocumentFileView.as_view(),
        name="verification-document-file",
    ),
]