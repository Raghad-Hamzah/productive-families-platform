from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from stores.models import RandomUploadPath


class Conversation(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        CLOSED = "closed", "Closed"
        ARCHIVED = "archived", "Archived"

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="customer_conversations",
    )
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.PROTECT,
        related_name="conversations",
    )
    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="conversations",
    )
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.OPEN,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Conversation"
        verbose_name_plural = "Conversations"

    def __str__(self):
        return f"Conversation #{self.pk}"

    def clean(self):
        super().clean()

        if self.order_id:
            if self.order.customer_id != self.customer_id:
                raise ValidationError(
                    {"order": "The order must belong to the conversation customer."}
                )

            if self.order.store_id != self.store_id:
                raise ValidationError(
                    {"order": "The order must belong to the conversation store."}
                )


class ConversationMessage(models.Model):
    class MessageType(models.TextChoices):
        TEXT = "text", "Text"
        IMAGE = "image", "Image"

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.PROTECT,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="conversation_messages",
    )
    body = models.TextField(blank=True, default="")
    image = models.ImageField(
        upload_to=RandomUploadPath("messages/images"),
        null=True,
        blank=True,
    )
    message_type = models.CharField(
        max_length=10,
        choices=MessageType.choices,
        default=MessageType.TEXT,
    )
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "Conversation message"
        verbose_name_plural = "Conversation messages"

    def __str__(self):
        return f"Message #{self.pk}"

    def clean(self):
        super().clean()

        if not self.conversation_id or not self.sender_id:
            return

        conversation = self.conversation

        if self.sender_id == conversation.customer_id:
            return

        if self.sender_id == conversation.store.owner_id:
            return

        if conversation.store.employees.filter(
    user_id=self.sender_id,
    employment_status="active",
    ).exists():
            return

        raise ValidationError(
            {"sender": "The sender is not an allowed participant."}
        )