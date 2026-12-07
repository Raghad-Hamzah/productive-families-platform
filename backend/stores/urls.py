from django.urls import path

from .views import (
    AdminStoreListView,
    AdminStoreReviewView,
    AdminVerificationDocumentListView,
    AdminVerificationDocumentReviewView,
    EmployeeInvitationListView,
    EmployeeInvitationRespondView,
    MyStoresListView,
    StoreDetailView,
    StoreEmployeeDetailUpdateView,
    StoreEmployeeListCreateView,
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
    path(
        "stores/<int:store_id>/employees",
        StoreEmployeeListCreateView.as_view(),
        name="store-employees",
    ),
    path(
        "stores/<int:store_id>/employees/<int:employee_id>",
        StoreEmployeeDetailUpdateView.as_view(),
        name="store-employee-detail",
    ),
    path(
        "employee-invitations",
        EmployeeInvitationListView.as_view(),
        name="employee-invitation-list",
    ),
    path(
        "employee-invitations/<int:employee_id>/respond",
        EmployeeInvitationRespondView.as_view(),
        name="employee-invitation-respond",
    ),
    path(
        "admin/stores",
        AdminStoreListView.as_view(),
        name="admin-store-list",
    ),
    path(
        "admin/stores/<int:store_id>/review",
        AdminStoreReviewView.as_view(),
        name="admin-store-review",
    ),
    path(
        "admin/verification-documents",
        AdminVerificationDocumentListView.as_view(),
        name="admin-verification-document-list",
    ),
    path(
        "admin/verification-documents/<int:document_id>/review",
        AdminVerificationDocumentReviewView.as_view(),
        name="admin-verification-document-review",
    ),
]