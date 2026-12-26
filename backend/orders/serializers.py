import json

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from config.uploads import validate_image_file

from .models import Order, OrderItem


class CartItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    store_username = serializers.CharField(allow_null=True)
    currency = serializers.CharField()
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    original_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    discount_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        allow_null=True,
    )
    has_active_offer = serializers.BooleanField()
    active_offer_id = serializers.IntegerField(allow_null=True)
    quantity = serializers.IntegerField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2)
    available_quantity = serializers.IntegerField()
    payment_options = serializers.CharField()
    payment_options_supported = serializers.ListField(
        child=serializers.CharField()
    )
    primary_image = serializers.URLField(allow_null=True)
    is_available = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()


class CartGroupSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    store_username = serializers.CharField(allow_null=True)
    currency = serializers.CharField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2)
    payment_options_supported = serializers.ListField(
        child=serializers.CharField()
    )
    items = CartItemSerializer(many=True)


class CartResponseSerializer(serializers.Serializer):
    items = CartItemSerializer(many=True)
    total_items_count = serializers.IntegerField()
    groups = CartGroupSerializer(many=True)


class CartSyncResponseSerializer(CartResponseSerializer):
    synced_count = serializers.IntegerField()
    skipped_items = serializers.ListField(
        child=serializers.DictField(),
        required=False,
    )


class CartItemAddSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, default=1)


class CartItemUpdateSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=0)


class CartSyncItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1)


class CartSyncSerializer(serializers.Serializer):
    items = CartSyncItemSerializer(many=True)


class DeliveryAddressSerializer(serializers.Serializer):
    recipient_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=30)
    governorate_id = serializers.IntegerField(min_value=1)
    district_id = serializers.IntegerField(min_value=1)
    address_line = serializers.CharField(max_length=500)
    additional_details = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        default="",
    )

    def validate_recipient_name(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("اسم المستلم مطلوب.")
        return cleaned

    def validate_phone(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("رقم الهاتف مطلوب.")
        return cleaned

    def validate_address_line(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("تفاصيل العنوان مطلوبة.")
        return cleaned


@extend_schema_field(DeliveryAddressSerializer)
class DeliveryAddressJSONField(serializers.Field):
    """Accept delivery_address as either a JSON object dict or a JSON-encoded string."""

    def to_internal_value(self, data):
        if isinstance(data, str):
            try:
                parsed = json.loads(data)
            except (TypeError, ValueError) as exc:
                raise serializers.ValidationError(
                    "صيغة عنوان التوصيل غير صالحة (يجب أن تكون كائن JSON)."
                ) from exc
        else:
            parsed = data

        if not isinstance(parsed, dict):
            raise serializers.ValidationError(
                "عنوان التوصيل يجب أن يكون كائناً يحتوي على الحقول المطلوبة."
            )
        nested = DeliveryAddressSerializer(data=parsed)
        nested.is_valid(raise_exception=True)
        return nested.validated_data

    def to_representation(self, value):
        return value


class BaseOrderCreateSerializer(serializers.Serializer):
    delivery_address = DeliveryAddressJSONField()
    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices,
    )
    payment_reference = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        default="",
    )
    payment_receipt = serializers.ImageField(
        required=False,
        allow_null=True,
    )
    customer_note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate_payment_receipt(self, value):
        if value is not None:
            validate_image_file(value)
        return value


class OrderCheckoutSerializer(BaseOrderCreateSerializer):
    store_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    currency = serializers.ChoiceField(
        choices=Order.Currency.choices,
        required=False,
        allow_null=True,
    )


class DirectOrderSerializer(BaseOrderCreateSerializer):
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, default=1)


class OrderItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True, allow_null=True)
    offer_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product_id",
            "offer_id",
            "product_name_snapshot",
            "unit_price",
            "currency",
            "quantity",
            "subtotal",
            "created_at",
        ]


class OrderSerializer(serializers.ModelSerializer):
    customer_id = serializers.IntegerField(read_only=True)
    customer_name = serializers.CharField(
        source="customer.full_name",
        read_only=True,
    )
    customer_email = serializers.EmailField(
        source="customer.email",
        read_only=True,
    )
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(
        source="store.name",
        read_only=True,
    )
    store_username = serializers.CharField(
        source="store.username",
        read_only=True,
        allow_null=True,
    )
    payment_receipt = serializers.SerializerMethodField()
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "customer_id",
            "customer_name",
            "customer_email",
            "store_id",
            "store_name",
            "store_username",
            "status",
            "payment_method",
            "payment_reference",
            "payment_receipt",
            "total_amount",
            "currency",
            "delivery_address",
            "customer_note",
            "merchant_note",
            "items",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(OpenApiTypes.URI)
    def get_payment_receipt(self, obj):
        if not obj.payment_receipt:
            return None
        url = obj.payment_receipt.url
        request = self.context.get("request")
        if request is not None:
            return request.build_absolute_uri(url)
        return url


class OrderCheckoutResponseSerializer(serializers.Serializer):
    orders = OrderSerializer(many=True)
    orders_count = serializers.IntegerField()


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[
            (Order.Status.ACCEPTED, "Accepted"),
            (Order.Status.REJECTED, "Rejected"),
            (Order.Status.PREPARING, "Preparing"),
            (Order.Status.READY, "Ready"),
            (Order.Status.COMPLETED, "Completed"),
        ]
    )
    merchant_note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        if (
            attrs["status"] == Order.Status.REJECTED
            and not (attrs.get("merchant_note") or "").strip()
        ):
            raise serializers.ValidationError(
                {"merchant_note": "يرجى ذكر سبب رفض الطلب في ملاحظة التاجر."}
            )
        return attrs
