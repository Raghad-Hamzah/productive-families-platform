from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from security.permissions import has_admin_permission_with_2fa

from .models import District, Governorate
from .serializers import (
    AdminDistrictSerializer,
    AdminDistrictWriteSerializer,
    AdminGovernorateWriteSerializer,
    DistrictSerializer,
    GovernorateSerializer,
)


def _require_manage_stores_admin(request):
    if not has_admin_permission_with_2fa(request, "manage_stores"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_stores مع إتمام التحقق من كلمة سر لوحة الإدارة."
        )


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


class AdminGovernorateListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return AdminGovernorateWriteSerializer
        return GovernorateSerializer

    def get_queryset(self):
        _require_manage_stores_admin(self.request)
        queryset = Governorate.objects.all()
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(name__icontains=search)
        is_active = self.request.query_params.get("is_active", "").strip().lower()
        if is_active in {"true", "false"}:
            queryset = queryset.filter(is_active=(is_active == "true"))
        return queryset.order_by("name", "id")

    @extend_schema(
        tags=["Admin Locations"],
        summary="عرض كافة المحافظات للإدارة (تشمل غير الفعالة)",
        parameters=[
            OpenApiParameter(name="search", type=str, required=False),
            OpenApiParameter(name="is_active", type=bool, required=False),
        ],
        responses={200: GovernorateSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Admin Locations"],
        summary="إضافة محافظة جديدة من لوحة الإدارة",
        request=AdminGovernorateWriteSerializer,
        responses={201: GovernorateSerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_manage_stores_admin(request)
        serializer = AdminGovernorateWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        governorate = serializer.save()
        record_audit_log(
            actor=request.user,
            action="create_governorate",
            target_type="Governorate",
            target_id=governorate.id,
            metadata={"name": governorate.name, "is_active": governorate.is_active},
            request=request,
        )
        return Response(
            GovernorateSerializer(governorate).data,
            status=status.HTTP_201_CREATED,
        )


class AdminGovernorateUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Locations"],
        summary="تعديل اسم أو حالة محافظة من لوحة الإدارة",
        request=AdminGovernorateWriteSerializer,
        responses={200: GovernorateSerializer},
    )
    def patch(self, request, governorate_id):
        _require_manage_stores_admin(request)
        governorate = get_object_or_404(Governorate, pk=governorate_id)
        previous = {"name": governorate.name, "is_active": governorate.is_active}
        serializer = AdminGovernorateWriteSerializer(
            instance=governorate,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        record_audit_log(
            actor=request.user,
            action="update_governorate",
            target_type="Governorate",
            target_id=updated.id,
            metadata={
                "previous": previous,
                "name": updated.name,
                "is_active": updated.is_active,
            },
            request=request,
        )
        return Response(
            GovernorateSerializer(updated).data,
            status=status.HTTP_200_OK,
        )


class AdminDistrictListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return AdminDistrictWriteSerializer
        return AdminDistrictSerializer

    def get_queryset(self):
        _require_manage_stores_admin(self.request)
        queryset = District.objects.select_related("governorate")
        raw_gov_id = self.request.query_params.get("governorate_id", "").strip()
        if raw_gov_id:
            try:
                gov_id = int(raw_gov_id)
            except ValueError as exc:
                raise serializers.ValidationError(
                    {"governorate_id": "يجب أن يكون governorate_id رقماً صحيحاً."}
                ) from exc
            if gov_id <= 0:
                raise serializers.ValidationError(
                    {"governorate_id": "يجب أن يكون governorate_id رقماً موجباً."}
                )
            queryset = queryset.filter(governorate_id=gov_id)

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(name__icontains=search)

        is_active = self.request.query_params.get("is_active", "").strip().lower()
        if is_active in {"true", "false"}:
            queryset = queryset.filter(is_active=(is_active == "true"))

        return queryset.order_by("governorate__name", "name", "id")

    @extend_schema(
        tags=["Admin Locations"],
        summary="عرض كافة المديريات للإدارة مع إمكانية التصفية بالمحافظة",
        parameters=[
            OpenApiParameter(name="governorate_id", type=int, required=False),
            OpenApiParameter(name="search", type=str, required=False),
            OpenApiParameter(name="is_active", type=bool, required=False),
        ],
        responses={200: AdminDistrictSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Admin Locations"],
        summary="إضافة مديرية جديدة تابعة لمحافظة من لوحة الإدارة",
        request=AdminDistrictWriteSerializer,
        responses={201: AdminDistrictSerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_manage_stores_admin(request)
        serializer = AdminDistrictWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        district = serializer.save()
        record_audit_log(
            actor=request.user,
            action="create_district",
            target_type="District",
            target_id=district.id,
            metadata={
                "governorate_id": district.governorate_id,
                "name": district.name,
                "is_active": district.is_active,
            },
            request=request,
        )
        return Response(
            AdminDistrictSerializer(district).data,
            status=status.HTTP_201_CREATED,
        )


class AdminDistrictUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Locations"],
        summary="تعديل اسم أو محافظة أو حالة مديرية من لوحة الإدارة",
        request=AdminDistrictWriteSerializer,
        responses={200: AdminDistrictSerializer},
    )
    def patch(self, request, district_id):
        _require_manage_stores_admin(request)
        district = get_object_or_404(
            District.objects.select_related("governorate"),
            pk=district_id,
        )
        previous = {
            "governorate_id": district.governorate_id,
            "name": district.name,
            "is_active": district.is_active,
        }
        serializer = AdminDistrictWriteSerializer(
            instance=district,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        record_audit_log(
            actor=request.user,
            action="update_district",
            target_type="District",
            target_id=updated.id,
            metadata={
                "previous": previous,
                "governorate_id": updated.governorate_id,
                "name": updated.name,
                "is_active": updated.is_active,
            },
            request=request,
        )
        return Response(
            AdminDistrictSerializer(updated).data,
            status=status.HTTP_200_OK,
        )