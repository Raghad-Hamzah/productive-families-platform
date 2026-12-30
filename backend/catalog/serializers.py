from decimal import Decimal

from django.db import IntegrityError, transaction
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from accounts.serializers import _reject_forbidden_fields
from config.exceptions import ConflictError
from config.uploads import validate_image_file
from stores.models import Store, StorePaymentAccount, VerificationDocument

from .models import Category, Product, ProductImage
from .permissions import can_manage_store_products
from .thumbnails import generate_product_thumbnail, sanitize_product_image

FORBIDDEN_CATEGORY_FIELDS = {"store", "store_id"}
FORBIDDEN_PRODUCT_FIELDS = {
    "likes_count",
    "is_liked",
    "views_count",
    "rating",
    "campaign",
    "campaign_id",
    "discount_percentage",
}
FORBIDDEN_PRODUCT_IMAGE_FIELDS = {
    "embedding_id",
    "embedding_vector",
    "thumbnail",
    "product",
    "product_id",
}


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = [
            "id",
            "name",
            "description",
            "is_active",
            "created_at",
            "updated_at",
        ]


class CategoryWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["name", "description", "is_active"]
        extra_kwargs = {
            "name": {"validators": []},
            "description": {"required": False, "allow_blank": True},
            "is_active": {"required": False},
        }

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("اسم التصنيف مطلوب.")

        queryset = Category.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise ConflictError(
                {"name": ["يوجد تصنيف مسجل بهذا الاسم مسبقاً."]}
            )
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_CATEGORY_FIELDS)
        return attrs

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except IntegrityError as exc:
            raise ConflictError(
                {"name": ["يوجد تصنيف مسجل بهذا الاسم مسبقاً."]}
            ) from exc

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise ConflictError(
                {"name": ["يوجد تصنيف مسجل بهذا الاسم مسبقاً."]}
            ) from exc


def _resolve_active_category(category_id):
    category = Category.objects.filter(pk=category_id, is_active=True).first()
    if category is None:
        raise serializers.ValidationError(
            {"category_id": "التصنيف المختار غير موجود أو غير فعّال."}
        )
    return category


def _build_media_url(request, file_field):
    if not file_field:
        return None
    url = file_field.url
    if request is not None:
        return request.build_absolute_uri(url)
    return url


def _validate_product_payment_options(store, payment_options):
    if payment_options in {
        Product.PaymentOptions.BANK_TRANSFER,
        Product.PaymentOptions.BOTH,
    } and not StorePaymentAccount.objects.filter(
        store=store,
        is_active=True,
    ).exists():
        raise serializers.ValidationError(
            {
                "payment_options": (
                    "يجب إضافة حساب دفع/تحويل بنكي فعّال للمتجر أولاً قبل تفعيل خيار التحويل للمنتج."
                )
            }
        )


class ProductSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    store_username = serializers.CharField(
        source="store.username",
        read_only=True,
        allow_null=True,
    )
    store_is_verified = serializers.SerializerMethodField()
    store_district_id = serializers.IntegerField(
        source="store.district_id",
        read_only=True,
    )
    store_district_name = serializers.CharField(
        source="store.district.name",
        read_only=True,
    )
    store_governorate_id = serializers.IntegerField(
        source="store.district.governorate_id",
        read_only=True,
    )
    store_governorate_name = serializers.CharField(
        source="store.district.governorate.name",
        read_only=True,
    )
    store_latitude = serializers.DecimalField(
        source="store.latitude",
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )
    store_longitude = serializers.DecimalField(
        source="store.longitude",
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )
    store_show_on_map = serializers.BooleanField(
        source="store.show_on_map",
        read_only=True,
    )
    store_has_map_location = serializers.SerializerMethodField()
    category_id = serializers.IntegerField(read_only=True)
    category_name = serializers.CharField(
        source="category.name",
        read_only=True,
    )
    primary_image = serializers.SerializerMethodField()
    primary_thumbnail = serializers.SerializerMethodField()
    likes_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    can_comment = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "store_id",
            "store_name",
            "store_username",
            "store_is_verified",
            "store_district_id",
            "store_district_name",
            "store_governorate_id",
            "store_governorate_name",
            "store_latitude",
            "store_longitude",
            "store_show_on_map",
            "store_has_map_location",
            "category_id",
            "category_name",
            "name",
            "description",
            "price",
            "currency",
            "quantity",
            "availability_status",
            "payment_options",
            "views_count",
            "likes_count",
            "is_liked",
            "can_comment",
            "is_active",
            "primary_image",
            "primary_thumbnail",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_store_has_map_location(self, obj):
        return bool(
            obj.store.show_on_map
            and obj.store.latitude is not None
            and obj.store.longitude is not None
        )

    @extend_schema_field(serializers.BooleanField())
    def get_store_is_verified(self, obj):
        annotated = getattr(obj, "is_verified_store", None)
        if annotated is not None:
            return bool(annotated)
        return any(
            doc.status == VerificationDocument.Status.APPROVED
            for doc in obj.store.verification_documents.all()
        )

    def _get_primary_image_obj(self, obj):
        for image_obj in obj.images.all():
            if image_obj.is_primary:
                return image_obj
        return None

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_primary_image(self, obj):
        image_obj = self._get_primary_image_obj(obj)
        if image_obj is None:
            return None
        return _build_media_url(self.context.get("request"), image_obj.image)

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_primary_thumbnail(self, obj):
        image_obj = self._get_primary_image_obj(obj)
        if image_obj is None:
            return None
        return _build_media_url(
            self.context.get("request"),
            image_obj.thumbnail,
        )

    @extend_schema_field(serializers.IntegerField())
    def get_likes_count(self, obj):
        annotated = getattr(obj, "_likes_count", None)
        if annotated is not None:
            return int(annotated)
        return obj.likes.count()

    @extend_schema_field(serializers.BooleanField())
    def get_is_liked(self, obj):
        annotated = getattr(obj, "_is_liked", None)
        if annotated is not None:
            return bool(annotated)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            return obj.likes.filter(user_id=user.id).exists()
        return False

    @extend_schema_field(serializers.BooleanField())
    def get_can_comment(self, obj):
        annotated = getattr(obj, "_can_comment", None)
        if annotated is not None:
            return bool(annotated)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        from orders.models import Order, OrderItem
        from stores.models import StoreBlockedUser

        if StoreBlockedUser.objects.filter(
            store_id=obj.store_id,
            user_id=user.id,
        ).exists():
            return False
        return OrderItem.objects.filter(
            product_id=obj.id,
            order__customer_id=user.id,
            order__status=Order.Status.COMPLETED,
        ).exists()


class ProductCreateSerializer(serializers.Serializer):
    store_id = serializers.IntegerField(min_value=1)
    category_id = serializers.IntegerField(min_value=1)
    name = serializers.CharField(max_length=255)
    description = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )
    price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
    )
    currency = serializers.ChoiceField(choices=Product.Currency.choices)
    quantity = serializers.IntegerField(min_value=0)
    availability_status = serializers.ChoiceField(
        choices=Product.AvailabilityStatus.choices,
        required=False,
        default=Product.AvailabilityStatus.DRAFT,
    )
    payment_options = serializers.ChoiceField(
        choices=Product.PaymentOptions.choices,
        required=False,
        default=Product.PaymentOptions.CASH_ON_DELIVERY,
    )
    is_active = serializers.BooleanField(required=False, default=True)

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("اسم المنتج مطلوب.")
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_PRODUCT_FIELDS)

        store = Store.objects.filter(pk=attrs["store_id"]).first()
        if store is None:
            raise serializers.ValidationError(
                {"store_id": "المتجر المحدد غير موجود."}
            )

        request = self.context["request"]
        if not can_manage_store_products(request.user, store):
            raise PermissionDenied(
                "ليس لديك صلاحية إضافة منتجات لهذا المتجر."
            )

        attrs["store"] = store
        attrs["category"] = _resolve_active_category(attrs["category_id"])
        _validate_product_payment_options(
            store,
            attrs.get(
                "payment_options",
                Product.PaymentOptions.CASH_ON_DELIVERY,
            ),
        )
        return attrs

    def create(self, validated_data):
        product = Product.objects.create(
            store=validated_data["store"],
            category=validated_data["category"],
            name=validated_data["name"],
            description=validated_data.get("description", ""),
            price=validated_data["price"],
            currency=validated_data["currency"],
            quantity=validated_data["quantity"],
            availability_status=validated_data.get(
                "availability_status",
                Product.AvailabilityStatus.DRAFT,
            ),
            payment_options=validated_data.get(
                "payment_options",
                Product.PaymentOptions.CASH_ON_DELIVERY,
            ),
            is_active=validated_data.get("is_active", True),
        )
        return (
            Product.objects.select_related(
                "store__district__governorate",
                "category",
            )
            .prefetch_related("images")
            .get(pk=product.pk)
        )


