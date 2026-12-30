from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.urls import reverse
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.models import User
from accounts.serializers import (
    _reject_forbidden_fields,
    _resolve_active_district,
)
from config.exceptions import ConflictError
from config.uploads import (
    validate_image_file,
    validate_verification_document_file,
)
from interactions.models import ProductLike, ProductReport, StoreFollow

from .activity import format_store_activity_details
from .models import (
    Store,
    StoreActivityLog,
    StoreBlockedUser,
    StoreEmployee,
    StorePaymentAccount,
    VerificationDocument,
    normalize_and_validate_store_username,
)

MAX_ACTIVE_VERIFICATION_DOCUMENTS = 5
STORE_REPORT_ALERT_THRESHOLD = 5

FORBIDDEN_STORE_FIELDS = {
    "status",
    "owner",
    "owner_id",
    "phone",
    "whatsapp",
    "whatsapp_number",
    "governorate",
    "is_verified_store",
    "share_path",
    "has_bank_transfer",
    "accepted_payment_methods",
}

FORBIDDEN_DOCUMENT_FIELDS = {
    "status",
    "reviewed_by",
    "reviewed_by_id",
    "review_note",
    "reviewed_at",
    "store",
    "store_id",
}


def _validate_employee_permissions(permissions):
    if not isinstance(permissions, list):
        raise serializers.ValidationError("يجب أن تكون الصلاحيات على شكل قائمة.")

    invalid_permissions = set(permissions) - StoreEmployee.ALLOWED_PERMISSIONS
    if invalid_permissions:
        raise serializers.ValidationError(
            "صلاحيات غير معتمدة: " + ", ".join(sorted(invalid_permissions))
        )

    return list(dict.fromkeys(permissions))


def _validate_store_coordinates(latitude, longitude, show_on_map):
    if (latitude is None) != (longitude is None):
        raise serializers.ValidationError(
            "يجب إدخال خط العرض (latitude) وخط الطول (longitude) معاً."
        )

    if latitude is not None and not (
        Decimal("-90") <= latitude <= Decimal("90")
    ):
        raise serializers.ValidationError(
            {"latitude": "خط العرض يجب أن يكون بين -90 و90."}
        )

    if longitude is not None and not (
        Decimal("-180") <= longitude <= Decimal("180")
    ):
        raise serializers.ValidationError(
            {"longitude": "خط الطول يجب أن يكون بين -180 و180."}
        )

    if show_on_map and (latitude is None or longitude is None):
        raise serializers.ValidationError(
            {
                "show_on_map": (
                    "يلزم تحديد إحداثيات صالحة لإظهار المتجر على الخريطة."
                )
            }
        )


def _store_has_verified_document(store):
    return any(
        doc.status == VerificationDocument.Status.APPROVED
        for doc in store.verification_documents.all()
    )


def _store_has_bank_transfer(store):
    return any(acc.is_active for acc in store.payment_accounts.all())


