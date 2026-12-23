from decimal import Decimal

from rest_framework import serializers

from catalog.models import Product
from catalog.serializers import ProductSerializer

from .services import resolve_target_location


class CoordinatorPlanRequestSerializer(serializers.Serializer):
    occasion = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=120,
    )
    message = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=4000,
    )
    budget = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
    )
    currency = serializers.ChoiceField(choices=Product.Currency.choices)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    district_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    preferences = serializers.ListField(
        child=serializers.CharField(max_length=120, allow_blank=True),
        required=False,
        default=list,
    )
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )

    def validate(self, attrs):
        occasion = (attrs.get("occasion") or "").strip()
        message = (attrs.get("message") or "").strip()
        if not occasion and not message:
            raise serializers.ValidationError(
                {
                    "occasion": (
                        "يرجى تحديد المناسبة أو كتابة وصف للمناسبة المطلوبة."
                    )
                }
            )

        attrs["occasion"] = occasion
        attrs["message"] = message
        attrs["preferences"] = [
            item.strip()
            for item in (attrs.get("preferences") or [])
            if item and item.strip()
        ]
        attrs["excluded_product_ids"] = list(
            dict.fromkeys(attrs.get("excluded_product_ids") or [])
        )

        request = self.context.get("request")
        target_location, resolved_gov_id, resolved_dist_id = (
            resolve_target_location(
                governorate_id=attrs.get("governorate_id"),
                district_id=attrs.get("district_id"),
                user=getattr(request, "user", None),
            )
        )
        attrs["target_location"] = target_location
        attrs["resolved_governorate_id"] = resolved_gov_id
        attrs["resolved_district_id"] = resolved_dist_id
        return attrs


class CoordinatorSwapRequestSerializer(serializers.Serializer):
    slot_key = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
        max_length=100,
    )
    target_product_id = serializers.IntegerField(min_value=1)
    category_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    remaining_budget = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
    )
    currency = serializers.ChoiceField(choices=Product.Currency.choices)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    district_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    preferences = serializers.ListField(
        child=serializers.CharField(max_length=120, allow_blank=True),
        required=False,
        default=list,
    )
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )

    def validate(self, attrs):
        slot_key = (attrs.get("slot_key") or "").strip()
        attrs["slot_key"] = slot_key

        target_product_id = attrs["target_product_id"]
        excluded = list(attrs.get("excluded_product_ids") or [])
        if target_product_id not in excluded:
            excluded.append(target_product_id)
        attrs["excluded_product_ids"] = list(dict.fromkeys(excluded))

        if attrs.get("category_id") is None:
            inferred_cat_id = (
                Product.objects.filter(pk=target_product_id)
                .values_list("category_id", flat=True)
                .first()
            )
            attrs["category_id"] = inferred_cat_id

        attrs["preferences"] = [
            item.strip()
            for item in (attrs.get("preferences") or [])
            if item and item.strip()
        ]

        request = self.context.get("request")
        target_location, resolved_gov_id, resolved_dist_id = (
            resolve_target_location(
                governorate_id=attrs.get("governorate_id"),
                district_id=attrs.get("district_id"),
                user=getattr(request, "user", None),
            )
        )
        attrs["target_location"] = target_location
        attrs["resolved_governorate_id"] = resolved_gov_id
        attrs["resolved_district_id"] = resolved_dist_id
        return attrs


class CoordinatorPlanItemSerializer(serializers.Serializer):
    slot_key = serializers.CharField()
    slot_label = serializers.CharField()
    product = ProductSerializer()
    effective_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    original_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    has_active_offer = serializers.BooleanField()
    savings = serializers.DecimalField(max_digits=12, decimal_places=2)
    match_reason = serializers.CharField()
    geo_priority = serializers.ChoiceField(
        choices=["same_district", "same_governorate", "other"]
    )


class CoordinatorUnfilledSlotSerializer(serializers.Serializer):
    slot_key = serializers.CharField()
    slot_label = serializers.CharField()
    reason = serializers.CharField()


class CoordinatorPlanResponseSerializer(serializers.Serializer):
    occasion = serializers.CharField()
    summary = serializers.CharField()
    budget = serializers.DecimalField(max_digits=12, decimal_places=2)
    currency = serializers.ChoiceField(choices=Product.Currency.choices)
    total_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    total_original_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
    )
    total_savings = serializers.DecimalField(max_digits=12, decimal_places=2)
    remaining_budget = serializers.DecimalField(max_digits=12, decimal_places=2)
    within_budget = serializers.BooleanField()
    stores_count = serializers.IntegerField()
    same_district_count = serializers.IntegerField()
    items = CoordinatorPlanItemSerializer(many=True)
    unfilled_slots = CoordinatorUnfilledSlotSerializer(many=True)
    source = serializers.CharField()


