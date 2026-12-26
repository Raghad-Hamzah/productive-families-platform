from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from .fields import EncryptedTextField


class SupervisorPermission(models.Model):
    class PermissionCode(models.TextChoices):
        MANAGE_USERS = "manage_users", "Manage users"
        MANAGE_STORES = "manage_stores", "Manage stores"
        MANAGE_VERIFICATION_DOCUMENTS = (
            "manage_verification_documents",
            "Manage verification documents",
        )
        MANAGE_PRODUCTS = "manage_products", "Manage products"
        MANAGE_COMMENTS = "manage_comments", "Manage comments"
        MANAGE_REPORTS = "manage_reports", "Manage reports"
        MANAGE_SUBSCRIPTIONS = (
            "manage_subscriptions",
            "Manage subscriptions",
        )
        MANAGE_CAMPAIGNS = "manage_campaigns", "Manage campaigns"
        VIEW_PLATFORM_ANALYTICS = (
            "view_platform_analytics",
            "View platform analytics",
        )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="supervisor_permissions",
    )
    permission_code = models.CharField(
        max_length=40,
        choices=PermissionCode.choices,
    )
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="granted_supervisor_permissions",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["user_id", "permission_code"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "permission_code"],
                name="unique_supervisor_permission",
            ),
        ]
        verbose_name = "Supervisor permission"
        verbose_name_plural = "Supervisor permissions"

    def __str__(self):
        return f"{self.user.email} - {self.permission_code}"


class TwoFactorAuth(models.Model):
    class Method(models.TextChoices):
        TOTP = "totp", "TOTP"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="two_factor_auth",
    )
    method = models.CharField(
        max_length=10,
        choices=Method.choices,
        default=Method.TOTP,
    )
    secret = EncryptedTextField(
        blank=True,
        default="",
    )
    is_enabled = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Two-factor authentication"
        verbose_name_plural = "Two-factor authentications"

    def __str__(self):
        return f"2FA for {self.user.email}"


class TwoFactorChallenge(models.Model):
    class Purpose(models.TextChoices):
        ADMIN_PANEL = "admin_panel", "Admin panel"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="two_factor_challenges",
    )
    purpose = models.CharField(
        max_length=30,
        choices=Purpose.choices,
        default=Purpose.ADMIN_PANEL,
    )
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    attempts = models.PositiveIntegerField(
        default=0,
        validators=[MinValueValidator(0)],
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Two-factor challenge"
        verbose_name_plural = "Two-factor challenges"

    def __str__(self):
        return f"2FA challenge for {self.user.email}"


class AdminPanelSecurity(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="admin_panel_security",
    )
    admin_password_hash = models.CharField(max_length=255)
    must_change_password = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Admin panel security"
        verbose_name_plural = "Admin panel securities"

    def __str__(self):
        return f"Admin panel password for {self.user.email}"