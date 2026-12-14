from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from config.uploads import RandomUploadPath
from locations.models import District

from .storage import PrivateMediaStorage


class Store(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="stores",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    logo = models.ImageField(
        upload_to=RandomUploadPath("stores/logos"),
        blank=True,
    )
    cover_image = models.ImageField(
        upload_to=RandomUploadPath("stores/covers"),
        blank=True,
    )
    district = models.ForeignKey(
        District,
        on_delete=models.PROTECT,
        related_name="stores",
    )
    address = models.TextField(blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Store"
        verbose_name_plural = "Stores"

    def __str__(self):
        return self.name


class VerificationDocument(models.Model):
    class DocumentType(models.TextChoices):
        IDENTITY = "identity", "Identity"
        LICENSE = "license", "License"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    store = models.ForeignKey(
        Store,
        on_delete=models.PROTECT,
        related_name="verification_documents",
    )
    document_type = models.CharField(
        max_length=20,
        choices=DocumentType.choices,
    )
    file = models.FileField(
        upload_to=RandomUploadPath("verification_documents"),
        storage=PrivateMediaStorage(),
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_verification_documents",
    )
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Verification document"
        verbose_name_plural = "Verification documents"

    def clean(self):
        super().clean()

        if self.status == self.Status.REJECTED and not self.review_note.strip():
            raise ValidationError(
                {"review_note": "A review note is required when rejecting a document."}
            )

    def __str__(self):
        return f"{self.store.name} - {self.document_type}"


class StoreEmployee(models.Model):
    class EmploymentStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspended"
        ENDED = "ended", "Ended"
        REJECTED = "rejected", "Rejected"

    ALLOWED_PERMISSIONS = {
        "manage_products",
        "manage_orders",
        "reply_to_conversations",
        "view_notifications",
        "view_analytics",
        "manage_campaign_products",
    }

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="store_employments",
    )
    store = models.ForeignKey(
        Store,
        on_delete=models.PROTECT,
        related_name="employees",
    )
    employment_status = models.CharField(
        max_length=20,
        choices=EmploymentStatus.choices,
        default=EmploymentStatus.PENDING,
    )
    permissions = models.JSONField(default=list, blank=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="store_employee_invitations",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "store"],
                name="unique_employee_per_store",
            ),
        ]
        verbose_name = "Store employee"
        verbose_name_plural = "Store employees"

    def clean(self):
        super().clean()

        if not isinstance(self.permissions, list):
            raise ValidationError(
                {"permissions": "Permissions must be a list."}
            )

        invalid_permissions = set(self.permissions) - self.ALLOWED_PERMISSIONS
        if invalid_permissions:
            raise ValidationError(
                {
                    "permissions": (
                        "Unsupported permissions: "
                        + ", ".join(sorted(invalid_permissions))
                    )
                }
            )

    def __str__(self):
        return f"{self.user.email} - {self.store.name}"