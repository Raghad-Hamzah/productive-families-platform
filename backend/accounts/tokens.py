from rest_framework_simplejwt.tokens import RefreshToken


def issue_tokens_for_user(
    user,
    admin_2fa_verified=False,
    admin_password_verified=False,
):
    refresh = RefreshToken.for_user(user)
    refresh["admin_2fa_verified"] = bool(admin_2fa_verified)
    refresh["admin_password_verified"] = bool(
        admin_2fa_verified and admin_password_verified
    )
    access = refresh.access_token
    access["admin_2fa_verified"] = bool(admin_2fa_verified)
    access["admin_password_verified"] = bool(
        admin_2fa_verified and admin_password_verified
    )
    return {
        "refresh": str(refresh),
        "access": str(access),
    }