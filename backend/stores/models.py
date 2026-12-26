import re
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from config.uploads import RandomUploadPath
from locations.models import District

from .storage import PrivateMediaStorage

STORE_USERNAME_PATTERN = re.compile(r"^[a-z0-9_.]{3,50}$")
RESERVED_STORE_USERNAMES = {
    "my",
    "map",
    "admin",
    "search",
    "api",
    "stores",
    "store",
    "auth",
    "products",
    "categories",
    "offers",
    "campaigns",
    "favorites",
    "orders",
    "messages",
    "notifications",
    "subscriptions",
    "coordinator",
    "reports",
    "followers",
    "blocks",
    "employees",
    "verification-documents",
    "payment-accounts",
    "staff",
    "support",
    "system",
    "root",
    "null",
    "undefined",
    "new",
    "create",
    "edit",
    "settings",
    "following",
}


def normalize_and_validate_store_username(raw_username):
    if raw_username is None:
        return None

    cleaned = str(raw_username).strip().lower()
    if cleaned.startswith("@"):
        cleaned = cleaned[1:].strip()

    if not cleaned:
        return None

    if not STORE_USERNAME_PATTERN.match(cleaned):
        raise ValidationError(
            "اسم المستخدم للمتجر يجب أن يكون بين 3 و50 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ أو . فقط."
        )

    if cleaned.startswith(".") or cleaned.endswith(".") or ".." in cleaned:
        raise ValidationError(
            "اسم المستخدم للمتجر لا يمكن أن يبدأ أو ينتهي بنقطة أو يحتوي على نقطتين متتاليتين."
        )

    if not re.search(r"[a-z]", cleaned):
        raise ValidationError(
            "اسم المستخدم للمتجر لا يمكن أن يكون أرقاماً فقط؛ يجب أن يحتوي على حرف إنجليزي واحد على الأقل."
        )

    if cleaned in RESERVED_STORE_USERNAMES:
        raise ValidationError("اسم المستخدم المختار محجوز للنظام.")

    return cleaned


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
    username = models.CharField(
        max_length=50,
        null=True,
        blank=True,
        unique=True,
    )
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
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )
    show_on_map = models.BooleanField(default=False)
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

    def clean(self):
        super().clean()

        if self.username is not None:
            try:
                self.username = normalize_and_validate_store_username(
                    self.username
                )
            except ValidationError as exc:
                raise ValidationError({"username": exc.messages})

        if (self.latitude is None) != (self.longitude is None):
            raise ValidationError(
                "يجب إدخال خط العرض (latitude) وخط الطول (longitude) معاً."
            )

        if self.latitude is not None and not (
            Decimal("-90") <= self.latitude <= Decimal("90")
        ):
            raise ValidationError(
                {"latitude": "خط العرض يجب أن يكون بين -90 و90."}
            )

        if self.longitude is not None and not (
            Decimal("-180") <= self.longitude <= Decimal("180")
        ):
            raise ValidationError(
                {"longitude": "خط الطول يجب أن يكون بين -180 و180."}
            )

        if self.show_on_map and (
            self.latitude is None or self.longitude is None
        ):
            raise ValidationError(
                {
                    "show_on_map": (
                        "يلزم تحديد إحداثيات صالحة (latitude وlongitude) لإظهار المتجر على الخريطة."
                    )
                }
            )

    def __str__(self):
        return self.name


class StorePaymentAccount(models.Model):
    store = models.ForeignKey(
        Store,
        on_delete=models.PROTECT,
        related_name="payment_accounts",
    )
    provider_name = models.CharField(max_length=100)
    account_name = models.CharField(max_length=255)
    account_number = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Store payment account"
        verbose_name_plural = "Store payment accounts"

    def __str__(self):
        return f"{self.store.name} - {self.provider_name}"


class VerificationDocument(models.Model):
    class DocumentType(models.TextChoices):
        IDENTITY = "identity", "Identity"
        LICENSE = "license", "License"
        OTHER = "other", "Other"
        SOCIAL_LINK = "social_link", "Social link"
        TEXT_NOTE = "text_note", "Text note"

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
        null=True,
        blank=True,
    )
    external_url = models.URLField(max_length=500, blank=True)
    note = models.TextField(blank=True)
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

        has_file = bool(self.file)
        has_url = bool((self.external_url or "").strip())
        has_note = bool((self.note or "").strip())
        if not (has_file or has_url or has_note):
            raise ValidationError(
                "يجب تقديم ملف أو رابط خارجي أو ملاحظة نصية للوثيقة على الأقل."
            )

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


class StoreBlockedUser(models.Model):
    store = models.ForeignKey(
        Store,
        on_delete=models.PROTECT,
        related_name="blocked_users",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="store_blocks",
    )
    blocked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="issued_store_blocks",
    )
    reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["store", "user"],
                name="unique_blocked_user_per_store",
            ),
        ]
        verbose_name = "Store blocked user"
        verbose_name_plural = "Store blocked users"

    def __str__(self):
        return f"{self.user.email} blocked from {self.store.name}"


class StoreActivityLog(models.Model):
    store = models.ForeignKey(
        Store,
        on_delete=models.CASCADE,
        related_name="activity_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="store_activity_logs",
    )
    action = models.CharField(max_length=80, db_index=True)
    action_label = models.CharField(max_length=150)
    target_type = models.CharField(max_length=80, db_index=True)
    target_label = models.CharField(max_length=150)
    target_id = models.PositiveBigIntegerField(null=True, blank=True)
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        verbose_name = "Store activity log"
        verbose_name_plural = "Store activity logs"

    def __str__(self):
        return f"{self.store_id} - {self.action}"