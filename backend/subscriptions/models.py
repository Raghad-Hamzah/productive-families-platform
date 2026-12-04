from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class SubscriptionPackage(models.Model):
    class Currency(models.TextChoices):
        SAR = "SAR", "SAR"
        YER = "YER", "YER"

    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
    )
    currency = models.CharField(
        max_length=3,
        choices=Currency.choices,
    )
    duration_days = models.PositiveIntegerField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "Subscription package"
        verbose_name_plural = "Subscription packages"
        constraints = [
            models.CheckConstraint(
                condition=Q(price__gte=0),
                name="subscription_package_price_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(duration_days__gt=0),
                name="subscription_package_duration_positive",
            ),
        ]

    def __str__(self):
        return self.name

    def clean(self):
        super().clean()

        errors = {}

        if self.price is not None and self.price < 0:
            errors["price"] = "Package price cannot be negative."

        if self.duration_days is not None and self.duration_days <= 0:
            errors["duration_days"] = "Duration must be greater than zero."

        if errors:
            raise ValidationError(errors)


class CustomerSubscription(models.Model):
    class Status(models.TextChoices):
        PENDING_REVIEW = "pending_review", "Pending review"
        ACTIVE = "active", "Active"
        REJECTED = "rejected", "Rejected"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    class Currency(models.TextChoices):
        SAR = "SAR", "SAR"
        YER = "YER", "YER"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="subscriptions",
    )
    package = models.ForeignKey(
        SubscriptionPackage,
        on_delete=models.PROTECT,
        related_name="customer_subscriptions",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING_REVIEW,
    )
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    price_paid = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    currency = models.CharField(
        max_length=3,
        choices=Currency.choices,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_subscriptions",
    )
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Customer subscription"
        verbose_name_plural = "Customer subscriptions"
        constraints = [
            models.CheckConstraint(
                condition=Q(price_paid__gte=0),
                name="customer_subscription_price_non_negative",
            ),
            models.UniqueConstraint(
                fields=["user"],
                condition=Q(status="active"),
                name="one_active_subscription_per_user",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.package}"

    def clean(self):
        super().clean()

        errors = {}

        if self.price_paid is not None and self.price_paid < 0:
            errors["price_paid"] = "Paid price cannot be negative."

        if self.starts_at and self.ends_at and self.starts_at >= self.ends_at:
            errors["ends_at"] = "End time must be after start time."

        if self.status == self.Status.ACTIVE:
            if self.starts_at is None:
                errors["starts_at"] = (
                    "Active subscriptions require a start time."
                )

            if self.ends_at is None:
                errors["ends_at"] = (
                    "Active subscriptions require an end time."
                )

            if self.price_paid is None:
                errors["price_paid"] = (
                    "Active subscriptions require a paid price."
                )

        if self.status == self.Status.REJECTED and not self.review_note.strip():
            errors["review_note"] = (
                "A review note is required for rejected subscriptions."
            )

        if errors:
            raise ValidationError(errors)


class PaymentProof(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    subscription = models.ForeignKey(
        CustomerSubscription,
        on_delete=models.PROTECT,
        related_name="payment_proofs",
    )
    file = models.FileField(upload_to="payment_proofs/")
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_payment_proofs",
    )
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Payment proof"
        verbose_name_plural = "Payment proofs"
        constraints = [
            models.UniqueConstraint(
                fields=["subscription"],
                condition=Q(status="approved"),
                name="one_approved_payment_proof_per_subscription",
            ),
        ]

    def __str__(self):
        return f"Payment proof #{self.pk}"

    def clean(self):
        super().clean()

        if self.status == self.Status.REJECTED and not self.review_note.strip():
            raise ValidationError(
                {
                    "review_note": (
                        "A review note is required for rejected proofs."
                    )
                }
            )