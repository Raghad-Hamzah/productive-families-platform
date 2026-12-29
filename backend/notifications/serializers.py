from rest_framework import serializers

from .models import Notification, NotificationPreference


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "notification_type",
            "title",
            "body",
            "related_object_type",
            "related_object_id",
            "is_read",
            "read_at",
            "created_at",
        ]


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
