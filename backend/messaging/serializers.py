from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import Conversation, ConversationMessage


class ConversationLastMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sender_id = serializers.IntegerField()
    body = serializers.CharField()
    message_type = serializers.CharField()
    is_read = serializers.BooleanField()
    created_at = serializers.DateTimeField()


class ConversationSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    store_username = serializers.CharField(
        source="store.username",
        read_only=True,
        allow_null=True,
    )
    customer_id = serializers.IntegerField(read_only=True)
    customer_name = serializers.CharField(
        source="customer.full_name",
        read_only=True,
    )
    order_id = serializers.IntegerField(read_only=True, allow_null=True)
    order_number = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()
    is_customer_blocked = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = [
            "id",
            "store_id",
            "store_name",
            "store_username",
            "customer_id",
            "customer_name",
            "order_id",
            "order_number",
            "status",
            "last_message",
            "unread_count",
            "is_customer_blocked",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_order_number(self, obj):
        if obj.order_id is None or obj.order is None:
            return None
        return obj.order.order_number

    @extend_schema_field(
        ConversationLastMessageSerializer(allow_null=True)
    )
    def get_last_message(self, obj):
        prefetched = getattr(obj, "_prefetched_messages_desc", None)
        if prefetched is not None:
            msg = prefetched[0] if prefetched else None
        else:
            msg = obj.messages.order_by("-created_at", "-id").first()
        if msg is None:
            return None
        return {
            "id": msg.id,
            "sender_id": msg.sender_id,
            "body": msg.body,
            "message_type": msg.message_type,
            "is_read": msg.is_read,
            "created_at": msg.created_at,
        }

    @extend_schema_field(serializers.IntegerField())
    def get_unread_count(self, obj):
        annotated = getattr(obj, "_unread_count", None)
        if annotated is not None:
            return int(annotated)
        view_mode = self.context.get("view_mode", "customer")
        if view_mode == "store":
            return obj.messages.filter(
                sender_id=obj.customer_id,
                is_read=False,
            ).count()
        return obj.messages.filter(is_read=False).exclude(
            sender_id=obj.customer_id
        ).count()

    @extend_schema_field(serializers.BooleanField())
    def get_is_customer_blocked(self, obj):
        annotated = getattr(obj, "_is_customer_blocked", None)
        if annotated is not None:
            return bool(annotated)
        return obj.store.blocked_users.filter(user_id=obj.customer_id).exists()


class ConversationCreateSerializer(serializers.Serializer):
    store_id = serializers.IntegerField(min_value=1)
    order_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    customer_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )


class StoreConversationCreateSerializer(serializers.Serializer):
    customer_id = serializers.IntegerField(min_value=1)
    order_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )


class ConversationMessageSerializer(serializers.ModelSerializer):
    conversation_id = serializers.IntegerField(read_only=True)
    sender_id = serializers.IntegerField(read_only=True)
    sender_name = serializers.CharField(
        source="sender.full_name",
        read_only=True,
    )
    is_from_customer = serializers.SerializerMethodField()

    class Meta:
        model = ConversationMessage
        fields = [
            "id",
            "conversation_id",
            "sender_id",
            "sender_name",
            "is_from_customer",
            "body",
            "message_type",
            "is_read",
            "created_at",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_is_from_customer(self, obj):
        return obj.sender_id == obj.conversation.customer_id


class ConversationMessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=4000)

    def validate_body(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("نص الرسالة مطلوب.")
        return cleaned


class ConversationReadResponseSerializer(serializers.Serializer):
    updated_count = serializers.IntegerField()