class ProductUpdateSerializer(serializers.Serializer):
    category_id = serializers.IntegerField(min_value=1, required=False)
    name = serializers.CharField(max_length=255, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
    )
    currency = serializers.ChoiceField(
        choices=Product.Currency.choices,
        required=False,
    )
    quantity = serializers.IntegerField(min_value=0, required=False)
    availability_status = serializers.ChoiceField(
        choices=Product.AvailabilityStatus.choices,
        required=False,
    )
    payment_options = serializers.ChoiceField(
        choices=Product.PaymentOptions.choices,
        required=False,
    )
    is_active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError(
                "اسم المنتج لا يمكن أن يكون فارغاً."
            )
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            FORBIDDEN_PRODUCT_FIELDS | {"store", "store_id"},
        )

        if "category_id" in attrs:
            attrs["category"] = _resolve_active_category(attrs["category_id"])

        if "payment_options" in attrs:
            _validate_product_payment_options(
                self.instance.store,
                attrs["payment_options"],
            )

        return attrs

    def update(self, instance, validated_data):
        if "category" in validated_data:
            instance.category = validated_data["category"]

        for field in (
            "name",
            "description",
            "price",
            "currency",
            "quantity",
            "availability_status",
            "payment_options",
            "is_active",
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])

        instance.save()
        return (
            Product.objects.select_related(
                "store__district__governorate",
                "category",
            )
            .prefetch_related("images")
            .get(pk=instance.pk)
        )


class ProductAdminModerationSerializer(serializers.Serializer):
    availability_status = serializers.ChoiceField(
        choices=[
            Product.AvailabilityStatus.ARCHIVED,
            Product.AvailabilityStatus.DRAFT,
            Product.AvailabilityStatus.OUT_OF_STOCK,
            Product.AvailabilityStatus.ACTIVE,
        ],
        required=False,
    )
    is_active = serializers.BooleanField(required=False)
    reason = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        allowed_keys = {"availability_status", "is_active", "reason"}
        extra_keys = set(self.initial_data.keys()) - allowed_keys
        if extra_keys:
            raise serializers.ValidationError(
                {
                    key: ["المشرف لا يعدل بيانات المنتج الأساسية نيابةً عن المتجر."]
                    for key in sorted(extra_keys)
                }
            )
        if "availability_status" not in attrs and "is_active" not in attrs:
            raise serializers.ValidationError(
                "يجب تحديد حالة التوفر أو حالة التفعيل عند المراجعة الإدارية."
            )
        return attrs

    def update(self, instance, validated_data):
        if "availability_status" in validated_data:
            instance.availability_status = validated_data[
                "availability_status"
            ]
        if "is_active" in validated_data:
            instance.is_active = validated_data["is_active"]
        instance.save()
        return (
            Product.objects.select_related(
                "store__district__governorate",
                "category",
            )
            .prefetch_related("images")
            .get(pk=instance.pk)
        )


class ProductImageSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True)
    image = serializers.SerializerMethodField()
    thumbnail = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = [
            "id",
            "product_id",
            "image",
            "thumbnail",
            "is_primary",
            "alt_text",
            "display_order",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.URLField())
    def get_image(self, obj):
        return _build_media_url(self.context.get("request"), obj.image)

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_thumbnail(self, obj):
        return _build_media_url(self.context.get("request"), obj.thumbnail)


