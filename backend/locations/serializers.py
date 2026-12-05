

from rest_framework import serializers

from .models import District, Governorate


class GovernorateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Governorate
        fields = ["id", "name", "is_active", "created_at", "updated_at"]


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