class StoreSerializer(serializers.ModelSerializer):
    owner_id = serializers.IntegerField(read_only=True)
    owner_name = serializers.CharField(
        source="owner.full_name",
        read_only=True,
    )
    district_id = serializers.IntegerField(read_only=True)
    district_name = serializers.CharField(
        source="district.name",
        read_only=True,
    )
    governorate_id = serializers.IntegerField(
        source="district.governorate_id",
        read_only=True,
    )
    governorate_name = serializers.CharField(
        source="district.governorate.name",
        read_only=True,
    )
    share_path = serializers.SerializerMethodField()
    is_verified_store = serializers.SerializerMethodField()
    followers_count = serializers.SerializerMethodField()
    likes_count = serializers.SerializerMethodField()
    has_bank_transfer = serializers.SerializerMethodField()
    accepted_payment_methods = serializers.SerializerMethodField()

    class Meta:
        model = Store
        fields = [
            "id",
            "owner_id",
            "owner_name",
            "name",
            "username",
            "description",
            "logo",
            "cover_image",
            "district_id",
            "district_name",
            "governorate_id",
            "governorate_name",
            "address",
            "latitude",
            "longitude",
            "show_on_map",
            "share_path",
            "is_verified_store",
            "followers_count",
            "likes_count",
            "has_bank_transfer",
            "accepted_payment_methods",
            "status",
            "is_active",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(serializers.CharField())
    def get_share_path(self, obj):
        if obj.username:
            return f"/stores/@{obj.username}"
        return f"/stores/{obj.id}"

    @extend_schema_field(serializers.BooleanField())
    def get_is_verified_store(self, obj):
        return _store_has_verified_document(obj)

    @extend_schema_field(serializers.IntegerField())
    def get_followers_count(self, obj):
        annotated = getattr(obj, "_followers_count", None)
        if annotated is not None:
            return annotated
        return obj.followers.count()

    @extend_schema_field(serializers.IntegerField())
    def get_likes_count(self, obj):
        annotated = getattr(obj, "_likes_count", None)
        if annotated is not None:
            return annotated
        return ProductLike.objects.filter(product__store_id=obj.id).count()

    @extend_schema_field(serializers.BooleanField())
    def get_has_bank_transfer(self, obj):
        return _store_has_bank_transfer(obj)

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_accepted_payment_methods(self, obj):
        methods = ["cash_on_delivery"]
        if _store_has_bank_transfer(obj):
            methods.append("bank_transfer")
        return methods


class AdminStoreSerializer(StoreSerializer):
    pending_reports_count = serializers.SerializerMethodField()
    has_report_alert = serializers.SerializerMethodField()

    class Meta(StoreSerializer.Meta):
        fields = StoreSerializer.Meta.fields + [
            "pending_reports_count",
            "has_report_alert",
        ]

    @extend_schema_field(serializers.IntegerField())
    def get_pending_reports_count(self, obj):
        annotated = getattr(obj, "_pending_reports_count", None)
        if annotated is not None:
            return annotated
        return ProductReport.objects.filter(
            product__store_id=obj.id,
            status=ProductReport.Status.PENDING,
        ).count()

    @extend_schema_field(serializers.BooleanField())
    def get_has_report_alert(self, obj):
        return (
            self.get_pending_reports_count(obj)
            >= STORE_REPORT_ALERT_THRESHOLD
        )


class StoreMapMatchedProductSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    price = serializers.CharField()
    currency = serializers.CharField()
    primary_image = serializers.URLField(allow_null=True)


class StoreMapSerializer(serializers.ModelSerializer):
    governorate_id = serializers.IntegerField(
        source="district.governorate_id",
        read_only=True,
    )
    governorate_name = serializers.CharField(
        source="district.governorate.name",
        read_only=True,
    )
    district_id = serializers.IntegerField(read_only=True)
    district_name = serializers.CharField(
        source="district.name",
        read_only=True,
    )
    share_path = serializers.SerializerMethodField()
    is_verified_store = serializers.SerializerMethodField()
    followers_count = serializers.SerializerMethodField()
    likes_count = serializers.SerializerMethodField()
    matched_product = serializers.SerializerMethodField()
    matched_products = serializers.SerializerMethodField()

    class Meta:
        model = Store
        fields = [
            "id",
            "name",
            "username",
            "logo",
            "description",
            "governorate_id",
            "governorate_name",
            "district_id",
            "district_name",
            "latitude",
            "longitude",
            "share_path",
            "is_verified_store",
            "followers_count",
            "likes_count",
            "matched_product",
            "matched_products",
        ]

    @extend_schema_field(StoreMapMatchedProductSerializer(allow_null=True))
    def get_matched_product(self, obj):
        matched_map = self.context.get("matched_products_by_store") or {}
        items = matched_map.get(obj.id) or []
        return items[0] if items else None

    @extend_schema_field(StoreMapMatchedProductSerializer(many=True))
    def get_matched_products(self, obj):
        matched_map = self.context.get("matched_products_by_store") or {}
        return matched_map.get(obj.id) or []

    @extend_schema_field(serializers.CharField())
    def get_share_path(self, obj):
        if obj.username:
            return f"/stores/@{obj.username}"
        return f"/stores/{obj.id}"

    @extend_schema_field(serializers.BooleanField())
    def get_is_verified_store(self, obj):
        return _store_has_verified_document(obj)

    @extend_schema_field(serializers.IntegerField())
    def get_followers_count(self, obj):
        annotated = getattr(obj, "_followers_count", None)
        if annotated is not None:
            return annotated
        return obj.followers.count()

    @extend_schema_field(serializers.IntegerField())
    def get_likes_count(self, obj):
        annotated = getattr(obj, "_likes_count", None)
        if annotated is not None:
            return annotated
        return ProductLike.objects.filter(product__store_id=obj.id).count()


class StoreCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    username = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    description = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )
    logo = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )
    cover_image = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )
    district_id = serializers.IntegerField(min_value=1)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        write_only=True,
    )
    address = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    show_on_map = serializers.BooleanField(required=False, default=False)
    accepted_terms = serializers.BooleanField(
        required=False,
        allow_null=True,
        write_only=True,
    )

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("اسم المتجر مطلوب.")
        return cleaned

    def validate_username(self, value):
        try:
            normalized = normalize_and_validate_store_username(value)
        except Exception as exc:
            msg = getattr(exc, "messages", [str(exc)])[0]
            raise serializers.ValidationError(msg) from exc

        if normalized and Store.objects.filter(username=normalized).exists():
            raise ConflictError(
                {"username": ["اسم المستخدم للمتجر مستخدم مسبقاً."]}
            )
        return normalized

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_STORE_FIELDS)
        if (
            isinstance(self.initial_data, dict)
            and "accepted_terms" in self.initial_data
            and attrs.get("accepted_terms") is False
        ):
            raise serializers.ValidationError(
                {
                    "accepted_terms": (
                        "يجب الموافقة على الشروط والأحكام لإنشاء المتجر."
                    )
                }
            )
        attrs["district"] = _resolve_active_district(
            district_id=attrs["district_id"],
            governorate_id=attrs.get("governorate_id"),
        )
        _validate_store_coordinates(
            attrs.get("latitude"),
            attrs.get("longitude"),
            attrs.get("show_on_map", False),
        )
        return attrs

    def create(self, validated_data):
        owner = self.context["request"].user
        try:
            store = Store.objects.create(
                owner=owner,
                name=validated_data["name"],
                username=validated_data.get("username"),
                description=validated_data.get("description", ""),
                logo=validated_data.get("logo") or "",
                cover_image=validated_data.get("cover_image") or "",
                district=validated_data["district"],
                address=validated_data.get("address", ""),
                latitude=validated_data.get("latitude"),
                longitude=validated_data.get("longitude"),
                show_on_map=validated_data.get("show_on_map", False),
                status=Store.Status.PENDING,
                is_active=True,
            )
        except IntegrityError as exc:
            raise ConflictError(
                {"username": ["اسم المستخدم للمتجر مستخدم مسبقاً."]}
            ) from exc

        return (
            Store.objects.select_related("owner", "district__governorate")
            .prefetch_related("verification_documents", "payment_accounts")
            .get(pk=store.pk)
        )


class StoreUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255, required=False)
    username = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    description = serializers.CharField(required=False, allow_blank=True)
    logo = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )
    cover_image = serializers.ImageField(
        required=False,
        allow_null=True,
        validators=[validate_image_file],
    )
    district_id = serializers.IntegerField(min_value=1, required=False)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        write_only=True,
    )
    address = serializers.CharField(required=False, allow_blank=True)
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    show_on_map = serializers.BooleanField(required=False)
    is_active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError(
                "اسم المتجر لا يمكن أن يكون فارغاً."
            )
        return cleaned

    def validate_username(self, value):
        try:
            normalized = normalize_and_validate_store_username(value)
        except Exception as exc:
            msg = getattr(exc, "messages", [str(exc)])[0]
            raise serializers.ValidationError(msg) from exc

        if normalized:
            qs = Store.objects.filter(username=normalized)
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise ConflictError(
                    {"username": ["اسم المستخدم للمتجر مستخدم مسبقاً."]}
                )
        return normalized

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_STORE_FIELDS)

        if "district_id" in attrs:
            attrs["district"] = _resolve_active_district(
                district_id=attrs["district_id"],
                governorate_id=attrs.get("governorate_id"),
            )
        elif "governorate_id" in attrs and attrs["governorate_id"] is not None:
            if (
                self.instance.district.governorate_id
                != attrs["governorate_id"]
            ):
                raise serializers.ValidationError(
                    {"district_id": "يجب اختيار مديرية تتبع المحافظة المحددة."}
                )

        resulting_lat = (
            attrs["latitude"]
            if "latitude" in attrs
            else self.instance.latitude
        )
        resulting_lng = (
            attrs["longitude"]
            if "longitude" in attrs
            else self.instance.longitude
        )
        resulting_show_on_map = (
            attrs["show_on_map"]
            if "show_on_map" in attrs
            else self.instance.show_on_map
        )
        _validate_store_coordinates(
            resulting_lat,
            resulting_lng,
            resulting_show_on_map,
        )

        return attrs

    def update(self, instance, validated_data):
        for field in (
            "name",
            "username",
            "description",
            "address",
            "latitude",
            "longitude",
            "show_on_map",
            "is_active",
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])

        if "district" in validated_data:
            instance.district = validated_data["district"]

        if "logo" in validated_data:
            instance.logo = validated_data["logo"] or ""

        if "cover_image" in validated_data:
            instance.cover_image = validated_data["cover_image"] or ""

        try:
            instance.save()
        except IntegrityError as exc:
            raise ConflictError(
                {"username": ["اسم المستخدم للمتجر مستخدم مسبقاً."]}
            ) from exc

        return (
            Store.objects.select_related("owner", "district__governorate")
            .prefetch_related("verification_documents", "payment_accounts")
            .get(pk=instance.pk)
        )


class StorePaymentAccountSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = StorePaymentAccount
        fields = [
            "id",
            "store_id",
            "provider_name",
            "account_name",
            "account_number",
            "is_active",
            "created_at",
            "updated_at",
        ]


class StorePaymentAccountWriteSerializer(serializers.Serializer):
    provider_name = serializers.CharField(max_length=100)
    account_name = serializers.CharField(max_length=255)
    account_number = serializers.CharField(max_length=100)
    is_active = serializers.BooleanField(required=False, default=True)

    def _clean_required_text(self, value, label):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError(f"حقل {label} مطلوب.")
        return cleaned

    def validate_provider_name(self, value):
        return self._clean_required_text(value, "مزود الخدمة")

    def validate_account_name(self, value):
        return self._clean_required_text(value, "اسم الحساب")

    def validate_account_number(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("رقم الحساب مطلوب.")
        return cleaned

    def create(self, validated_data):
        return StorePaymentAccount.objects.create(
            store=self.context["store"],
            provider_name=validated_data["provider_name"],
            account_name=validated_data["account_name"],
            account_number=validated_data["account_number"],
            is_active=validated_data.get("is_active", True),
        )

    def update(self, instance, validated_data):
        for field in (
            "provider_name",
            "account_name",
            "account_number",
            "is_active",
        ):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
        instance.save()
        return instance


class VerificationDocumentSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    reviewed_by_id = serializers.IntegerField(read_only=True, allow_null=True)
    file = serializers.SerializerMethodField()

    class Meta:
        model = VerificationDocument
        fields = [
            "id",
            "store_id",
            "store_name",
            "document_type",
            "file",
            "external_url",
            "note",
            "status",
            "reviewed_by_id",
            "review_note",
            "created_at",
            "reviewed_at",
        ]

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_file(self, obj):
        if not obj.file:
            return None
        path = reverse(
            "verification-document-file",
            kwargs={"document_id": obj.pk},
        )
        request = self.context.get("request")
        if request is not None:
            return request.build_absolute_uri(path)
        return path


class VerificationDocumentCreateSerializer(serializers.Serializer):
    document_type = serializers.ChoiceField(
        choices=VerificationDocument.DocumentType.choices,
    )
    file = serializers.FileField(
        required=False,
        allow_null=True,
        validators=[validate_verification_document_file],
    )
    external_url = serializers.URLField(
        max_length=500,
        required=False,
        allow_blank=True,
        default="",
    )
    note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_DOCUMENT_FIELDS)
        store = self.context["store"]

        active_docs_count = (
            VerificationDocument.objects.filter(store=store)
            .exclude(status=VerificationDocument.Status.REJECTED)
            .count()
        )
        if active_docs_count >= MAX_ACTIVE_VERIFICATION_DOCUMENTS:
            raise serializers.ValidationError(
                f"الحد الأقصى هو {MAX_ACTIVE_VERIFICATION_DOCUMENTS} وثائق تحقق نشطة أو قيد المراجعة للمتجر."
            )

        file_obj = attrs.get("file")
        external_url = (attrs.get("external_url") or "").strip()
        note = (attrs.get("note") or "").strip()

        if not (file_obj or external_url or note):
            raise serializers.ValidationError(
                "يجب إرفاق ملف أو إدخال رابط خارجي أو ملاحظة نصية للوثيقة."
            )

        if (
            attrs["document_type"]
            == VerificationDocument.DocumentType.SOCIAL_LINK
            and not external_url
        ):
            raise serializers.ValidationError(
                {"external_url": "يجب إدخال الرابط عند اختيار نوع رابط تواصل."}
            )

        if (
            attrs["document_type"]
            == VerificationDocument.DocumentType.TEXT_NOTE
            and not note
        ):
            raise serializers.ValidationError(
                {"note": "يجب إدخال نص الملاحظة عند اختيار نوع ملاحظة نصية."}
            )

        attrs["external_url"] = external_url
        attrs["note"] = note
        return attrs

    def create(self, validated_data):
        document = VerificationDocument.objects.create(
            store=self.context["store"],
            document_type=validated_data["document_type"],
            file=validated_data.get("file") or "",
            external_url=validated_data.get("external_url", ""),
            note=validated_data.get("note", ""),
            status=VerificationDocument.Status.PENDING,
        )
        return VerificationDocument.objects.select_related("store").get(
            pk=document.pk
        )


class StoreEmployeeCandidateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "username", "email"]


class StoreActivityLogSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    actor_id = serializers.IntegerField(read_only=True, allow_null=True)
    actor_name = serializers.SerializerMethodField()
    actor_email = serializers.SerializerMethodField()
    actor_username = serializers.SerializerMethodField()
    details_text = serializers.SerializerMethodField()

    class Meta:
        model = StoreActivityLog
        fields = [
            "id",
            "store_id",
            "actor_id",
            "actor_name",
            "actor_email",
            "actor_username",
            "action",
            "action_label",
            "target_type",
            "target_label",
            "target_id",
            "details",
            "details_text",
            "created_at",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_actor_name(self, obj):
        return obj.actor.full_name if obj.actor else None

    @extend_schema_field(serializers.EmailField(allow_null=True))
    def get_actor_email(self, obj):
        return obj.actor.email if obj.actor else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_actor_username(self, obj):
        return obj.actor.username if obj.actor else None

    @extend_schema_field(serializers.CharField())
    def get_details_text(self, obj):
        return format_store_activity_details(obj)


class StoreEmployeeSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    user_username = serializers.CharField(
        source="user.username",
        read_only=True,
        allow_null=True,
    )
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    owner_name = serializers.CharField(
        source="store.owner.full_name",
        read_only=True,
    )
    invited_by_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = StoreEmployee
        fields = [
            "id",
            "user_id",
            "user_email",
            "user_name",
            "user_username",
            "store_id",
            "store_name",
            "owner_name",
            "employment_status",
            "permissions",
            "invited_by_id",
            "created_at",
            "updated_at",
        ]


class StoreEmployeeInviteSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )
    identifier = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="",
    )
    username = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="",
    )
    email = serializers.EmailField(
        required=False,
        allow_blank=True,
        default="",
    )
    permissions = serializers.ListField(
        child=serializers.CharField(),
        allow_empty=True,
        required=False,
        default=list,
    )

    def validate_identifier(self, value):
        return (value or "").strip()

    def validate_username(self, value):
        return (value or "").strip()

    def validate_email(self, value):
        return (value or "").strip().lower()

    def validate_permissions(self, value):
        return _validate_employee_permissions(value)

    def validate(self, attrs):
        store = self.context["store"]
        active_users = User.objects.filter(is_active=True)

        requested_user_id = attrs.get("user_id")
        if requested_user_id is not None:
            error_key = "user_id"
            target_user = active_users.filter(pk=requested_user_id).first()
            if target_user is None:
                raise serializers.ValidationError(
                    {
                        "user_id": (
                            "لا يوجد مستخدم مسجل وفعّال بهذا المعرف."
                        )
                    }
                )
        else:
            if attrs.get("identifier"):
                error_key = "identifier"
            elif attrs.get("username"):
                error_key = "username"
            else:
                error_key = "email"

            raw_lookup = (
                attrs.get("identifier")
                or attrs.get("email")
                or attrs.get("username")
                or ""
            ).strip()
            if not raw_lookup:
                raise serializers.ValidationError(
                    {
                        "identifier": (
                            "يرجى إدخال البريد الإلكتروني أو اسم المستخدم أو الاسم الكامل للموظف."
                        )
                    }
                )

            target_user = active_users.filter(email=raw_lookup.lower()).first()

            if target_user is None:
                handle = raw_lookup.lstrip("@").strip().lower()
                if handle:
                    target_user = active_users.filter(username=handle).first()
                    if target_user is None:
                        store_owner_matches = list(
                            active_users.filter(stores__username=handle)
                            .distinct()[:2]
                        )
                        if len(store_owner_matches) == 1:
                            target_user = store_owner_matches[0]

            if target_user is None:
                normalized_name = " ".join(raw_lookup.split())
                exact_name_matches = list(
                    active_users.filter(full_name__iexact=normalized_name)[:2]
                )
                if len(exact_name_matches) > 1:
                    raise serializers.ValidationError(
                        {
                            error_key: (
                                "يوجد أكثر من مستخدم بهذا الاسم الكامل؛ يرجى التحديد بالبريد الإلكتروني أو اسم المستخدم (@username)."
                            )
                        }
                    )
                if len(exact_name_matches) == 1:
                    target_user = exact_name_matches[0]

            if target_user is None:
                raise serializers.ValidationError(
                    {
                        error_key: (
                            "لا يوجد مستخدم مسجل وفعّال مطابق للبريد أو اسم المستخدم أو الاسم المدخل."
                        )
                    }
                )

        if target_user.id == store.owner_id:
            raise serializers.ValidationError(
                {error_key: "مالك المتجر لا يحتاج إلى دعوته كموظف في متجره."}
            )

        if StoreEmployee.objects.filter(
            user=target_user,
            store=store,
        ).exists():
            raise ConflictError(
                {error_key: ["هذا المستخدم مرتبط بهذا المتجر أو مدعو مسبقاً."]}
            )

        attrs["target_user"] = target_user
        attrs["error_key"] = error_key
        return attrs

    def create(self, validated_data):
        error_key = validated_data.get("error_key", "email")
        try:
            employee = StoreEmployee.objects.create(
                user=validated_data["target_user"],
                store=self.context["store"],
                employment_status=StoreEmployee.EmploymentStatus.PENDING,
                permissions=validated_data["permissions"],
                invited_by=self.context["request"].user,
            )
        except IntegrityError as exc:
            raise ConflictError(
                {error_key: ["هذا المستخدم مرتبط بهذا المتجر أو مدعو مسبقاً."]}
            ) from exc

        return StoreEmployee.objects.select_related(
            "user",
            "store__owner",
        ).get(pk=employee.pk)


