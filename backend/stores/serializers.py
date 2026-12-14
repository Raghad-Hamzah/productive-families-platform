
from django.db import IntegrityError
from django.urls import reverse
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

from .models import Store, StoreEmployee, VerificationDocument

FORBIDDEN_STORE_FIELDS = {
    "status",
    "owner",
    "owner_id",
    "phone",
    "governorate",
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

    class Meta:
        model = Store
        fields = [
            "id",
            "owner_id",
            "owner_name",
            "name",
            "description",
            "logo",
            "cover_image",
            "district_id",
            "district_name",
            "governorate_id",
            "governorate_name",
            "address",
            "status",
            "is_active",
            "created_at",
            "updated_at",
        ]


class StoreCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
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

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("اسم المتجر مطلوب.")
        return cleaned

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_STORE_FIELDS)
        attrs["district"] = _resolve_active_district(
            district_id=attrs["district_id"],
            governorate_id=attrs.get("governorate_id"),
        )
        return attrs

    def create(self, validated_data):
        owner = self.context["request"].user
        store = Store.objects.create(
            owner=owner,
            name=validated_data["name"],
            description=validated_data.get("description", ""),
            logo=validated_data.get("logo") or "",
            cover_image=validated_data.get("cover_image") or "",
            district=validated_data["district"],
            address=validated_data.get("address", ""),
            status=Store.Status.PENDING,
            is_active=True,
        )
        return Store.objects.select_related(
            "owner",
            "district__governorate",
        ).get(pk=store.pk)


class StoreUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255, required=False)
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
    is_active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError(
                "اسم المتجر لا يمكن أن يكون فارغاً."
            )
        return cleaned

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

        return attrs

    def update(self, instance, validated_data):
        for field in ("name", "description", "address", "is_active"):
            if field in validated_data:
                setattr(instance, field, validated_data[field])

        if "district" in validated_data:
            instance.district = validated_data["district"]

        if "logo" in validated_data:
            instance.logo = validated_data["logo"] or ""

        if "cover_image" in validated_data:
            instance.cover_image = validated_data["cover_image"] or ""

        instance.save()
        return Store.objects.select_related(
            "owner",
            "district__governorate",
        ).get(pk=instance.pk)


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
            "status",
            "reviewed_by_id",
            "review_note",
            "created_at",
            "reviewed_at",
        ]

    def get_file(self, obj) -> str:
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
        validators=[validate_verification_document_file],
    )

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_DOCUMENT_FIELDS)
        return attrs

    def create(self, validated_data):
        document = VerificationDocument.objects.create(
            store=self.context["store"],
            document_type=validated_data["document_type"],
            file=validated_data["file"],
            status=VerificationDocument.Status.PENDING,
        )
        return VerificationDocument.objects.select_related("store").get(
            pk=document.pk
        )


class StoreEmployeeSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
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
    email = serializers.EmailField()
    permissions = serializers.ListField(
        child=serializers.CharField(),
        allow_empty=True,
        required=False,
        default=list,
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate_permissions(self, value):
        return _validate_employee_permissions(value)

    def validate(self, attrs):
        store = self.context["store"]
        target_user = User.objects.filter(
            email=attrs["email"],
            is_active=True,
        ).first()
        if target_user is None:
            raise serializers.ValidationError(
                {"email": "لا يوجد مستخدم مسجل وفعّال بهذا البريد الإلكتروني."}
            )

        if target_user.id == store.owner_id:
            raise serializers.ValidationError(
                {"email": "مالك المتجر لا يحتاج إلى دعوته كموظف في متجره."}
            )

        if StoreEmployee.objects.filter(
            user=target_user,
            store=store,
        ).exists():
            raise ConflictError(
                {"email": ["هذا المستخدم مرتبط بهذا المتجر أو مدعو مسبقاً."]}
            )

        attrs["target_user"] = target_user
        return attrs

    def create(self, validated_data):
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
                {"email": ["هذا المستخدم مرتبط بهذا المتجر أو مدعو مسبقاً."]}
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