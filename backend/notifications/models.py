from django.conf import settings
from django.db import models


class Notification(models.Model):
    class NotificationType(models.TextChoices):
        ORDER_STATUS_CHANGED = (
            "order_status_changed",
            "Order status changed",
        )
        NEW_MESSAGE = "new_message", "New message"
        SUBSCRIPTION_APPROVED = (
            "subscription_approved",
            "Subscription approved",
        )
        SUBSCRIPTION_REJECTED = (
            "subscription_rejected",
            "Subscription rejected",
        )
        STORE_APPROVED = "store_approved", "Store approved"
        STORE_REJECTED = "store_rejected", "Store rejected"
        NEW_OFFER = "new_offer", "New offer"
        CAMPAIGN_UPDATE = "campaign_update", "Campaign update"
        CAMPAIGN_STARTED = "campaign_started", "Campaign started"
        CAMPAIGN_ENDED = "campaign_ended", "Campaign ended"
        PRODUCT_COMMENT = "product_comment", "Product comment"
        REPORT_UPDATE = "report_update", "Report update"
        ADMIN_NOTICE = "admin_notice", "Admin notice"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="notifications",
    )
    notification_type = models.CharField(
        max_length=30,
        choices=NotificationType.choices,
    )
    title = models.CharField(max_length=255)
    body = models.TextField()
    related_object_type = models.CharField(
        max_length=100,
        blank=True,
    )
    related_object_id = models.BigIntegerField(
        null=True,
        blank=True,
    )
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Notification"
        verbose_name_plural = "Notifications"

    def __str__(self):
        return f"{self.title} - {self.recipient}"