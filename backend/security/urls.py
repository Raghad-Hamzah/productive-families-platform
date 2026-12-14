
from django.urls import path

from .views import (
    AdminSupervisorPermissionDetailUpdateView,
    AdminSupervisorPermissionListCreateView,
    AdminTwoFactorChallengeView,
    AdminTwoFactorEnableView,
    AdminTwoFactorSetupView,
    AdminTwoFactorVerifyView,
)

urlpatterns = [
    path(
        "admin/2fa/setup",
        AdminTwoFactorSetupView.as_view(),
        name="admin-2fa-setup",
    ),
    path(
        "admin/2fa/enable",
        AdminTwoFactorEnableView.as_view(),
        name="admin-2fa-enable",
    ),
    path(
        "admin/2fa/challenge",
        AdminTwoFactorChallengeView.as_view(),
        name="admin-2fa-challenge",
    ),
    path(
        "admin/2fa/verify",
        AdminTwoFactorVerifyView.as_view(),
        name="admin-2fa-verify",
    ),
    path(
        "admin/supervisor-permissions",
        AdminSupervisorPermissionListCreateView.as_view(),
        name="admin-supervisor-permissions",
    ),
    path(
        "admin/supervisor-permissions/<int:permission_id>",
        AdminSupervisorPermissionDetailUpdateView.as_view(),
        name="admin-supervisor-permission-detail",
    ),
]