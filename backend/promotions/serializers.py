import re
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.serializers import _reject_forbidden_fields
from catalog.models import Product
from catalog.permissions import get_public_products_queryset_filter
from catalog.serializers import ProductSerializer, _build_media_url
from catalog.thumbnails import sanitize_product_image
from config.exceptions import ConflictError
from config.uploads import validate_image_file
from stores.models import VerificationDocument

from .models import CampaignProduct, Offer, SeasonalCampaign

HEX_COLOR_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")
FORBIDDEN_OFFER_UPDATE_FIELDS = {
    "product",
    "product_id",
    "store",
    "store_id",
}
FORBIDDEN_CAMPAIGN_FIELDS = {"created_by", "created_by_id"}


def _validate_hex_color(value):
    cleaned = (value or "").strip()
    if not HEX_COLOR_PATTERN.match(cleaned):
        raise serializers.ValidationError(
            "يجب أن يكون اللون بصيغة Hex سداسية صحيحة مثل #A1B2C3."
        )
    return cleaned.upper()


def _validate_offer_business_rules(product, attrs, instance=None):
    original_price = attrs.get(
        "original_price",
        instance.original_price if instance is not None else product.price,
    )
    discount_price = attrs.get(
        "discount_price",
        instance.discount_price if instance is not None else None,
    )
    currency = attrs.get(
        "currency",
        instance.currency if instance is not None else product.currency,
    )
    starts_at = attrs.get(
        "starts_at",
        instance.starts_at if instance is not None else None,
    )
    ends_at = attrs.get(
        "ends_at",
        instance.ends_at if instance is not None else None,
    )
    status_value = attrs.get(
        "status",
        instance.status if instance is not None else Offer.Status.DRAFT,
    )

    if "quantity_limit" in attrs:
        quantity_limit = attrs["quantity_limit"]
    elif instance is not None:
        quantity_limit = instance.quantity_limit
    else:
        quantity_limit = None

    if "remaining_quantity" in attrs:
        remaining_quantity = attrs["remaining_quantity"]
    elif instance is not None:
        if "quantity_limit" in attrs:
            if quantity_limit is None:
                remaining_quantity = None
            elif instance.remaining_quantity is None:
                remaining_quantity = quantity_limit
            else:
                remaining_quantity = instance.remaining_quantity
        else:
            remaining_quantity = instance.remaining_quantity
    else:
        remaining_quantity = quantity_limit

    if original_price is None or original_price <= Decimal("0.00"):
        raise serializers.ValidationError(
            {"original_price": "السعر الأصلي يجب أن يكون أكبر من صفر."}
        )
    if discount_price is None or discount_price <= Decimal("0.00"):
        raise serializers.ValidationError(
            {"discount_price": "سعر العرض يجب أن يكون أكبر من صفر."}
        )
    if discount_price >= original_price:
        raise serializers.ValidationError(
            {"discount_price": "سعر العرض يجب أن يكون أقل من السعر الأصلي."}
        )

    if currency != product.currency:
        raise serializers.ValidationError(
            {"currency": "عملة العرض يجب أن تطابق عملة المنتج."}
        )

    if starts_at is None or ends_at is None or starts_at >= ends_at:
        raise serializers.ValidationError(
            {"ends_at": "تاريخ نهاية العرض يجب أن يكون بعد تاريخ بدايته."}
        )

    if quantity_limit is not None and quantity_limit < 1:
        raise serializers.ValidationError(
            {"quantity_limit": "الحد الأقصى للكمية يجب أن يكون 1 على الأقل."}
        )
    if remaining_quantity is not None and quantity_limit is None:
        raise serializers.ValidationError(
            {
                "remaining_quantity": (
                    "لا يمكن تحديد الكمية المتبقية بدون تحديد الحد الأقصى للكمية."
                )
            }
        )
    if (
        remaining_quantity is not None
        and quantity_limit is not None
        and remaining_quantity > quantity_limit
    ):
        raise serializers.ValidationError(
            {
                "remaining_quantity": (
                    "الكمية المتبقية لا يمكن أن تتجاوز الحد الأقصى لكمية العرض."
                )
            }
        )

    if status_value == Offer.Status.ACTIVE:
        overlapping = Offer.objects.filter(
            product=product,
            status=Offer.Status.ACTIVE,
            starts_at__lt=ends_at,
            ends_at__gt=starts_at,
        )
        if instance is not None:
            overlapping = overlapping.exclude(pk=instance.pk)
        if overlapping.exists():
            raise ConflictError(
                "يوجد عرض فعّال متداخل زمنياً لهذا المنتج بالفعل."
            )

    attrs["original_price"] = original_price
    attrs["currency"] = currency
    attrs["quantity_limit"] = quantity_limit
    attrs["remaining_quantity"] = remaining_quantity


class OfferSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_image = serializers.SerializerMethodField()
    store_id = serializers.IntegerField(
        source="product.store_id",
        read_only=True,
    )
    store_name = serializers.CharField(
        source="product.store.name",
        read_only=True,
    )
    store_governorate_id = serializers.IntegerField(
        source="product.store.district.governorate_id",
        read_only=True,
    )
    store_governorate_name = serializers.CharField(
        source="product.store.district.governorate.name",
        read_only=True,
    )
    store_district_id = serializers.IntegerField(
        source="product.store.district_id",
        read_only=True,
    )
    store_district_name = serializers.CharField(
        source="product.store.district.name",
        read_only=True,
    )
    store_is_verified = serializers.SerializerMethodField()
    category_id = serializers.IntegerField(
        source="product.category_id",
        read_only=True,
    )
    category_name = serializers.CharField(
        source="product.category.name",
        read_only=True,
    )

    class Meta:
        model = Offer
        fields = [
            "id",
            "product_id",
            "title",
            "description",
            "original_price",
            "discount_price",
            "currency",
            "quantity_limit",
            "remaining_quantity",
            "starts_at",
            "ends_at",
            "status",
            "product_name",
            "product_image",
            "store_id",
            "store_name",
            "store_governorate_id",
            "store_governorate_name",
            "store_district_id",
            "store_district_name",
            "store_is_verified",
            "category_id",
            "category_name",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_product_image(self, obj):
        images = list(obj.product.images.all())
        primary = next((item for item in images if item.is_primary), None)
        chosen = primary or (images[0] if images else None)
        if chosen is None:
            return None
        return _build_media_url(self.context.get("request"), chosen.image)

    @extend_schema_field(serializers.BooleanField())
    def get_store_is_verified(self, obj):
        return any(
            doc.status == VerificationDocument.Status.APPROVED
            for doc in obj.product.store.verification_documents.all()
        )


class OfferCreateSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    title = serializers.CharField(max_length=255)
    description = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )
    original_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
    )
    discount_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
    )
    currency = serializers.ChoiceField(
        choices=Offer.Currency.choices,
        required=False,
    )
    quantity_limit = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    remaining_quantity = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
    )
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    status = serializers.ChoiceField(
        choices=Offer.Status.choices,
        required=False,
        default=Offer.Status.DRAFT,
    )

    def validate_title(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("عنوان العرض مطلوب.")
        return cleaned

    def validate(self, attrs):
        product = self.context["product"]
        _validate_offer_business_rules(product, attrs, instance=None)
        return attrs

    def create(self, validated_data):
        product = self.context["product"]
        try:
            return Offer.objects.create(
                product=product,
                title=validated_data["title"],
                description=validated_data.get("description", ""),
                original_price=validated_data["original_price"],
                discount_price=validated_data["discount_price"],
                currency=validated_data["currency"],
                quantity_limit=validated_data.get("quantity_limit"),
                remaining_quantity=validated_data.get("remaining_quantity"),
                starts_at=validated_data["starts_at"],
                ends_at=validated_data["ends_at"],
                status=validated_data.get("status", Offer.Status.DRAFT),
            )
        except IntegrityError as exc:
            raise ConflictError("تعذر حفظ العرض بسبب تعارض في القيود.") from exc


class OfferUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    original_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
    )
    discount_price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
    )
    currency = serializers.ChoiceField(
        choices=Offer.Currency.choices,
        required=False,
    )
    quantity_limit = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )
    remaining_quantity = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
    )
    starts_at = serializers.DateTimeField(required=False)
    ends_at = serializers.DateTimeField(required=False)
    status = serializers.ChoiceField(
        choices=Offer.Status.choices,
        required=False,
    )

    def validate_title(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("عنوان العرض لا يمكن أن يكون فارغاً.")
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_OFFER_UPDATE_FIELDS)
        instance = self.instance
        _validate_offer_business_rules(
            instance.product,
            attrs,
            instance=instance,
        )
        return attrs

    def update(self, instance, validated_data):
        for field in (
            "title",
            "description",
            "original_price",
            "discount_price",
            "currency",
            "quantity_limit",
            "remaining_quantity",
            "starts_at",
            "ends_at",
            "status",
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
        try:
            instance.save()
        except IntegrityError as exc:
            raise ConflictError("تعذر تحديث العرض بسبب تعارض في القيود.") from exc
        return instance


class SeasonalCampaignSerializer(serializers.ModelSerializer):
    home_banner_image = serializers.SerializerMethodField()
    page_banner_image = serializers.SerializerMethodField()
    created_by_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = SeasonalCampaign
        fields = [
            "id",
            "name",
            "home_banner_image",
            "page_banner_image",
            "description",
            "primary_color",
            "secondary_color",
            "card_color",
            "text_color",
            "starts_at",
            "ends_at",
            "status",
            "created_by_id",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_home_banner_image(self, obj):
        return _build_media_url(
            self.context.get("request"),
            obj.home_banner_image,
        )

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_page_banner_image(self, obj):
        return _build_media_url(
            self.context.get("request"),
            obj.page_banner_image,
        )


class SeasonalCampaignDetailSerializer(SeasonalCampaignSerializer):
    products = serializers.SerializerMethodField()

    class Meta(SeasonalCampaignSerializer.Meta):
        fields = SeasonalCampaignSerializer.Meta.fields + ["products"]

    @extend_schema_field(ProductSerializer(many=True))
    def get_products(self, obj):
        queryset = (
            Product.objects.filter(
                get_public_products_queryset_filter(),
                campaign_memberships__campaign=obj,
            )
            .select_related("store__district__governorate", "category")
            .prefetch_related("images")
            .order_by("-campaign_memberships__created_at", "-id")
        )
        return ProductSerializer(
            queryset,
            many=True,
            context=self.context,
        ).data


class SeasonalCampaignWriteSerializer(serializers.ModelSerializer):
    home_banner_image = serializers.ImageField(
        required=False,
        allow_null=True,
    )
    page_banner_image = serializers.ImageField(required=False)

    class Meta:
        model = SeasonalCampaign
        validators = []
        fields = [
            "name",
            "home_banner_image",
            "page_banner_image",
            "description",
            "primary_color",
            "secondary_color",
            "card_color",
            "text_color",
            "starts_at",
            "ends_at",
            "status",
        ]
        extra_kwargs = {
            "description": {"required": False, "allow_blank": True},
            "status": {"required": False, "validators": []},
        }

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("اسم الحملة مطلوب.")
        return cleaned

    def validate_home_banner_image(self, value):
        if value is None:
            return None
        return validate_image_file(value)

    def validate_page_banner_image(self, value):
        return validate_image_file(value)

    def validate_primary_color(self, value):
        return _validate_hex_color(value)

    def validate_secondary_color(self, value):
        return _validate_hex_color(value)

    def validate_card_color(self, value):
        return _validate_hex_color(value)

    def validate_text_color(self, value):
        return _validate_hex_color(value)

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_CAMPAIGN_FIELDS)

        if self.instance is None:
            if not attrs.get("page_banner_image"):
                raise serializers.ValidationError(
                    {"page_banner_image": "صورة بانر صفحة الحملة مطلوبة."}
                )

        starts_at = attrs.get(
            "starts_at",
            self.instance.starts_at if self.instance is not None else None,
        )
        ends_at = attrs.get(
            "ends_at",
            self.instance.ends_at if self.instance is not None else None,
        )
        if starts_at is None or ends_at is None or starts_at >= ends_at:
            raise serializers.ValidationError(
                {"ends_at": "تاريخ نهاية الحملة يجب أن يكون بعد تاريخ بدايتها."}
            )

        status_value = attrs.get(
            "status",
            self.instance.status
            if self.instance is not None
            else SeasonalCampaign.Status.DRAFT,
        )
        if status_value == SeasonalCampaign.Status.ACTIVE:
            active_qs = SeasonalCampaign.objects.filter(
                status=SeasonalCampaign.Status.ACTIVE
            )
            if self.instance is not None:
                active_qs = active_qs.exclude(pk=self.instance.pk)
            if active_qs.exists():
                raise ConflictError(
                    "توجد حملة مناسبات خاصة ومواسم فعالة حالياً بالفعل؛ يُسمح بحملة فعالة واحدة فقط."
                )

        return attrs

    def create(self, validated_data):
        if validated_data.get("home_banner_image"):
            validated_data["home_banner_image"] = sanitize_product_image(
                validated_data["home_banner_image"]
            )
        validated_data["page_banner_image"] = sanitize_product_image(
            validated_data["page_banner_image"]
        )
        try:
            with transaction.atomic():
                return SeasonalCampaign.objects.create(**validated_data)
        except IntegrityError as exc:
            raise ConflictError(
                "توجد حملة مناسبات خاصة ومواسم فعالة حالياً أو تعارضت بيانات الحملة."
            ) from exc

    def update(self, instance, validated_data):
        if validated_data.get("home_banner_image"):
            validated_data["home_banner_image"] = sanitize_product_image(
                validated_data["home_banner_image"]
            )
        if validated_data.get("page_banner_image"):
            validated_data["page_banner_image"] = sanitize_product_image(
                validated_data["page_banner_image"]
            )

        for field, value in validated_data.items():
            setattr(instance, field, value)

        try:
            with transaction.atomic():
                instance.save()
        except IntegrityError as exc:
            raise ConflictError(
                "توجد حملة مناسبات خاصة ومواسم فعالة حالياً أو تعارضت بيانات الحملة."
            ) from exc
        return instance


class CampaignProductSerializer(serializers.ModelSerializer):
    campaign_id = serializers.IntegerField(read_only=True)
    product_id = serializers.IntegerField(read_only=True)
    added_by_id = serializers.IntegerField(read_only=True)
    product = ProductSerializer(read_only=True)

    class Meta:
        model = CampaignProduct
        fields = [
            "id",
            "campaign_id",
            "product_id",
            "added_by_id",
            "product",
            "created_at",
        ]


class CampaignProductAddSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
