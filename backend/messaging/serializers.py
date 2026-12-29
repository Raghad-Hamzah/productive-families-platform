from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from config.uploads import validate_image_file

from .models import Conversation, ConversationMessage


class ConversationLastMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sender_id = serializers.IntegerField()
    body = serializers.CharField(allow_blank=True)
    image = serializers.URLField(allow_null=True, required=False)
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
        image_url = None
        if msg.image:
            request = self.context.get("request")
            image_url = (
                request.build_absolute_uri(msg.image.url)
                if request is not None
                else msg.image.url
            )
        return {
            "id": msg.id,
            "sender_id": msg.sender_id,
            "body": msg.body,
            "image": image_url,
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
    image = serializers.SerializerMethodField()

    class Meta:
        model = ConversationMessage
        fields = [
            "id",
            "conversation_id",
            "sender_id",
            "sender_name",
            "is_from_customer",
            "body",
            "image",
            "message_type",
            "is_read",
            "created_at",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_is_from_customer(self, obj):
        return obj.sender_id == obj.conversation.customer_id

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_image(self, obj):
        if not obj.image:
            return None
        request = self.context.get("request")
        if request is not None:
            return request.build_absolute_uri(obj.image.url)
        return obj.image.url


class ConversationMessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(
        max_length=4000,
        required=False,
        allow_blank=True,
        default="",
    )
    image = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )

    def validate(self, attrs):
        cleaned_body = (attrs.get("body") or "").strip()
        image_file = attrs.get("image")
        if not cleaned_body and image_file is None:
            raise serializers.ValidationError(
                "يجب كتابة نص الرسالة أو إرفاق صورة."
            )
        attrs["body"] = cleaned_body
        return attrs


class ConversationOrderItemSummarySerializer(serializers.Serializer):
    order_id = serializers.IntegerField()
    status = serializers.CharField()
    product_id = serializers.IntegerField(allow_null=True)
    product_name = serializers.CharField()
    product_image = serializers.URLField(allow_null=True)
    quantity = serializers.IntegerField()
    unit_price = serializers.CharField()
    subtotal = serializers.CharField()


class ConversationOrderSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    order_id = serializers.IntegerField()
    order_number = serializers.CharField()
    status = serializers.CharField()
    currency = serializers.CharField()
    total_amount = serializers.CharField()
    product_name = serializers.CharField(allow_null=True)
    product_image = serializers.URLField(allow_null=True)
    items = ConversationOrderItemSummarySerializer(many=True)
    created_at = serializers.DateTimeField()


class ConversationOrderListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    results = ConversationOrderSummarySerializer(many=True)


class ConversationReadResponseSerializer(serializers.Serializer):
    updated_count = serializers.IntegerField()
