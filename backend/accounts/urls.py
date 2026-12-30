from django.urls import path

from .views import (
    ChangePasswordView,
    GoogleAuthView,
    GoogleConfigView,
    LoginView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    PublicUserProfileView,
    RegisterView,
    TokenRefreshDocView,
)

urlpatterns = [
    path("auth/register", RegisterView.as_view(), name="auth-register"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/google", GoogleAuthView.as_view(), name="auth-google"),
    path(
        "auth/google/config",
        GoogleConfigView.as_view(),
        name="auth-google-config",
    ),
    path("auth/refresh", TokenRefreshDocView.as_view(), name="auth-refresh"),
    path("auth/me", MeView.as_view(), name="auth-me"),
    path(
        "auth/password-reset/request",
        PasswordResetRequestView.as_view(),
        name="auth-password-reset-request",
    ),
    path(
        "auth/password-reset/confirm",
        PasswordResetConfirmView.as_view(),
        name="auth-password-reset-confirm",
    ),
    path(
        "auth/change-password",
        ChangePasswordView.as_view(),
        name="auth-change-password",
    ),
    path(
        "users/<str:identifier>",
        PublicUserProfileView.as_view(),
        name="public-user-profile",
    ),
]