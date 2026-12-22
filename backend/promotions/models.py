from django.conf import settings
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models
from django.db.models import F, Q

from catalog.models import Product
from config.uploads import RandomUploadPath


HEX_COLOR_VALIDATOR = RegexValidator(
    regex=r"^#[0-9A-Fa-f]{6}$",
    message="Color must be a valid six-digit hexadecimal value.",
)


class Offer(models.Model):
    class Currency(models.TextChoices):
        SAR = "SAR", "Saudi Riyal"
        YER = "YER", "Yemeni Rial"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        ACTIVE = "active", "Active"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="offers",
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    original_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    discount_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    currency = models.CharField(
        max_length=3,
        choices=Currency.choices,
    )
    quantity_limit = models.PositiveIntegerField(
        null=True,
        blank=True,
    )
    remaining_quantity = models.PositiveIntegerField(
        null=True,
        blank=True,
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(original_price__gte=0),
                name="offer_original_price_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(discount_price__gte=0),
                name="offer_discount_price_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(discount_price__lt=F("original_price")),
                name="offer_discount_less_than_original",
            ),
            models.CheckConstraint(
                condition=Q(starts_at__lt=F("ends_at")),
                name="offer_starts_before_ends",
            ),
            models.CheckConstraint(
                condition=Q(remaining_quantity__isnull=True)
                | Q(remaining_quantity__gte=0),
                name="offer_remaining_quantity_non_negative",
            ),
        ]
        verbose_name = "Offer"
        verbose_name_plural = "Offers"

    def __str__(self):
        return self.title


class SeasonalCampaign(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        ACTIVE = "active", "Active"
        ENDED = "ended", "Ended"
        CANCELLED = "cancelled", "Cancelled"

    name = models.CharField(max_length=255)
    home_banner_image = models.ImageField(
        upload_to=RandomUploadPath("campaigns/home-banners"),
        blank=True,
        null=True,
    )
    page_banner_image = models.ImageField(
        upload_to=RandomUploadPath("campaigns/page-banners"),
    )
    description = models.TextField(blank=True)
    primary_color = models.CharField(
        max_length=7,
        validators=[HEX_COLOR_VALIDATOR],
    )
    secondary_color = models.CharField(
        max_length=7,
        validators=[HEX_COLOR_VALIDATOR],
    )
    card_color = models.CharField(
        max_length=7,
        validators=[HEX_COLOR_VALIDATOR],
    )
    text_color = models.CharField(
        max_length=7,
        validators=[HEX_COLOR_VALIDATOR],
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_campaigns",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(starts_at__lt=F("ends_at")),
                name="campaign_starts_before_ends",
            ),
            models.UniqueConstraint(
                fields=["status"],
                condition=Q(status="active"),
                name="one_active_seasonal_campaign",
            ),
        ]
        verbose_name = "Seasonal campaign"
        verbose_name_plural = "Seasonal campaigns"

    def __str__(self):
        return self.name


class CampaignProduct(models.Model):
    campaign = models.ForeignKey(
        SeasonalCampaign,
        on_delete=models.CASCADE,
        related_name="campaign_products",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="campaign_memberships",
    )
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="added_campaign_products",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["campaign", "product"],
                name="unique_product_per_campaign",
            ),
        ]
        verbose_name = "Campaign product"
        verbose_name_plural = "Campaign products"

    def __str__(self):
        return f"{self.campaign.name} - {self.product.name}"
