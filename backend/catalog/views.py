from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from security.permissions import has_admin_permission_with_2fa

from .models import Category
from .serializers import CategorySerializer, CategoryWriteSerializer


def _require_manage_products_admin_with_2fa(request):
    if not has_admin_permission_with_2fa(request, "manage_products"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_products مع إتمام المصادقة الثنائية (2FA)."
        )


class CategoryListCreateView(generics.ListCreateAPIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return CategoryWriteSerializer
        return CategorySerializer

    def get_queryset(self):
        is_authorized_admin = has_admin_permission_with_2fa(
            self.request,
            "manage_products",
        )
        queryset = (
            Category.objects.all()
            if is_authorized_admin
            else Category.objects.filter(is_active=True)
        )

        is_active_param = (
            self.request.query_params.get("is_active", "").strip().lower()
        )
        if is_active_param in {"true", "false"}:
            queryset = queryset.filter(is_active=(is_active_param == "true"))

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(description__icontains=search)
            )

        return queryset.order_by("name")

    @extend_schema(
        tags=["Categories"],
        summary="عرض التصنيفات (الفعالة للعامة، والكل للمشرف المخوّل)",
        parameters=[
            OpenApiParameter(name="search", type=str, required=False),
            OpenApiParameter(name="is_active", type=bool, required=False),
        ],
        responses={200: CategorySerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Categories"],
        summary="إضافة تصنيف جديد (للمشرف المخوّل manage_products + 2FA)",
        request=CategoryWriteSerializer,
        responses={201: CategorySerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_manage_products_admin_with_2fa(request)

        serializer = CategoryWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            category = serializer.save()
            record_audit_log(
                actor=request.user,
                action="create_category",
                target_type="Category",
                target_id=category.id,
                metadata={
                    "name": category.name,
                    "is_active": category.is_active,
                },
                request=request,
            )

        return Response(
            CategorySerializer(category).data,
            status=status.HTTP_201_CREATED,
        )


class CategoryDetailUpdateView(APIView):
    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsAuthenticated()]
        return [AllowAny()]

    @extend_schema(
        tags=["Categories"],
        summary="عرض تفاصيل تصنيف",
        responses={200: CategorySerializer},
    )
    def get(self, request, category_id):
        category = get_object_or_404(Category, pk=category_id)
        if not category.is_active and not has_admin_permission_with_2fa(
            request,
            "manage_products",
        ):
            raise Http404("التصنيف غير موجود.")
        return Response(
            CategorySerializer(category).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Categories"],
        summary="تعديل تصنيف (للمشرف المخوّل manage_products + 2FA)",
        request=CategoryWriteSerializer,
        responses={200: CategorySerializer},
    )
    def patch(self, request, category_id):
        _require_manage_products_admin_with_2fa(request)

        category = get_object_or_404(Category, pk=category_id)
        serializer = CategoryWriteSerializer(
            instance=category,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            updated_category = serializer.save()
            record_audit_log(
                actor=request.user,
                action="update_category",
                target_type="Category",
                target_id=updated_category.id,
                metadata={
                    "name": updated_category.name,
                    "is_active": updated_category.is_active,
                },
                request=request,
            )

        return Response(
            CategorySerializer(updated_category).data,
            status=status.HTTP_200_OK,
        )