class StoreEmployeeUpdateSerializer(serializers.Serializer):
    permissions = serializers.ListField(
        child=serializers.CharField(),
        allow_empty=True,
        required=False,
    )
    employment_status = serializers.ChoiceField(
        choices=[
            StoreEmployee.EmploymentStatus.ACTIVE,
            StoreEmployee.EmploymentStatus.SUSPENDED,
            StoreEmployee.EmploymentStatus.ENDED,
        ],
        required=False,
    )

    def validate_permissions(self, value):
        return _validate_employee_permissions(value)

    def validate(self, attrs):
        new_status = attrs.get("employment_status")
        if new_status is not None and self.instance is not None:
            current_status = self.instance.employment_status
            if current_status in {
                StoreEmployee.EmploymentStatus.PENDING,
                StoreEmployee.EmploymentStatus.REJECTED,
            } and new_status != StoreEmployee.EmploymentStatus.ENDED:
                raise serializers.ValidationError(
                    {
                        "employment_status": (
                            "لا يمكن تفعيل الموظف قبل قبول الدعوة من طرفه."
                        )
                    }
                )
        return attrs

    def update(self, instance, validated_data):
        if "permissions" in validated_data:
            instance.permissions = validated_data["permissions"]
        if "employment_status" in validated_data:
            instance.employment_status = validated_data["employment_status"]
        instance.save()
        return StoreEmployee.objects.select_related(
            "user",
            "store__owner",
        ).get(pk=instance.pk)


class EmployeeInvitationRespondSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["accept", "reject"])

    def validate(self, attrs):
        if (
            self.instance.employment_status
            != StoreEmployee.EmploymentStatus.PENDING
        ):
            raise ConflictError(
                "تم الرد على هذه الدعوة مسبقاً أو لم تعد معلقة."
            )
        return attrs

    def update(self, instance, validated_data):
        if validated_data["action"] == "accept":
            instance.employment_status = StoreEmployee.EmploymentStatus.ACTIVE
        else:
            instance.employment_status = StoreEmployee.EmploymentStatus.REJECTED
        instance.save(update_fields=["employment_status", "updated_at"])
        return StoreEmployee.objects.select_related(
            "user",
            "store__owner",
        ).get(pk=instance.pk)


class StoreReviewSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[
            Store.Status.APPROVED,
            Store.Status.REJECTED,
            Store.Status.SUSPENDED,
        ]
    )
    review_note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        if (
            attrs["status"] == Store.Status.REJECTED
            and not attrs.get("review_note", "").strip()
        ):
            raise serializers.ValidationError(
                {"review_note": "ملاحظة المراجعة إجبارية عند رفض المتجر."}
            )
        return attrs


class VerificationDocumentReviewSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[
            VerificationDocument.Status.APPROVED,
            VerificationDocument.Status.REJECTED,
        ]
    )
    review_note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        if (
            attrs["status"] == VerificationDocument.Status.REJECTED
            and not attrs.get("review_note", "").strip()
        ):
            raise serializers.ValidationError(
                {"review_note": "ملاحظة المراجعة إجبارية عند رفض الوثيقة."}
            )
        return attrs


class StoreBlockedUserSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    blocked_by_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = StoreBlockedUser
        fields = [
            "id",
            "store_id",
            "user_id",
            "user_email",
            "user_name",
            "blocked_by_id",
            "reason",
            "created_at",
        ]


class StoreBlockedUserCreateSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1, required=False)
    email = serializers.EmailField(required=False)
    reason = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    def validate(self, attrs):
        store = self.context["store"]
        user_id = attrs.get("user_id")
        email = (attrs.get("email") or "").strip().lower()

        if user_id is None and not email:
            raise serializers.ValidationError(
                "يجب تحديد user_id أو email للمستخدم المراد حظره."
            )

        if user_id is not None:
            target_user = User.objects.filter(
                pk=user_id,
                is_active=True,
            ).first()
        else:
            target_user = User.objects.filter(
                email=email,
                is_active=True,
            ).first()

        if target_user is None:
            raise serializers.ValidationError(
                "المستخدم المحدد غير موجود أو غير فعّال."
            )

        if target_user.id == store.owner_id:
            raise serializers.ValidationError(
                "لا يمكن حظر مالك المتجر من متجره."
            )

        if StoreBlockedUser.objects.filter(
            store=store,
            user=target_user,
        ).exists():
            raise ConflictError("هذا المستخدم محظور من المتجر مسبقاً.")

        attrs["target_user"] = target_user
        attrs["reason"] = attrs.get("reason", "").strip()
        return attrs

    def create(self, validated_data):
        store = self.context["store"]
        target_user = validated_data["target_user"]

        with transaction.atomic():
            block = StoreBlockedUser.objects.create(
                store=store,
                user=target_user,
                blocked_by=self.context["request"].user,
                reason=validated_data.get("reason", ""),
            )
            StoreFollow.objects.filter(store=store, user=target_user).delete()

        return StoreBlockedUser.objects.select_related("user").get(pk=block.pk)


class StoreFollowerSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = StoreFollow
        fields = [
            "id",
            "store_id",
            "user_id",
            "user_email",
            "user_name",
            "created_at",
        ]


class StoreAnalyticsTopProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    orders_count = serializers.IntegerField()
    total_quantity = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    views_count = serializers.IntegerField()


class StoreAnalyticsTopLikedProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    likes_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()
    views_count = serializers.IntegerField()


class StoreAnalyticsTopViewedProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    views_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class StoreAnalyticsCategoryCountSerializer(serializers.Serializer):
    category_id = serializers.IntegerField()
    category_name = serializers.CharField()
    products_count = serializers.IntegerField()


class AnalyticsInsightsSerializer(serializers.Serializer):
    summary = serializers.CharField(allow_blank=True)
    recommendations = serializers.ListField(child=serializers.JSONField())


class StoreAnalyticsLowDemandProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    orders_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()


class StoreAnalyticsCampaignItemSerializer(serializers.Serializer):
    campaign_id = serializers.IntegerField()
    name = serializers.CharField()
    status = serializers.CharField()
    products_count = serializers.IntegerField()


class StoreAnalyticsMonthlyGrowthItemSerializer(serializers.Serializer):
    month = serializers.CharField()
    orders_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    followers_count = serializers.IntegerField()


class AnalyticsOrdersByStatusSerializer(serializers.Serializer):
    completed = serializers.IntegerField()
    in_progress = serializers.IntegerField()
    cancelled_rejected = serializers.IntegerField()


class AnalyticsProductsByStatusSerializer(serializers.Serializer):
    active = serializers.IntegerField()
    draft_or_inactive = serializers.IntegerField()
    out_of_stock = serializers.IntegerField()


class AnalyticsOffersVsRegularOrdersSerializer(serializers.Serializer):
    with_offer = serializers.IntegerField()
    without_offer = serializers.IntegerField()


class AnalyticsHeatmapPeriodSerializer(serializers.Serializer):
    label = serializers.CharField()
    count = serializers.IntegerField()


class AnalyticsHeatmapRowSerializer(serializers.Serializer):
    day_index = serializers.IntegerField()
    day_name = serializers.CharField()
    total = serializers.IntegerField()
    periods = AnalyticsHeatmapPeriodSerializer(many=True)
    hours = serializers.ListField(child=serializers.IntegerField())


class StoreAnalyticsMetricsSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    active_products = serializers.IntegerField()
    total_orders = serializers.IntegerField()
    completed_orders = serializers.IntegerField()
    rejected_orders = serializers.IntegerField()
    followers_count = serializers.IntegerField()
    total_likes = serializers.IntegerField()
    total_views = serializers.IntegerField()
    top_products = StoreAnalyticsTopProductSerializer(many=True)
    top_liked_products = StoreAnalyticsTopLikedProductSerializer(many=True)
    top_viewed_products = StoreAnalyticsTopViewedProductSerializer(many=True)
    products_by_category = StoreAnalyticsCategoryCountSerializer(many=True)
    active_offers = serializers.IntegerField()
    low_demand_products = StoreAnalyticsLowDemandProductSerializer(many=True)
    participating_campaigns = serializers.IntegerField()
    participating_campaigns_details = StoreAnalyticsCampaignItemSerializer(
        many=True
    )
    monthly_growth = StoreAnalyticsMonthlyGrowthItemSerializer(many=True)
    orders_by_status = AnalyticsOrdersByStatusSerializer()
    products_by_status = AnalyticsProductsByStatusSerializer()
    offers_vs_regular_orders = AnalyticsOffersVsRegularOrdersSerializer()
    activity_heatmap = AnalyticsHeatmapRowSerializer(many=True)
    insights = AnalyticsInsightsSerializer()
    generated_at = serializers.DateTimeField()