
from django.db import IntegrityError
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.serializers import _reject_forbidden_fields
from catalog.models import Product
from catalog.permissions import get_public_products_queryset_filter
from catalog.serializers import ProductSerializer
from config.exceptions import ConflictError

from .models import ProductComment, ProductReport

STORE_REPORT_ALERT_THRESHOLD = 5

FORBIDDEN_COMMENT_FIELDS = {
    "rating",
    "stars",
    "is_verified_buyer",
    "user",
    "user_id",
    "product",
    "product_id",
    "order_id",
}

FORBIDDEN_REPORT_FIELDS = {
    "status",
    "reviewed_by",
    "reviewed_by_id",
    "review_note",
    "reviewed_at",
    "reported_by",
    "reported_by_id",
}


class FavoriteToggleResponseSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    is_favorited = serializers.BooleanField()


class FavoritesSyncSerializer(serializers.Serializer):
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        max_length=100,
        allow_empty=True,
    )


class FavoritesSyncResponseSerializer(serializers.Serializer):
    synced_count = serializers.IntegerField()
    already_favorited_count = serializers.IntegerField()
    skipped_ids = serializers.ListField(child=serializers.IntegerField())
    total_favorites = serializers.IntegerField()
    results = ProductSerializer(many=True)


class ProductLikeResponseSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    is_liked = serializers.BooleanField()
    likes_count = serializers.IntegerField()
    store_id = serializers.IntegerField()
    store_likes_count = serializers.IntegerField()


class StoreFollowResponseSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    is_following = serializers.BooleanField()
    followers_count = serializers.IntegerField()


class ProductCommentSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    is_verified_buyer = serializers.SerializerMethodField()

    class Meta:
        model = ProductComment
        fields = [
            "id",
            "product_id",
            "user_id",
            "user_name",
            "comment",
            "is_verified_buyer",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_is_verified_buyer(self, obj):
        annotated = getattr(obj, "_is_verified_buyer", None)
        if annotated is not None:
            return bool(annotated)
        from orders.models import Order, OrderItem

        return OrderItem.objects.filter(
            product_id=obj.product_id,
            order__customer_id=obj.user_id,
            order__status=Order.Status.COMPLETED,
        ).exists()


class ProductCommentCreateSerializer(serializers.Serializer):
    comment = serializers.CharField(max_length=2000)

    def validate_comment(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("نص التعليق مطلوب.")
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_COMMENT_FIELDS)
        return attrs

    def create(self, validated_data):
        comment = ProductComment.objects.create(
            product=self.context["product"],
            user=self.context["request"].user,
            comment=validated_data["comment"],
        )
        return ProductComment.objects.select_related("user").get(pk=comment.pk)


class ProductReportSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True, allow_null=True)
    product_name = serializers.SerializerMethodField()
    comment_id = serializers.IntegerField(read_only=True, allow_null=True)
    reported_by_id = serializers.IntegerField(read_only=True)
    reported_by_email = serializers.EmailField(
        source="reported_by.email",
        read_only=True,
    )
    store_id = serializers.SerializerMethodField()
    store_name = serializers.SerializerMethodField()
    store_pending_reports_count = serializers.SerializerMethodField()
    has_report_alert = serializers.SerializerMethodField()
    reviewed_by_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = ProductReport
        fields = [
            "id",
            "product_id",
            "product_name",
            "comment_id",
            "reported_by_id",
            "reported_by_email",
            "store_id",
            "store_name",
            "store_pending_reports_count",
            "has_report_alert",
            "reason",
            "description",
            "status",
            "reviewed_by_id",
            "review_note",
            "created_at",
            "reviewed_at",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_product_name(self, obj):
        if obj.product is None:
            return None
        return obj.product.name

    @extend_schema_field(serializers.IntegerField(allow_null=True))
    def get_store_id(self, obj):
        if obj.product is None:
            return None
        return obj.product.store_id

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_store_name(self, obj):
        if obj.product is None:
            return None
        return obj.product.store.name

    @extend_schema_field(serializers.IntegerField())
    def get_store_pending_reports_count(self, obj):
        if obj.product is None:
            return 0
        annotated = getattr(obj, "_store_pending_reports_count", None)
        if annotated is not None:
            return annotated
        return ProductReport.objects.filter(
            product__store_id=obj.product.store_id,
            status=ProductReport.Status.PENDING,
        ).count()

    @extend_schema_field(serializers.BooleanField())
    def get_has_report_alert(self, obj):
        return (
            self.get_store_pending_reports_count(obj)
            >= STORE_REPORT_ALERT_THRESHOLD
        )


class ProductReportCreateSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    comment_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    reason = serializers.ChoiceField(choices=ProductReport.Reason.choices)
    description = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_REPORT_FIELDS)

        product_id = attrs.get("product_id")
        comment_id = attrs.get("comment_id")
        user = self.context["request"].user

        if product_id is None and comment_id is None:
            raise serializers.ValidationError(
                "يجب تحديد product_id أو comment_id للبلاغ."
            )

        open_statuses = [
            ProductReport.Status.PENDING,
            ProductReport.Status.UNDER_REVIEW,
        ]
        public_filter = get_public_products_queryset_filter()

        if comment_id is not None:
            comment = (
                ProductComment.objects.select_related(
                    "product__store",
                    "product__category",
                )
                .filter(pk=comment_id)
                .first()
            )
            if comment is None or not Product.objects.filter(
                public_filter,
                pk=comment.product_id,
            ).exists():
                raise serializers.ValidationError(
                    {"comment_id": "التعليق المحدد غير موجود."}
                )

            if product_id is not None and comment.product_id != product_id:
                raise serializers.ValidationError(
                    {"comment_id": "التعليق المحدد لا ينتمي لهذا المنتج."}
                )

            if ProductReport.objects.filter(
                reported_by=user,
                comment=comment,
                status__in=open_statuses,
            ).exists():
                raise ConflictError(
                    "يوجد بلاغ مفتوح مسبقاً من قبلك على هذا التعليق."
                )

            attrs["product"] = comment.product
            attrs["comment"] = comment
        else:
            product = Product.objects.filter(
                public_filter,
                pk=product_id,
            ).first()
            if product is None:
                raise serializers.ValidationError(
                    {"product_id": "المنتج المحدد غير موجود أو غير متاح."}
                )

            if ProductReport.objects.filter(
                reported_by=user,
                product=product,
                comment__isnull=True,
                status__in=open_statuses,
            ).exists():
                raise ConflictError(
                    "يوجد بلاغ مفتوح مسبقاً من قبلك على هذا المنتج."
                )

            attrs["product"] = product
            attrs["comment"] = None

        attrs["description"] = attrs.get("description", "").strip()
        return attrs

    def create(self, validated_data):
        try:
            report = ProductReport.objects.create(
                product=validated_data["product"],
                comment=validated_data["comment"],
                reported_by=self.context["request"].user,
                reason=validated_data["reason"],
                description=validated_data.get("description", ""),
                status=ProductReport.Status.PENDING,
            )
        except IntegrityError as exc:
            raise ConflictError(
                "يوجد بلاغ مفتوح مسبقاً من قبلك على نفس العنصر."
            ) from exc

        return ProductReport.objects.select_related(
            "product__store",
            "reported_by",
        ).get(pk=report.pk)


class ProductReportReviewSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[
            ProductReport.Status.UNDER_REVIEW,
            ProductReport.Status.RESOLVED,
            ProductReport.Status.REJECTED,
        ]
    )
    review_note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        if (
            attrs["status"] == ProductReport.Status.REJECTED
            and not attrs.get("review_note", "").strip()
        ):
            raise serializers.ValidationError(
                {"review_note": "ملاحظة المراجعة إجبارية عند رفض البلاغ."}
            )
        attrs["review_note"] = attrs.get("review_note", "").strip()
        return attrs