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