class ProductImageUploadResponseSerializer(ProductImageSerializer):
    ai_indexed = serializers.BooleanField(required=False)
    ai_index_warning = serializers.CharField(allow_null=True, required=False)

    class Meta(ProductImageSerializer.Meta):
        fields = ProductImageSerializer.Meta.fields + [
            "ai_indexed",
            "ai_index_warning",
        ]


class ProductImageCreateSerializer(serializers.Serializer):
    image = serializers.ImageField(validators=[validate_image_file])
    is_primary = serializers.BooleanField(required=False, default=False)
    alt_text = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="",
    )
    display_order = serializers.IntegerField(
        min_value=0,
        required=False,
        default=0,
    )

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            FORBIDDEN_PRODUCT_IMAGE_FIELDS,
        )
        return attrs

    def create(self, validated_data):
        product = self.context["product"]
        clean_image = sanitize_product_image(validated_data["image"])
        thumbnail_file = generate_product_thumbnail(clean_image)
        is_primary = validated_data.get("is_primary", False)

        with transaction.atomic():
            if is_primary:
                ProductImage.objects.filter(
                    product=product,
                    is_primary=True,
                ).update(is_primary=False)

            return ProductImage.objects.create(
                product=product,
                image=clean_image,
                thumbnail=thumbnail_file,
                is_primary=is_primary,
                alt_text=validated_data.get("alt_text", ""),
                display_order=validated_data.get("display_order", 0),
            )


class ProductImageUpdateSerializer(serializers.Serializer):
    image = serializers.ImageField(
        validators=[validate_image_file],
        required=False,
    )
    is_primary = serializers.BooleanField(required=False)
    alt_text = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
    )
    display_order = serializers.IntegerField(min_value=0, required=False)

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            FORBIDDEN_PRODUCT_IMAGE_FIELDS,
        )
        if not attrs:
            raise serializers.ValidationError(
                "يجب تحديد حقل واحد على الأقل للتعديل."
            )
        return attrs

    def update(self, instance, validated_data):
        with transaction.atomic():
            if validated_data.get("is_primary") is True:
                ProductImage.objects.filter(
                    product=instance.product,
                    is_primary=True,
                ).exclude(pk=instance.pk).update(is_primary=False)

            if "image" in validated_data:
                clean_image = sanitize_product_image(validated_data["image"])
                instance.image = clean_image
                instance.thumbnail = generate_product_thumbnail(clean_image)

            for field in ("is_primary", "alt_text", "display_order"):
                if field in validated_data:
                    setattr(instance, field, validated_data[field])

            instance.save()
            return instance


class ImageSearchRequestSerializer(serializers.Serializer):
    image = serializers.ImageField(validators=[validate_image_file])
    score_threshold = serializers.FloatField(
        min_value=0.0,
        max_value=1.0,
        required=False,
        allow_null=True,
    )


class ImageSearchResultItemSerializer(ProductSerializer):
    similarity_score = serializers.FloatField(read_only=True)
    matched_image_id = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    class Meta(ProductSerializer.Meta):
        fields = ProductSerializer.Meta.fields + [
            "similarity_score",
            "matched_image_id",
        ]


class ImageSearchResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    results = ImageSearchResultItemSerializer(many=True)


class SearchSuggestionProductSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    type = serializers.CharField()
    name = serializers.CharField()
    price = serializers.CharField()
    currency = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()


class SearchSuggestionStoreSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    type = serializers.CharField()
    name = serializers.CharField()
    username = serializers.CharField(allow_null=True)
    logo = serializers.URLField(allow_null=True)
    is_verified_store = serializers.BooleanField()


class SearchSuggestionsResponseSerializer(serializers.Serializer):
    query = serializers.CharField()
    products = SearchSuggestionProductSerializer(many=True)
    stores = SearchSuggestionStoreSerializer(many=True)
    suggestions = serializers.ListField(child=serializers.DictField())