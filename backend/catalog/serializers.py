
from django.db import IntegrityError
from rest_framework import serializers

from accounts.serializers import _reject_forbidden_fields
from config.exceptions import ConflictError

from .models import Category

FORBIDDEN_CATEGORY_FIELDS = {"store", "store_id"}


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