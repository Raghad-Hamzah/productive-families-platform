from django.core.exceptions import ValidationError
from django.db import models


class CoordinatorSession(models.Model):
    user = models.ForeignKey(
        "accounts.User",
        on_delete=models.PROTECT,
        related_name="coordinator_sessions",
    )
    subscription = models.ForeignKey(
        "subscriptions.CustomerSubscription",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="coordinator_sessions",
    )
    title = models.CharField(
        max_length=255,
        blank=True,
    )
    context = models.JSONField(
        blank=True,
        null=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-created_at"]
        verbose_name = "Coordinator session"
        verbose_name_plural = "Coordinator sessions"

    def __str__(self):
        return self.title or f"Coordinator session #{self.pk}"

    def clean(self):
        super().clean()

        if self.user_id and self.subscription_id:
            if self.subscription.user_id != self.user_id:
                raise ValidationError(
                    {
                        "subscription": (
                            "The subscription must belong to the session user."
                        )
                    }
                )


class CoordinatorMessage(models.Model):
    class SenderType(models.TextChoices):
        USER = "user", "User"
        ASSISTANT = "assistant", "Assistant"
        SYSTEM = "system", "System"

    class MessageType(models.TextChoices):
        TEXT = "text", "Text"

    session = models.ForeignKey(
        CoordinatorSession,
        on_delete=models.PROTECT,
        related_name="messages",
    )
    sender_type = models.CharField(
        max_length=10,
        choices=SenderType.choices,
    )
    message = models.TextField()
    message_type = models.CharField(
        max_length=10,
        choices=MessageType.choices,
        default=MessageType.TEXT,
    )
    metadata = models.JSONField(
        blank=True,
        null=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "Coordinator message"
        verbose_name_plural = "Coordinator messages"

    def __str__(self):
        return f"Coordinator message #{self.pk}"

    def clean(self):
        super().clean()

        if self.sender_type in {
            self.SenderType.ASSISTANT,
            self.SenderType.SYSTEM,
        }:
            return

        if self.sender_type != self.SenderType.USER:
            raise ValidationError(
                {"sender_type": "Invalid coordinator message sender type."}
            )