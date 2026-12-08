from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.permissions import AllowAny

from .models import District, Governorate
from .serializers import DistrictSerializer, GovernorateSerializer


@extend_schema(
    tags=["Locations"],
    summary="قائمة المحافظات الفعالة",
)
class GovernorateListView(generics.ListAPIView):
    serializer_class = GovernorateSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return Governorate.objects.filter(is_active=True).order_by("name")


@extend_schema(
    tags=["Locations"],
    summary="قائمة المديريات الفعالة التابعة لمحافظة",
)
class GovernorateDistrictListView(generics.ListAPIView):
    serializer_class = DistrictSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        governorate = get_object_or_404(
            Governorate,
            pk=self.kwargs["governorate_id"],
            is_active=True,
        )
        return District.objects.filter(
            governorate=governorate,
            is_active=True,
        ).order_by("name")