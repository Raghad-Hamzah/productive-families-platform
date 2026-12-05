from django.urls import path

from .views import GovernorateDistrictListView, GovernorateListView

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
]