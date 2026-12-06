
from django.urls import reverse
from rest_framework import serializers

from accounts.serializers import (
    _reject_forbidden_fields,
    _resolve_active_district,
)
from config.uploads import (
    validate_image_file,
    validate_verification_document_file,
)

from .models import Store, VerificationDocument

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
    reviewed_by_id = serializers.IntegerField(read_only=True)
    file = serializers.SerializerMethodField()

    class Meta:
        model = VerificationDocument
        fields = [
            "id",
            "store_id",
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
        return VerificationDocument.objects.create(
            store=self.context["store"],
            document_type=validated_data["document_type"],
            file=validated_data["file"],
            status=VerificationDocument.Status.PENDING,
        )