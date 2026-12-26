

from django.db import IntegrityError
from rest_framework import serializers

from config.exceptions import ConflictError

from .models import District, Governorate


class GovernorateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Governorate
        fields = ["id", "name", "is_active", "created_at", "updated_at"]


class AdminGovernorateWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Governorate
        fields = ["name", "is_active"]
        extra_kwargs = {
            "name": {"validators": []},
            "is_active": {"required": False},
        }

    def validate_name(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("اسم المحافظة مطلوب.")
        qs = Governorate.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise ConflictError(
                {"name": ["توجد محافظة مسجلة بهذا الاسم مسبقاً."]}
            )
        return cleaned

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except IntegrityError as exc:
            raise ConflictError(
                {"name": ["توجد محافظة مسجلة بهذا الاسم مسبقاً."]}
            ) from exc

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise ConflictError(
                {"name": ["توجد محافظة مسجلة بهذا الاسم مسبقاً."]}
            ) from exc


class DistrictSerializer(serializers.ModelSerializer):
    governorate_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = District
        fields = [
            "id",
            "governorate_id",
            "name",
            "is_active",
            "created_at",
            "updated_at",
        ]


class AdminDistrictSerializer(serializers.ModelSerializer):
    governorate_id = serializers.IntegerField(read_only=True)
    governorate_name = serializers.CharField(
        source="governorate.name",
        read_only=True,
    )

    class Meta:
        model = District
        fields = [
            "id",
            "governorate_id",
            "governorate_name",
            "name",
            "is_active",
            "created_at",
            "updated_at",
        ]


class AdminDistrictWriteSerializer(serializers.Serializer):
    governorate_id = serializers.IntegerField(min_value=1, required=False)
    name = serializers.CharField(max_length=100, required=False)
    is_active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("اسم المديرية مطلوب.")
        return cleaned

    def validate(self, attrs):
        is_create = self.instance is None
        if is_create and "governorate_id" not in attrs:
            raise serializers.ValidationError(
                {"governorate_id": "يجب تحديد المحافظة."}
            )
        if is_create and "name" not in attrs:
            raise serializers.ValidationError({"name": "اسم المديرية مطلوب."})

        if "governorate_id" in attrs:
            gov = Governorate.objects.filter(pk=attrs["governorate_id"]).first()
            if gov is None:
                raise serializers.ValidationError(
                    {"governorate_id": "المحافظة المحددة غير موجودة."}
                )
            attrs["governorate"] = gov
        else:
            attrs["governorate"] = self.instance.governorate

        name_val = attrs.get(
            "name",
            self.instance.name if self.instance is not None else "",
        )
        qs = District.objects.filter(
            governorate=attrs["governorate"],
            name__iexact=name_val,
        )
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise ConflictError(
                {
                    "name": [
                        "توجد مديرية مسجلة بهذا الاسم داخل نفس المحافظة مسبقاً."
                    ]
                }
            )
        return attrs

    def create(self, validated_data):
        try:
            district = District.objects.create(
                governorate=validated_data["governorate"],
                name=validated_data["name"],
                is_active=validated_data.get("is_active", True),
            )
        except IntegrityError as exc:
            raise ConflictError(
                {
                    "name": [
                        "توجد مديرية مسجلة بهذا الاسم داخل نفس المحافظة مسبقاً."
                    ]
                }
            ) from exc
        return District.objects.select_related("governorate").get(pk=district.pk)

    def update(self, instance, validated_data):
        if "governorate" in validated_data:
            instance.governorate = validated_data["governorate"]
        if "name" in validated_data:
            instance.name = validated_data["name"]
        if "is_active" in validated_data:
            instance.is_active = validated_data["is_active"]
        try:
            instance.save()
        except IntegrityError as exc:
            raise ConflictError(
                {
                    "name": [
                        "توجد مديرية مسجلة بهذا الاسم داخل نفس المحافظة مسبقاً."
                    ]
                }
            ) from exc
        return District.objects.select_related("governorate").get(pk=instance.pk)