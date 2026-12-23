from django.urls import path

from .views import (
    CoordinatorChatView,
    CoordinatorHealthView,
    CoordinatorPlanView,
    CoordinatorSwapView,
)

urlpatterns = [
    path(
        "coordinator/chat",
        CoordinatorChatView.as_view(),
        name="coordinator-chat",
    ),
    path(
        "coordinator/plan",
        CoordinatorPlanView.as_view(),
        name="coordinator-plan",
    ),
    path(
        "coordinator/swap",
        CoordinatorSwapView.as_view(),
        name="coordinator-swap",
    ),
    path(
        "coordinator/health",
        CoordinatorHealthView.as_view(),
        name="coordinator-health",
    ),
]