class CoordinatorSwapAlternativeSerializer(serializers.Serializer):
    product = ProductSerializer()
    effective_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    original_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    has_active_offer = serializers.BooleanField()
    savings = serializers.DecimalField(max_digits=12, decimal_places=2)
    match_reason = serializers.CharField()
    geo_priority = serializers.ChoiceField(
        choices=["same_district", "same_governorate", "other"]
    )


class CoordinatorSwapResponseSerializer(serializers.Serializer):
    slot_key = serializers.CharField(allow_null=True)
    alternatives = CoordinatorSwapAlternativeSerializer(many=True)
    source = serializers.CharField()


class CoordinatorHealthResponseSerializer(serializers.Serializer):
    healthy = serializers.BooleanField()
    service = serializers.CharField(required=False)
    engine = serializers.CharField(required=False)
    llm_ready = serializers.BooleanField(required=False)
    agent_ready = serializers.BooleanField(required=False)
    provider = serializers.CharField(required=False, allow_null=True)
    model = serializers.CharField(required=False, allow_null=True)


class CoordinatorChatHistoryItemSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=["user", "assistant"])
    content = serializers.CharField(max_length=4000)

    def validate_content(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("محتوى رسالة السجل لا يمكن أن يكون فارغاً.")
        return cleaned


class CoordinatorChatContextSerializer(serializers.Serializer):
    occasion = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
        max_length=120,
    )
    budget = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
        default=None,
    )
    currency = serializers.ChoiceField(
        choices=Product.Currency.choices,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    district_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    clear_location = serializers.BooleanField(required=False, default=False)
    preferences = serializers.ListField(
        child=serializers.CharField(max_length=120, allow_blank=True),
        required=False,
        default=list,
    )
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )

    def validate(self, attrs):
        occasion = (attrs.get("occasion") or "").strip() or None
        currency = (attrs.get("currency") or "").strip() or None
        attrs["occasion"] = occasion
        attrs["currency"] = currency
        attrs["preferences"] = [
            item.strip()
            for item in (attrs.get("preferences") or [])
            if item and item.strip()
        ]
        attrs["excluded_product_ids"] = list(
            dict.fromkeys(attrs.get("excluded_product_ids") or [])
        )
        return attrs


class CoordinatorChatRequestSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=4000)
    history = CoordinatorChatHistoryItemSerializer(
        many=True,
        required=False,
        default=list,
    )
    context = CoordinatorChatContextSerializer(
        required=False,
        allow_null=True,
        default=None,
    )
    clear_location = serializers.BooleanField(required=False, default=False)

    def validate_message(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("الرسالة مطلوبة ولا يمكن أن تكون فارغة.")
        return cleaned

    def validate_history(self, value):
        if len(value) > 20:
            raise serializers.ValidationError(
                "الحد الأقصى لسجل المحادثة المرسَل هو 20 رسالة."
            )
        return value

    def validate(self, attrs):
        context_data = attrs.get("context") or {}
        clear_location = bool(
            attrs.get("clear_location") or context_data.get("clear_location")
        )
        request = self.context.get("request")
        target_location, resolved_gov_id, resolved_dist_id = (
            resolve_target_location(
                governorate_id=context_data.get("governorate_id"),
                district_id=context_data.get("district_id"),
                user=getattr(request, "user", None),
                allow_user_default=not clear_location,
            )
        )
        attrs["context"] = context_data
        attrs["target_location"] = target_location
        attrs["resolved_governorate_id"] = resolved_gov_id
        attrs["resolved_district_id"] = resolved_dist_id
        return attrs


class CoordinatorChatExtractedContextSerializer(serializers.Serializer):
    occasion = serializers.CharField(allow_null=True)
    budget = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        allow_null=True,
    )
    currency = serializers.ChoiceField(
        choices=Product.Currency.choices,
        allow_null=True,
    )
    preferences = serializers.ListField(child=serializers.CharField())
    governorate_name = serializers.CharField(allow_null=True)
    district_name = serializers.CharField(allow_null=True)
    governorate_id = serializers.IntegerField(allow_null=True)
    district_id = serializers.IntegerField(allow_null=True)
    wants_reset_occasion = serializers.BooleanField()


class CoordinatorChatResponseSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["chat", "plan"])
    reply = serializers.CharField()
    extracted_context = CoordinatorChatExtractedContextSerializer()
    plan = CoordinatorPlanResponseSerializer(allow_null=True)
    source = serializers.ChoiceField(choices=["gemini", "fallback"])
