import mimetypes

from django.db.models import Q
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from security.permissions import has_admin_permission_with_2fa

from .models import Store, StoreEmployee, VerificationDocument
from .serializers import (
    StoreCreateSerializer,
    StoreSerializer,
    StoreUpdateSerializer,
    VerificationDocumentCreateSerializer,
    VerificationDocumentSerializer,
)


def _parse_positive_int_query_param(request, param_name):
    raw_value = request.query_params.get(param_name)
    if raw_value in (None, ""):
        return None
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError) as exc:
        raise serializers.ValidationError(
            {param_name: "يجب أن يكون المعرف رقماً صحيحاً موجباً."}
        ) from exc
    if parsed <= 0:
        raise serializers.ValidationError(
            {param_name: "يجب أن يكون المعرف رقماً صحيحاً موجباً."}
        )
    return parsed


def _can_view_store(request, store):
    if store.status == Store.Status.APPROVED and store.is_active:
        return True

    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return False

    if store.owner_id == user.id:
        return True

    if StoreEmployee.objects.filter(
        user=user,
        store=store,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
    ).exists():
        return True

    return has_admin_permission_with_2fa(request, "manage_stores")


class StoreListCreateView(generics.ListCreateAPIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreCreateSerializer
        return StoreSerializer

    def get_queryset(self):
        queryset = Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        ).select_related("owner", "district__governorate")

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(description__icontains=search)
            )

        district_id = _parse_positive_int_query_param(
            self.request,
            "district_id",
        )
        if district_id is not None:
            queryset = queryset.filter(district_id=district_id)

        governorate_id = _parse_positive_int_query_param(
            self.request,
            "governorate_id",
        )
        if governorate_id is not None:
            queryset = queryset.filter(district__governorate_id=governorate_id)

        return queryset.order_by("-created_at")

    @extend_schema(
        tags=["Stores"],
        summary="عرض المتاجر المعتمدة والفعالة",
        parameters=[
            OpenApiParameter(
                name="search",
                type=str,
                required=False,
                description="بحث بالاسم أو الوصف",
            ),
            OpenApiParameter(
                name="district_id",
                type=int,
                required=False,
                description="تصفية حسب المديرية",
            ),
            OpenApiParameter(
                name="governorate_id",
                type=int,
                required=False,
                description="تصفية حسب المحافظة",
            ),
        ],
        responses={200: StoreSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Stores"],
        summary="إنشاء طلب متجر جديد بحالة pending",
        request=StoreCreateSerializer,
        responses={201: StoreSerializer},
    )
    def post(self, request, *args, **kwargs):
        serializer = StoreCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        store = serializer.save()
        return Response(
            StoreSerializer(store, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


@extend_schema(
    tags=["Stores"],
    summary="عرض متاجر المستخدم الحالي (المملوكة أو التي يعمل بها)",
)
class MyStoresListView(generics.ListAPIView):
    serializer_class = StoreSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        return (
            Store.objects.filter(
                Q(owner=user)
                | Q(
                    employees__user=user,
                    employees__employment_status=(
                        StoreEmployee.EmploymentStatus.ACTIVE
                    ),
                )
            )
            .select_related("owner", "district__governorate")
            .distinct()
            .order_by("-created_at")
        )


class StoreDetailView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsAuthenticated()]
        return [AllowAny()]

    def _get_store(self, store_id):
        return get_object_or_404(
            Store.objects.select_related("owner", "district__governorate"),
            pk=store_id,
        )

    @extend_schema(
        tags=["Stores"],
        summary="عرض تفاصيل متجر",
        responses={200: StoreSerializer},
    )
    def get(self, request, store_id):
        store = self._get_store(store_id)
        if not _can_view_store(request, store):
            raise Http404("المتجر غير موجود.")
        return Response(
            StoreSerializer(store, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Stores"],
        summary="تعديل بيانات المتجر (للمالك فقط)",
        request=StoreUpdateSerializer,
        responses={200: StoreSerializer},
    )
    def patch(self, request, store_id):
        store = self._get_store(store_id)
        if store.owner_id != request.user.id:
            raise PermissionDenied("فقط مالك المتجر يمكنه تعديل بيانات المتجر.")

        serializer = StoreUpdateSerializer(
            instance=store,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_store = serializer.save()
        return Response(
            StoreSerializer(updated_store, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class StoreVerificationDocumentListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    serializer_class = VerificationDocumentSerializer

    def _get_store(self):
        return get_object_or_404(Store, pk=self.kwargs["store_id"])

    def _check_get_access(self, request, store):
        if store.owner_id == request.user.id:
            return
        if has_admin_permission_with_2fa(
            request,
            "manage_verification_documents",
        ):
            return
        raise PermissionDenied(
            "ليس لديك صلاحية للوصول إلى وثائق التحقق الخاصة بهذا المتجر."
        )

    def get_queryset(self):
        store = self._get_store()
        self._check_get_access(self.request, store)
        return VerificationDocument.objects.filter(store=store).order_by(
            "-created_at"
        )

    @extend_schema(
        tags=["Verification Documents"],
        summary="عرض وثائق التحقق الخاصة بالمتجر",
        responses={200: VerificationDocumentSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Verification Documents"],
        summary="رفع وثيقة تحقق للمتجر (للمالك فقط)",
        request=VerificationDocumentCreateSerializer,
        responses={201: VerificationDocumentSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = self._get_store()
        if store.owner_id != request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه رفع وثائق التحقق."
            )

        serializer = VerificationDocumentCreateSerializer(
            data=request.data,
            context={"store": store, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        document = serializer.save()
        return Response(
            VerificationDocumentSerializer(
                document,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class VerificationDocumentFileView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Verification Documents"],
        summary="تنزيل/عرض ملف وثيقة التحقق المحمي",
        responses={(200, "application/octet-stream"): OpenApiTypes.BINARY},
    )
    def get(self, request, document_id):
        document = get_object_or_404(
            VerificationDocument.objects.select_related("store"),
            pk=document_id,
        )
        is_owner = document.store.owner_id == request.user.id
        is_authorized_admin = has_admin_permission_with_2fa(
            request,
            "manage_verification_documents",
        )
        if not (is_owner or is_authorized_admin):
            raise PermissionDenied(
                "ليس لديك صلاحية للوصول إلى ملف وثيقة التحقق."
            )

        if not document.file or not document.file.storage.exists(
            document.file.name
        ):
            raise Http404("ملف الوثيقة غير موجود.")

        content_type, _ = mimetypes.guess_type(document.file.name)
        response = FileResponse(
            document.file.open("rb"),
            content_type=content_type or "application/octet-stream",
        )
        response["X-Content-Type-Options"] = "nosniff"
        return response