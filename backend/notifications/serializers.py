from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import Notification, NotificationPreference

ADMIN_NOTICE_CONTEXT_CHOICES = ("support", "verification", "general")


class NotificationSerializer(serializers.ModelSerializer):
    context = serializers.SerializerMethodField()
    store_id = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "notification_type",
            "context",
            "store_id",
            "title",
            "body",
            "related_object_type",
            "related_object_id",
            "is_read",
            "read_at",
            "created_at",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_context(self, obj):
        rel_type = obj.related_object_type or ""
        if rel_type.startswith("admin_notice:"):
            parsed = rel_type.split(":", 1)[1].strip()
            return parsed or "general"
        if rel_type in {"SupportTicket", "StoreSupportMessage"}:
            return "support"
        if rel_type == "VerificationDocument":
            return "verification"
        if obj.notification_type == Notification.NotificationType.ADMIN_NOTICE:
            return "general"
        return None

    @extend_schema_field(serializers.IntegerField(allow_null=True))
    def get_store_id(self, obj):
        rel_type = obj.related_object_type or ""
        if obj.related_object_id is not None and (
            rel_type == "Store" or rel_type.startswith("admin_notice:")
        ):
            return obj.related_object_id
        return None


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = [
            "order_updates",
            "new_messages",
            "store_updates",
            "offers_and_campaigns",
            "product_comments",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]


class NotificationUnreadCountSerializer(serializers.Serializer):
    unread_count = serializers.IntegerField()


class NotificationReadAllResponseSerializer(serializers.Serializer):
    updated_count = serializers.IntegerField()
    unread_count = serializers.IntegerField()


class AdminNotificationSendSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    store_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    title = serializers.CharField(max_length=255)
    body = serializers.CharField(max_length=2000)
    notification_type = serializers.ChoiceField(
        choices=Notification.NotificationType.choices,
        required=False,
        default=Notification.NotificationType.ADMIN_NOTICE,
    )
    context = serializers.ChoiceField(
        choices=ADMIN_NOTICE_CONTEXT_CHOICES,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    related_object_type = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        default="",
    )
    related_object_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )

    def validate_context(self, value):
        if value is None:
            return None
        cleaned = str(value).strip().lower()
        return cleaned or None

    def validate_title(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("عنوان الإشعار مطلوب.")
        return cleaned

    def validate_body(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("نص الإشعار مطلوب.")
        return cleaned

    def validate(self, attrs):
        if attrs.get("user_id") is None and attrs.get("store_id") is None:
            raise serializers.ValidationError(
                "يجب تحديد user_id أو store_id لإرسال الإشعار."
            )
        return attrs


class AdminNotificationSendResponseSerializer(serializers.Serializer):
    sent_count = serializers.IntegerField()
    recipient_ids = serializers.ListField(child=serializers.IntegerField())
    notifications = NotificationSerializer(many=True)
