import json
import os
from decimal import Decimal

from django.http import QueryDict
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from catalog.models import Product
from catalog.serializers import ProductSerializer
from config.uploads import validate_image_file

from .services import resolve_target_location


MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_AUDIO_EXTENSIONS = {
    ".webm",
    ".ogg",
    ".oga",
    ".opus",
    ".mp3",
    ".mpeg",
    ".mp4",
    ".m4a",
    ".wav",
    ".aac",
    ".flac",
}


class CoordinatorTranscribeRequestSerializer(serializers.Serializer):
    audio = serializers.FileField(required=True)

    def validate_audio(self, uploaded_file):
        if uploaded_file.size <= 0:
            raise serializers.ValidationError("الملف الصوتي فارغ.")
        if uploaded_file.size > MAX_AUDIO_UPLOAD_BYTES:
            raise serializers.ValidationError(
                "حجم الملف الصوتي يجب ألا يتجاوز 10 ميجابايت."
            )

        ext = os.path.splitext(getattr(uploaded_file, "name", "") or "")[1].lower()
        content_type = (
            getattr(uploaded_file, "content_type", "") or ""
        ).lower()
        is_allowed_mime = (
            content_type.startswith("audio/")
            or content_type == "video/webm"
        )
        if ext and ext not in ALLOWED_AUDIO_EXTENSIONS and not is_allowed_mime:
            raise serializers.ValidationError(
                "صيغة الملف الصوتي غير مدعومة."
            )
        return uploaded_file


class CoordinatorTranscribeResponseSerializer(serializers.Serializer):
    text = serializers.CharField(allow_blank=True)
    source = serializers.CharField()


class CoordinatorSpeakRequestSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=4000)
    voice = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        allow_null=True,
        default=None,
    )

    def validate_text(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError(
                "النص مطلوب لتحويله إلى صوت ولا يمكن أن يكون فارغاً."
            )
        return cleaned

    def validate_voice(self, value):
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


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


class CoordinatorCurrentPlanItemSerializer(serializers.Serializer):
    slot_key = serializers.CharField(max_length=100)
    product_id = serializers.IntegerField(min_value=1)
    category_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )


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
    locked_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )
    current_plan_items = CoordinatorCurrentPlanItemSerializer(
        many=True,
        required=False,
        default=list,
    )
    single_store_preferred = serializers.BooleanField(
        required=False,
        default=False,
    )
    price_mode = serializers.ChoiceField(
        choices=["balanced", "cheaper", "premium"],
        required=False,
        allow_null=True,
        default="balanced",
    )
    guest_count = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    visually_matched_product_ids = serializers.ListField(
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
        attrs["locked_product_ids"] = list(
            dict.fromkeys(attrs.get("locked_product_ids") or [])
        )
        attrs["current_plan_items"] = [
            {
                "slot_key": item["slot_key"].strip(),
                "product_id": item["product_id"],
                "category_id": item.get("category_id"),
            }
            for item in (attrs.get("current_plan_items") or [])
        ]
        attrs["price_mode"] = attrs.get("price_mode") or "balanced"
        return attrs


class CoordinatorChatRequestSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    message = serializers.CharField(
        max_length=4000,
        required=False,
        allow_blank=True,
        default="",
    )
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
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )
    locked_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )
    guest_count = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    visually_matched_product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )
    voice_mode = serializers.JSONField(
        required=False,
        allow_null=True,
        default=None,
    )
    image = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )

    def validate_voice_mode(self, value):
        if value is None or isinstance(value, bool):
            return value
        if isinstance(value, str):
            cleaned = value.strip()
            if not cleaned:
                return None
            lowered = cleaned.lower()
            if lowered == "true":
                return True
            if lowered == "false":
                return False
            if len(cleaned) > 32:
                raise serializers.ValidationError(
                    "قيمة voice_mode طويلة جداً."
                )
            return cleaned
        raise serializers.ValidationError("قيمة voice_mode غير صالحة.")

    def to_internal_value(self, data):
        if isinstance(data, QueryDict):
            normalized = {key: data.get(key) for key in data.keys()}
        elif isinstance(data, dict):
            normalized = dict(data)
        else:
            return super().to_internal_value(data)

        json_fields = {
            "history": [],
            "context": None,
            "excluded_product_ids": [],
            "locked_product_ids": [],
        }
        for field_name, empty_default in json_fields.items():
            raw_val = normalized.get(field_name)
            if isinstance(raw_val, str):
                stripped = raw_val.strip()
                if not stripped:
                    normalized[field_name] = empty_default
                else:
                    try:
                        normalized[field_name] = json.loads(stripped)
                    except ValueError as exc:
                        raise serializers.ValidationError(
                            {field_name: "تنسيق JSON المرسل غير صالح."}
                        ) from exc

        for nullable_scalar in (
            "session_id",
            "currency",
            "governorate_id",
            "district_id",
            "guest_count",
            "voice_mode",
            "image",
        ):
            if normalized.get(nullable_scalar) in ("", "null"):
                normalized[nullable_scalar] = None

        return super().to_internal_value(normalized)

    def validate_history(self, value):
        if len(value) > 20:
            raise serializers.ValidationError(
                "الحد الأقصى لسجل المحادثة المرسَل هو 20 رسالة."
            )
        return value

    def validate(self, attrs):
        cleaned_message = (attrs.get("message") or "").strip()
        uploaded_image = attrs.get("image")
        if not cleaned_message and uploaded_image is None:
            raise serializers.ValidationError(
                {"message": "الرسالة مطلوبة ولا يمكن أن تكون فارغة."}
            )
        attrs["message"] = (
            cleaned_message
            or "أرفقت صورة للبحث عن منتجات مناسبة أو مشابهة."
        )

        context_data = dict(attrs.get("context") or {})
        if context_data.get("currency") is None and attrs.get("currency"):
            context_data["currency"] = (attrs["currency"] or "").strip() or None
        if (
            context_data.get("governorate_id") is None
            and attrs.get("governorate_id") is not None
        ):
            context_data["governorate_id"] = attrs["governorate_id"]
        if (
            context_data.get("district_id") is None
            and attrs.get("district_id") is not None
        ):
            context_data["district_id"] = attrs["district_id"]
        if (
            context_data.get("guest_count") is None
            and attrs.get("guest_count") is not None
        ):
            context_data["guest_count"] = attrs["guest_count"]
        for key in ("excluded_product_ids", "locked_product_ids"):
            if attrs.get(key):
                merged = list(context_data.get(key) or [])
                merged.extend(attrs[key])
                context_data[key] = list(dict.fromkeys(merged))
        context_data.setdefault("preferences", [])
        context_data.setdefault("excluded_product_ids", [])
        context_data.setdefault("locked_product_ids", [])
        context_data.setdefault("current_plan_items", [])
        context_data.setdefault("single_store_preferred", False)
        context_data.setdefault("price_mode", "balanced")
        context_data.setdefault("guest_count", None)
        context_data.setdefault("visually_matched_product_ids", [])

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
    locked_product_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        default=list,
    )
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        default=list,
    )
    single_store_preferred = serializers.BooleanField(
        allow_null=True,
        required=False,
        default=None,
    )
    price_mode = serializers.ChoiceField(
        choices=["balanced", "cheaper", "premium"],
        allow_null=True,
        required=False,
        default=None,
    )
    guest_count = serializers.IntegerField(
        allow_null=True,
        required=False,
        default=None,
    )


class CoordinatorChatResponseSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(allow_null=True)
    action = serializers.ChoiceField(choices=["chat", "plan"])
    reply = serializers.CharField()
    extracted_context = CoordinatorChatExtractedContextSerializer()
    suggested_replies = serializers.ListField(child=serializers.CharField())
    budget_options = serializers.JSONField(
        allow_null=True,
        required=False,
        default=None,
    )
    guest_count = serializers.IntegerField(
        allow_null=True,
        required=False,
        default=None,
    )
    similar_products = serializers.ListField(
        child=serializers.JSONField(),
        required=False,
        default=list,
    )
    image_match_mode = serializers.CharField(
        required=False,
        default="none",
    )
    plan = CoordinatorPlanResponseSerializer(allow_null=True)
    source = serializers.ChoiceField(choices=["gemini", "fallback"])


class CoordinatorSessionSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    title = serializers.CharField()
    occasion = serializers.SerializerMethodField()
    budget = serializers.SerializerMethodField()
    currency = serializers.SerializerMethodField()
    messages_count = serializers.IntegerField()
    last_message_preview = serializers.SerializerMethodField()
    updated_at = serializers.DateTimeField()

    def _ctx(self, obj):
        return obj.context if isinstance(obj.context, dict) else {}

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_occasion(self, obj):
        return self._ctx(obj).get("occasion")

    @extend_schema_field(
        serializers.DecimalField(
            max_digits=12,
            decimal_places=2,
            allow_null=True,
        )
    )
    def get_budget(self, obj):
        return self._ctx(obj).get("budget")

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_currency(self, obj):
        return self._ctx(obj).get("currency")

    @extend_schema_field(serializers.CharField())
    def get_last_message_preview(self, obj):
        raw = getattr(obj, "_last_message_preview", None)
        if raw is None and hasattr(obj, "messages"):
            raw = (
                obj.messages.order_by("-created_at", "-id")
                .values_list("message", flat=True)
                .first()
            )
        cleaned = " ".join(str(raw or "").split())
        if len(cleaned) > 120:
            return f"{cleaned[:117]}..."
        return cleaned


class CoordinatorSessionMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sender_type = serializers.CharField()
    message = serializers.CharField()
    message_type = serializers.CharField()
    metadata = serializers.JSONField(allow_null=True)
    plan = CoordinatorPlanResponseSerializer(allow_null=True)
    created_at = serializers.DateTimeField()


class CoordinatorSessionDetailSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    title = serializers.CharField()
    context = serializers.JSONField(allow_null=True)
    suggested_replies = serializers.ListField(
        child=serializers.CharField(),
        default=list,
    )
    locked_product_ids = serializers.ListField(
        child=serializers.IntegerField(),
        default=list,
    )
    excluded_product_ids = serializers.ListField(
        child=serializers.IntegerField(),
        default=list,
    )
    messages = CoordinatorSessionMessageSerializer(many=True)
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()
