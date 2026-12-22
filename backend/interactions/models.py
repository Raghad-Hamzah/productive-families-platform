from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from catalog.models import Product
from stores.models import Store


class StoreFollow(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="store_follows",
    )
    store = models.ForeignKey(
        Store,
        on_delete=models.PROTECT,
        related_name="followers",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "store"],
                name="unique_store_follow",
            ),
        ]
        verbose_name = "Store follow"
        verbose_name_plural = "Store follows"

    def __str__(self):
        return f"{self.user.email} follows {self.store.name}"


class ProductLike(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="likes",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="product_likes",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "product"],
                name="unique_product_like",
            ),
        ]
        verbose_name = "Product like"
        verbose_name_plural = "Product likes"

    def __str__(self):
        return f"{self.user.email} likes {self.product.name}"


class ProductFavorite(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="product_favorites",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="favorites",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "product"],
                name="unique_product_favorite",
            ),
        ]
        verbose_name = "Product favorite"
        verbose_name_plural = "Product favorites"

    def __str__(self):
        return f"{self.user.email} favorited {self.product.name}"


class ProductComment(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="comments",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="product_comments",
    )
    comment = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Product comment"
        verbose_name_plural = "Product comments"

    def __str__(self):
        return f"{self.user.email} - {self.product.name}"


class ProductReport(models.Model):
    class Reason(models.TextChoices):
        INAPPROPRIATE_CONTENT = (
            "inappropriate_content",
            "Inappropriate content",
        )
        WRONG_INFORMATION = "wrong_information", "Wrong information"
        FAKE_PRODUCT = "fake_product", "Fake product"
        COPYRIGHT_ISSUE = "copyright_issue", "Copyright issue"
        OFFENSIVE_COMMENT = "offensive_comment", "Offensive comment"
        ABUSIVE_BEHAVIOR = "abusive_behavior", "Abusive behavior"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        UNDER_REVIEW = "under_review", "Under review"
        RESOLVED = "resolved", "Resolved"
        REJECTED = "rejected", "Rejected"

    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reports",
    )
    comment = models.ForeignKey(
        ProductComment,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reports",
    )
    reported_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="submitted_product_reports",
    )
    reason = models.CharField(
        max_length=30,
        choices=Reason.choices,
    )
    description = models.TextField(blank=True)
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
        related_name="reviewed_product_reports",
    )
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(product__isnull=False) | Q(comment__isnull=False),
                name="report_has_product_or_comment",
            ),
            models.UniqueConstraint(
                fields=["reported_by", "product"],
                condition=(
                    Q(comment__isnull=True)
                    & Q(status__in=["pending", "under_review"])
                ),
                name="unique_open_product_report_per_user",
            ),
            models.UniqueConstraint(
                fields=["reported_by", "comment"],
                condition=(
                    Q(comment__isnull=False)
                    & Q(status__in=["pending", "under_review"])
                ),
                name="unique_open_comment_report_per_user",
            ),
        ]
        verbose_name = "Product report"
        verbose_name_plural = "Product reports"

    def clean(self):
        super().clean()

        if self.product_id is None and self.comment_id is None:
            raise ValidationError(
                "A report must target a product or a comment."
            )

        if self.comment_id is not None:
            if self.product_id is None:
                raise ValidationError(
                    {"product": "A comment report must include its product."}
                )

            if self.comment.product_id != self.product_id:
                raise ValidationError(
                    {
                        "comment": (
                            "The reported comment must belong to "
                            "the selected product."
                        )
                    }
                )

    def __str__(self):
        target = self.comment or self.product
        return f"Report by {self.reported_by.email} on {target}"