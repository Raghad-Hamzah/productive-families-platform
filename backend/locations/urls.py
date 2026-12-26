from django.urls import path

from .views import (
    AdminDistrictListCreateView,
    AdminDistrictUpdateView,
    AdminGovernorateListCreateView,
    AdminGovernorateUpdateView,
    GovernorateDistrictListView,
    GovernorateListView,
)

urlpatterns = [
    path(
        "governorates",
        GovernorateListView.as_view(),
        name="governorate-list",
    ),
    path(
        "governorates/<int:governorate_id>/districts",
        GovernorateDistrictListView.as_view(),
        name="governorate-district-list",
    ),
    path(
        "admin/governorates",
        AdminGovernorateListCreateView.as_view(),
        name="admin-governorate-list-create",
    ),
    path(
        "admin/governorates/<int:governorate_id>",
        AdminGovernorateUpdateView.as_view(),
        name="admin-governorate-update",
    ),
    path(
        "admin/districts",
        AdminDistrictListCreateView.as_view(),
        name="admin-district-list-create",
    ),
    path(
        "admin/districts/<int:district_id>",
        AdminDistrictUpdateView.as_view(),
        name="admin-district-update",
    ),
]