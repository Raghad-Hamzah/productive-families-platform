
from .models import AdminPanelSecurity, SupervisorPermission, TwoFactorAuth


def is_two_factor_verified_for_request(request):
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if not TwoFactorAuth.objects.filter(user=user, is_enabled=True).exists():
        return False

    token = getattr(request, "auth", None)
    if token is not None and hasattr(token, "get"):
        return bool(token.get("admin_2fa_verified", False))
    return False


def is_admin_panel_verified_for_request(request):
    """Return True if the authenticated admin holds AdminPanelSecurity and a verified session token."""
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if not AdminPanelSecurity.objects.filter(user=user).exists():
        return False

    token = getattr(request, "auth", None)
    if token is not None and hasattr(token, "get"):
        return bool(token.get("admin_password_verified", False))
    return False


def has_admin_permission(user, permission_code=None):
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if user.is_superuser:
        return True

    qs = SupervisorPermission.objects.filter(user=user, is_active=True)
    if permission_code:
        qs = qs.filter(permission_code=permission_code)
    return qs.exists()


def has_admin_permission_with_2fa(request, permission_code=None):
    return has_admin_permission(
        request.user,
        permission_code=permission_code,
    ) and is_admin_panel_verified_for_request(request)