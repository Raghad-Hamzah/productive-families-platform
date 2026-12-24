from django.urls import path

from .views import (
    CoordinatorChatView,
    CoordinatorHealthView,
    CoordinatorPlanView,
    CoordinatorSessionDetailDeleteView,
    CoordinatorSessionListView,
    CoordinatorSpeakView,
    CoordinatorSwapView,
    CoordinatorTranscribeView,
)

urlpatterns = [
    path(
        "coordinator/transcribe",
        CoordinatorTranscribeView.as_view(),
        name="coordinator-transcribe",
    ),
    path(
        "coordinator/speak",
        CoordinatorSpeakView.as_view(),
        name="coordinator-speak",
    ),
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
    path(
        "coordinator/sessions",
        CoordinatorSessionListView.as_view(),
        name="coordinator-session-list",
    ),
    path(
        "coordinator/sessions/<int:session_id>",
        CoordinatorSessionDetailDeleteView.as_view(),
        name="coordinator-session-detail",
    ),
]
