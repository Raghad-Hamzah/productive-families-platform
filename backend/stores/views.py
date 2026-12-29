import mimetypes

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from catalog.search_utils import rank_queryset_by_text, score_text_match
from config.exceptions import ConflictError
from interactions.models import (
    ProductLike,
    ProductReport,
    StoreFollow,
)
from notifications.models import Notification
from notifications.services import create_notification
from security.permissions import has_admin_permission_with_2fa

from .activity import record_store_activity
from .analytics import (
    can_view_store_analytics,
    compute_store_analytics_metrics,
    fetch_merchant_insights,
)
from .models import (
    Store,
    StoreActivityLog,
    StoreBlockedUser,
    StoreEmployee,
    StorePaymentAccount,
    VerificationDocument,
)
from .serializers import (
    AdminStoreSerializer,
    EmployeeInvitationRespondSerializer,
    StoreActivityLogSerializer,
    StoreAnalyticsMetricsSerializer,
    StoreBlockedUserCreateSerializer,
    StoreBlockedUserSerializer,
    StoreCreateSerializer,
    StoreEmployeeCandidateSerializer,
    StoreEmployeeInviteSerializer,
    StoreEmployeeSerializer,
    StoreEmployeeUpdateSerializer,
    StoreFollowerSerializer,
    StoreMapSerializer,
    StorePaymentAccountSerializer,
    StorePaymentAccountWriteSerializer,
    StoreReviewSerializer,
    StoreSerializer,
    StoreUpdateSerializer,
    VerificationDocumentCreateSerializer,
    VerificationDocumentReviewSerializer,
    VerificationDocumentSerializer,
)

User = get_user_model()

STORE_MODERATION_EMPLOYEE_PERMISSIONS = {
    "reply_to_conversations",
    "manage_orders",
}


def _prefetched_stores_queryset(queryset=None):
    base = queryset if queryset is not None else Store.objects.all()
    followers_subquery = (
        StoreFollow.objects.filter(store_id=OuterRef("pk"))
        .order_by()
        .values("store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    likes_subquery = (
        ProductLike.objects.filter(product__store_id=OuterRef("pk"))
        .order_by()
        .values("product__store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    return (
        base.select_related("owner", "district__governorate")
        .prefetch_related(
            "verification_documents",
            "payment_accounts",
        )
        .annotate(
            _followers_count=Coalesce(Subquery(followers_subquery), 0),
            _likes_count=Coalesce(Subquery(likes_subquery), 0),
        )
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


def _can_moderate_store_audience(user, store):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if store.owner_id == user.id:
        return True

    employee = StoreEmployee.objects.filter(
        user=user,
        store=store,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
    ).first()
    if employee is None or not isinstance(employee.permissions, list):
        return False
    return bool(
        STORE_MODERATION_EMPLOYEE_PERMISSIONS & set(employee.permissions)
    )


def _require_store_moderation_access(user, store):
    if not _can_moderate_store_audience(user, store):
        raise PermissionDenied(
            "ليس لديك صلاحية إدارة الحظر أو المتابعين لهذا المتجر."
        )


def _require_admin_with_2fa(request, permission_code):
    if not has_admin_permission_with_2fa(request, permission_code):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية إدارية فعالة مع إتمام المصادقة الثنائية (2FA)."
        )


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
        queryset = _prefetched_stores_queryset(
            Store.objects.filter(
                status=Store.Status.APPROVED,
                is_active=True,
            )
        )

        search = (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip()
        if search:
            queryset = rank_queryset_by_text(
                queryset,
                search.lstrip("@"),
                field_names=("name", "description", "username"),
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

        if search:
            return queryset
        return queryset.order_by("-created_at")

    @extend_schema(
        tags=["Stores"],
        summary="عرض المتاجر المعتمدة والفعالة",
        parameters=[
            OpenApiParameter(
                name="search",
                type=str,
                required=False,
                description="بحث بالاسم أو اسم المستخدم أو الوصف",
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
    summary="عرض المتاجر الظاهرة على الخريطة (مع دعم التصفية بالمنتج أو البحث بالصورة)",
    parameters=[
        OpenApiParameter(name="governorate_id", type=int, required=False),
        OpenApiParameter(name="district_id", type=int, required=False),
        OpenApiParameter(name="search", type=str, required=False),
        OpenApiParameter(name="q", type=str, required=False),
        OpenApiParameter(name="product_id", type=int, required=False),
        OpenApiParameter(
            name="product_ids",
            type=str,
            required=False,
            description="معرفات منتجات مفصولة بفاصلة مثل: 1,2,3",
        ),
    ],
)
class StoreMapListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = StoreMapSerializer

    def _parse_product_ids_param(self):
        ids = []
        single_id = _parse_positive_int_query_param(
            self.request,
            "product_id",
        )
        if single_id is not None:
            ids.append(single_id)

        raw_list = self.request.query_params.get("product_ids", "").strip()
        if raw_list:
            for part in raw_list.split(","):
                token = part.strip()
                if not token:
                    continue
                if not token.isdigit() or int(token) < 1:
                    raise serializers.ValidationError(
                        {
                            "product_ids": (
                                "معرفات المنتجات يجب أن تكون أرقاماً صحيحة موجبة مفصولة بفاصلة."
                            )
                        }
                    )
                val = int(token)
                if val not in ids:
                    ids.append(val)
        return ids

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["matched_products_by_store"] = getattr(
            self,
            "_matched_products_by_store",
            {},
        )
        return context

    def get_queryset(self):
        from catalog.models import Product

        queryset = _prefetched_stores_queryset(
            Store.objects.filter(
                status=Store.Status.APPROVED,
                is_active=True,
                show_on_map=True,
                latitude__isnull=False,
                longitude__isnull=False,
            )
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

        requested_product_ids = self._parse_product_ids_param()
        search = (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip()

        matched_by_store = {}
        store_product_scores = {}

        if requested_product_ids:
            products_qs = (
                Product.objects.filter(
                    id__in=requested_product_ids,
                    store__in=queryset,
                    category__is_active=True,
                    is_active=True,
                    availability_status=Product.AvailabilityStatus.ACTIVE,
                )
                .prefetch_related("images")
            )
            order_pos = {pid: idx for idx, pid in enumerate(requested_product_ids)}
            matched_products = sorted(
                list(products_qs),
                key=lambda p: order_pos.get(p.id, 999999),
            )
            for prod in matched_products:
                primary_img = next(
                    (img for img in prod.images.all() if img.is_primary),
                    next(iter(prod.images.all()), None),
                )
                img_url = None
                if primary_img is not None and primary_img.image:
                    raw_url = (
                        primary_img.thumbnail.url
                        if primary_img.thumbnail
                        else primary_img.image.url
                    )
                    img_url = (
                        self.request.build_absolute_uri(raw_url)
                        if self.request
                        else raw_url
                    )
                matched_by_store.setdefault(prod.store_id, []).append(
                    {
                        "id": prod.id,
                        "name": prod.name,
                        "price": f"{prod.price:.2f}",
                        "currency": prod.currency,
                        "primary_image": img_url,
                    }
                )
            queryset = queryset.filter(id__in=list(matched_by_store.keys()))

        if search:
            clean_search = search.lstrip("@")
            product_candidates = (
                Product.objects.filter(
                    store__in=queryset,
                    category__is_active=True,
                    is_active=True,
                    availability_status=Product.AvailabilityStatus.ACTIVE,
                )
                .prefetch_related("images")
            )
            for prod in product_candidates:
                if requested_product_ids and prod.id not in requested_product_ids:
                    continue
                p_score = score_text_match(search, prod.name, prod.description)
                if p_score > 0:
                    prev = store_product_scores.get(prod.store_id, 0.0)
                    store_product_scores[prod.store_id] = max(prev, p_score)
                    if not requested_product_ids:
                        primary_img = next(
                            (img for img in prod.images.all() if img.is_primary),
                            next(iter(prod.images.all()), None),
                        )
                        img_url = None
                        if primary_img is not None and primary_img.image:
                            raw_url = (
                                primary_img.thumbnail.url
                                if primary_img.thumbnail
                                else primary_img.image.url
                            )
                            img_url = (
                                self.request.build_absolute_uri(raw_url)
                                if self.request
                                else raw_url
                            )
                        matched_by_store.setdefault(prod.store_id, []).append(
                            (
                                p_score,
                                {
                                    "id": prod.id,
                                    "name": prod.name,
                                    "price": f"{prod.price:.2f}",
                                    "currency": prod.currency,
                                    "primary_image": img_url,
                                },
                            )
                        )
            if not requested_product_ids:
                for sid, items in matched_by_store.items():
                    items.sort(key=lambda item: -item[0])
                    matched_by_store[sid] = [item[1] for item in items]

            self._matched_products_by_store = matched_by_store
            return rank_queryset_by_text(
                queryset,
                clean_search,
                field_names=("name", "description", "username"),
                extra_id_scores=store_product_scores,
            )

        self._matched_products_by_store = matched_by_store
        return queryset.order_by("-created_at")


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
            _prefetched_stores_queryset(
                Store.objects.filter(
                    Q(owner=user)
                    | Q(
                        employees__user=user,
                        employees__employment_status=(
                            StoreEmployee.EmploymentStatus.ACTIVE
                        ),
                    )
                )
            )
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
        raw_lookup = str(store_id).strip()
        queryset = _prefetched_stores_queryset()
        if raw_lookup.isdigit():
            return get_object_or_404(queryset, pk=int(raw_lookup))

        username = raw_lookup.lstrip("@").strip().lower()
        if not username:
            raise Http404("المتجر غير موجود.")
        return get_object_or_404(queryset, username=username)

    @extend_schema(
        tags=["Stores"],
        summary="عرض تفاصيل متجر بالمعرف أو باسم المستخدم",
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
        updated_store = _prefetched_stores_queryset().get(pk=updated_store.pk)
        record_store_activity(
            store=updated_store,
            actor=request.user,
            action="update_store",
            target_type="Store",
            target_id=updated_store.id,
            details={"fields": sorted(serializer.validated_data.keys())},
        )
        return Response(
            StoreSerializer(updated_store, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class StorePaymentAccountListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StorePaymentAccountWriteSerializer
        return StorePaymentAccountSerializer

    def _get_owner_store(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.owner_id != self.request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه إدارة حسابات التحويل والمدفوعات."
            )
        return store

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.owner_id == self.request.user.id:
            return StorePaymentAccount.objects.filter(store=store).order_by(
                "-created_at"
            )
        if store.status != Store.Status.APPROVED or not store.is_active:
            raise PermissionDenied(
                "لا يمكن عرض حسابات التحويل لمتجر غير معتمد أو غير نشط."
            )
        return StorePaymentAccount.objects.filter(
            store=store,
            is_active=True,
        ).order_by("-created_at")

    @extend_schema(
        tags=["Store Payment Accounts"],
        summary="عرض حسابات التحويل البنكي الخاصة بالمتجر (الفعالة للمسجلين، والكل للمالك)",
        responses={200: StorePaymentAccountSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Store Payment Accounts"],
        summary="إضافة حساب تحويل بنكي أو محفظة للمتجر (للمالك فقط)",
        request=StorePaymentAccountWriteSerializer,
        responses={201: StorePaymentAccountSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = self._get_owner_store()
        serializer = StorePaymentAccountWriteSerializer(
            data=request.data,
            context={"store": store},
        )
        serializer.is_valid(raise_exception=True)
        account = serializer.save()
        record_store_activity(
            store=store,
            actor=request.user,
            action="create_payment_account",
            target_type="StorePaymentAccount",
            target_id=account.id,
            details={"provider_name": account.provider_name},
        )
        return Response(
            StorePaymentAccountSerializer(account).data,
            status=status.HTTP_201_CREATED,
        )


@extend_schema(
    tags=["Store Payment Accounts"],
    summary="عرض حسابات التحويل البنكي النشطة للمتجر عند إتمام الدفع (للمستخدمين المسجلين)",
    responses={200: StorePaymentAccountSerializer(many=True)},
)
class StorePaymentAccountCheckoutListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StorePaymentAccountSerializer

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.status != Store.Status.APPROVED or not store.is_active:
            raise PermissionDenied(
                "لا يمكن عرض حسابات التحويل لمتجر غير معتمد أو غير نشط."
            )
        return StorePaymentAccount.objects.filter(
            store=store,
            is_active=True,
        ).order_by("-created_at")


class StorePaymentAccountDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_owner_account(self, request, store_id, account_id):
        store = get_object_or_404(Store, pk=store_id)
        if store.owner_id != request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه تعديل أو حذف حسابات التحويل."
            )
        account = get_object_or_404(
            StorePaymentAccount,
            pk=account_id,
            store=store,
        )
        return account

    @extend_schema(
        tags=["Store Payment Accounts"],
        summary="تعديل حساب تحويل بنكي للمتجر (للمالك فقط)",
        request=StorePaymentAccountWriteSerializer,
        responses={200: StorePaymentAccountSerializer},
    )
    def patch(self, request, store_id, account_id):
        account = self._get_owner_account(request, store_id, account_id)
        serializer = StorePaymentAccountWriteSerializer(
            instance=account,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_account = serializer.save()
        record_store_activity(
            store=updated_account.store,
            actor=request.user,
            action="update_payment_account",
            target_type="StorePaymentAccount",
            target_id=updated_account.id,
            details={"provider_name": updated_account.provider_name},
        )
        return Response(
            StorePaymentAccountSerializer(updated_account).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Store Payment Accounts"],
        summary="حذف حساب تحويل بنكي للمتجر (للمالك فقط)",
        responses={204: None},
    )
    def delete(self, request, store_id, account_id):
        account = self._get_owner_account(request, store_id, account_id)
        deleted_id = account.id
        provider_name = account.provider_name
        store = account.store
        account.delete()
        record_store_activity(
            store=store,
            actor=request.user,
            action="delete_payment_account",
            target_type="StorePaymentAccount",
            target_id=deleted_id,
            details={"provider_name": provider_name},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class StoreVerificationDocumentListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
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
        return (
            VerificationDocument.objects.filter(store=store)
            .select_related("store")
            .order_by("-created_at")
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
        summary="رفع/إضافة وثيقة تحقق اختيارية للمتجر (ملف أو رابط أو ملاحظة — بحد 5 نشطة)",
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
        record_store_activity(
            store=store,
            actor=request.user,
            action="upload_verification_document",
            target_type="VerificationDocument",
            target_id=document.id,
            details={"document_type": document.document_type},
        )
        return Response(
            VerificationDocumentSerializer(
                document,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class StoreVerificationDocumentDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Verification Documents"],
        summary="حذف وثيقة تحقق غير معتمدة (مرفوضة أو معلقة) لإعادة المحاولة",
        responses={204: None},
    )
    def delete(self, request, store_id, document_id):
        store = get_object_or_404(Store, pk=store_id)
        if store.owner_id != request.user.id:
            raise PermissionDenied("فقط مالك المتجر يمكنه حذف وثائق متجره.")

        document = get_object_or_404(
            VerificationDocument,
            pk=document_id,
            store=store,
        )
        if document.status == VerificationDocument.Status.APPROVED:
            raise ConflictError("لا يمكن حذف وثيقة تحقق معتمدة.")

        deleted_id = document.id
        doc_type = document.document_type
        file_name = document.file.name if document.file else ""
        file_storage = document.file.storage if document.file else None
        document.delete()
        if file_name and file_storage and file_storage.exists(file_name):
            file_storage.delete(file_name)

        record_store_activity(
            store=store,
            actor=request.user,
            action="delete_verification_document",
            target_type="VerificationDocument",
            target_id=deleted_id,
            details={"document_type": doc_type},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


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
        return FileResponse(
            document.file.open("rb"),
            content_type=content_type or "application/octet-stream",
        )


class StoreEmployeeListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreEmployeeInviteSerializer
        return StoreEmployeeSerializer

    def _get_owner_store(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.owner_id != self.request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه عرض أو دعوة موظفي المتجر."
            )
        return store

    def get_queryset(self):
        store = self._get_owner_store()
        return (
            StoreEmployee.objects.filter(store=store)
            .select_related("user", "store__owner")
            .order_by("-created_at")
        )

    @extend_schema(
        tags=["Store Employees"],
        summary="عرض موظفي المتجر (للمالك فقط)",
        responses={200: StoreEmployeeSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Store Employees"],
        summary="دعوة موظف للمتجر عبر البريد الإلكتروني (للمالك فقط)",
        request=StoreEmployeeInviteSerializer,
        responses={201: StoreEmployeeSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = self._get_owner_store()
        serializer = StoreEmployeeInviteSerializer(
            data=request.data,
            context={"store": store, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        employee = serializer.save()
        record_store_activity(
            store=store,
            actor=request.user,
            action="invite_employee",
            target_type="StoreEmployee",
            target_id=employee.id,
            details={
                "employee_email": employee.user.email,
                "employee_name": employee.user.full_name,
                "permissions": employee.permissions,
            },
        )
        return Response(
            StoreEmployeeSerializer(employee).data,
            status=status.HTTP_201_CREATED,
        )


@extend_schema(
    tags=["Store Employees"],
    summary="البحث عن مرشحين لدعوتهم كموظفين بالمتجر بالبريد أو اليوزر أو الاسم (للمالك فقط)",
    parameters=[
        OpenApiParameter(
            name="q",
            type=str,
            required=False,
            description="بحث بالبريد الإلكتروني أو اسم المستخدم أو الاسم الكامل",
        ),
    ],
    responses={200: StoreEmployeeCandidateSerializer(many=True)},
)
class StoreEmployeeCandidateListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StoreEmployeeCandidateSerializer

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.owner_id != self.request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه البحث عن مرشحي التوظيف لمتجره."
            )

        active_emp_user_ids = StoreEmployee.objects.filter(
            store=store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
        ).values_list("user_id", flat=True)

        queryset = (
            User.objects.filter(is_active=True)
            .exclude(pk=store.owner_id)
            .exclude(pk__in=active_emp_user_ids)
        )

        q = (self.request.query_params.get("q") or "").strip()
        if q:
            cleaned_q = q.lstrip("@").strip()
            name_or_email_q = Q(email__icontains=q) | Q(full_name__icontains=q)
            if cleaned_q:
                name_or_email_q |= Q(username__icontains=cleaned_q) | Q(
                    stores__username__icontains=cleaned_q
                )
            queryset = queryset.filter(name_or_email_q).distinct()

        return queryset.order_by("full_name", "id")


@extend_schema(
    tags=["Store Activity Logs"],
    summary="عرض سجل نشاطات المالك والموظفين داخل المتجر مترجماً بالعربية (للمالك فقط)",
    parameters=[
        OpenApiParameter(
            name="actor_id",
            type=int,
            required=False,
            description="تصفية السجلات حسب معرف المنفذ (موظف أو مالك)",
        ),
        OpenApiParameter(
            name="user_id",
            type=int,
            required=False,
            description="مرادف لـ actor_id لتصفية السجلات حسب معرف المنفذ",
        ),
    ],
    responses={200: StoreActivityLogSerializer(many=True)},
)
class StoreActivityLogListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StoreActivityLogSerializer

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if store.owner_id != self.request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه استعراض سجل نشاطات المتجر."
            )

        queryset = StoreActivityLog.objects.filter(store=store).select_related(
            "actor"
        )
        actor_id = _parse_positive_int_query_param(self.request, "actor_id")
        if actor_id is None:
            actor_id = _parse_positive_int_query_param(self.request, "user_id")
        if actor_id is not None:
            queryset = queryset.filter(actor_id=actor_id)
        return queryset.order_by("-created_at", "-id")


class StoreEmployeeLeaveView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Employees"],
        summary="استقالة/خروج الموظف النشط من المتجر وتغيير حالته إلى ended",
        request=None,
        responses={200: StoreEmployeeSerializer},
    )
    def post(self, request, store_id):
        store = get_object_or_404(Store, pk=store_id)
        employee = get_object_or_404(
            StoreEmployee.objects.select_related("user", "store__owner"),
            store=store,
            user=request.user,
        )
        if employee.employment_status != StoreEmployee.EmploymentStatus.ACTIVE:
            raise ConflictError(
                "يمكن فقط للموظف النشط إنهاء ارتباطه بالمتجر."
            )

        employee.employment_status = StoreEmployee.EmploymentStatus.ENDED
        employee.save(update_fields=["employment_status", "updated_at"])
        return Response(
            StoreEmployeeSerializer(employee).data,
            status=status.HTTP_200_OK,
        )


class StoreEmployeeDetailUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Employees"],
        summary="تعديل صلاحيات أو حالة موظف بالمتجر (للمالك فقط)",
        request=StoreEmployeeUpdateSerializer,
        responses={200: StoreEmployeeSerializer},
    )
    def patch(self, request, store_id, employee_id):
        store = get_object_or_404(Store, pk=store_id)
        if store.owner_id != request.user.id:
            raise PermissionDenied(
                "فقط مالك المتجر يمكنه تعديل صلاحيات أو حالة الموظف."
            )

        employee = get_object_or_404(
            StoreEmployee.objects.select_related("user", "store__owner"),
            pk=employee_id,
            store=store,
        )
        serializer = StoreEmployeeUpdateSerializer(
            instance=employee,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_employee = serializer.save()
        record_store_activity(
            store=store,
            actor=request.user,
            action="update_employee",
            target_type="StoreEmployee",
            target_id=updated_employee.id,
            details={
                "employee_email": updated_employee.user.email,
                "employment_status": updated_employee.employment_status,
                "permissions": updated_employee.permissions,
            },
        )
        return Response(
            StoreEmployeeSerializer(updated_employee).data,
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Store Employees"],
    summary="عرض دعوات التوظيف الخاصة بالمستخدم الحالي",
    parameters=[
        OpenApiParameter(
            name="status",
            type=str,
            required=False,
            description="تصفية حسب حالة الدعوة (pending, active, ...)",
        ),
    ],
)
class EmployeeInvitationListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StoreEmployeeSerializer

    def get_queryset(self):
        queryset = StoreEmployee.objects.filter(
            user=self.request.user
        ).select_related("user", "store__owner")

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            valid_statuses = set(StoreEmployee.EmploymentStatus.values)
            if status_filter not in valid_statuses:
                raise serializers.ValidationError(
                    {"status": "حالة التوظيف غير صالحة."}
                )
            queryset = queryset.filter(employment_status=status_filter)

        return queryset.order_by("-created_at")


class EmployeeInvitationRespondView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Employees"],
        summary="قبول أو رفض دعوة توظيف من قِبل الموظف المدعو",
        request=EmployeeInvitationRespondSerializer,
        responses={200: StoreEmployeeSerializer},
    )
    def post(self, request, employee_id):
        employee = get_object_or_404(
            StoreEmployee.objects.select_related("user", "store__owner"),
            pk=employee_id,
        )
        if employee.user_id != request.user.id:
            raise PermissionDenied(
                "فقط المستخدم المدعو يمكنه الرد على هذه الدعوة."
            )

        serializer = EmployeeInvitationRespondSerializer(
            instance=employee,
            data=request.data,
        )
        serializer.is_valid(raise_exception=True)
        updated_employee = serializer.save()
        return Response(
            StoreEmployeeSerializer(updated_employee).data,
            status=status.HTTP_200_OK,
        )


class StoreBlockListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreBlockedUserCreateSerializer
        return StoreBlockedUserSerializer

    def _get_store_with_access(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        _require_store_moderation_access(self.request.user, store)
        return store

    def get_queryset(self):
        store = self._get_store_with_access()
        return (
            StoreBlockedUser.objects.filter(store=store)
            .select_related("user")
            .order_by("-created_at")
        )

    @extend_schema(
        tags=["Store Moderation"],
        summary="عرض قائمة المستخدمين المحظورين من المتجر (للمالك أو المخوّل)",
        responses={200: StoreBlockedUserSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Store Moderation"],
        summary="حظر مستخدم من المتجر مع إزالة متابعته تلقائياً",
        request=StoreBlockedUserCreateSerializer,
        responses={201: StoreBlockedUserSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = self._get_store_with_access()
        serializer = StoreBlockedUserCreateSerializer(
            data=request.data,
            context={"store": store, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        block = serializer.save()
        record_store_activity(
            store=store,
            actor=request.user,
            action="block_user",
            target_type="StoreBlockedUser",
            target_id=block.user_id,
            details={"blocked_user_email": block.user.email},
        )
        return Response(
            StoreBlockedUserSerializer(block).data,
            status=status.HTTP_201_CREATED,
        )


class StoreBlockDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Moderation"],
        summary="فك حظر مستخدم عن المتجر (للمالك أو المخوّل)",
        responses={204: None},
    )
    def delete(self, request, store_id, user_id):
        store = get_object_or_404(Store, pk=store_id)
        _require_store_moderation_access(request.user, store)

        block = get_object_or_404(
            StoreBlockedUser.objects.select_related("user"),
            store=store,
            user_id=user_id,
        )
        blocked_email = block.user.email
        block.delete()
        record_store_activity(
            store=store,
            actor=request.user,
            action="unblock_user",
            target_type="StoreBlockedUser",
            target_id=user_id,
            details={"unblocked_user_email": blocked_email},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class StoreFollowerListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StoreFollowerSerializer

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        _require_store_moderation_access(self.request.user, store)
        return (
            StoreFollow.objects.filter(store=store)
            .select_related("user")
            .order_by("-created_at", "-id")
        )

    @extend_schema(
        tags=["Store Moderation"],
        summary="عرض قائمة متابعي المتجر (للمالك أو المخوّل)",
        responses={200: StoreFollowerSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class StoreFollowerRemoveView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Moderation"],
        summary="إزالة متابع من المتجر دون حظره (للمالك أو المخوّل)",
        responses={204: None},
    )
    def delete(self, request, store_id, user_id):
        store = get_object_or_404(Store, pk=store_id)
        _require_store_moderation_access(request.user, store)

        follow = get_object_or_404(
            StoreFollow.objects.select_related("user"),
            store=store,
            user_id=user_id,
        )
        follower_email = follow.user.email
        follow.delete()
        record_store_activity(
            store=store,
            actor=request.user,
            action="remove_follower",
            target_type="StoreFollow",
            target_id=user_id,
            details={"follower_email": follower_email},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminStoreListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AdminStoreSerializer

    def get_queryset(self):
        _require_admin_with_2fa(self.request, "manage_stores")

        pending_reports_subquery = (
            ProductReport.objects.filter(
                product__store_id=OuterRef("pk"),
                status=ProductReport.Status.PENDING,
            )
            .order_by()
            .values("product__store_id")
            .annotate(total=Count("id"))
            .values("total")[:1]
        )
        queryset = _prefetched_stores_queryset().annotate(
            _pending_reports_count=Coalesce(
                Subquery(pending_reports_subquery),
                0,
            )
        )

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(Store.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة المتجر غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(username__icontains=search.lstrip("@"))
            )

        district_id = _parse_positive_int_query_param(
            self.request,
            "district_id",
        )
        if district_id is not None:
            queryset = queryset.filter(district_id=district_id)

        return queryset.order_by("-created_at")

    @extend_schema(
        tags=["Admin Stores"],
        summary="عرض المتاجر للمراجعة الإدارية (manage_stores + 2FA)",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
            OpenApiParameter(name="search", type=str, required=False),
            OpenApiParameter(name="district_id", type=int, required=False),
        ],
        responses={200: AdminStoreSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AdminStoreReviewView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Stores"],
        summary="مراجعة متجر (اعتماد / رفض / إيقاف) مع التسجيل في AuditLog",
        request=StoreReviewSerializer,
        responses={200: AdminStoreSerializer},
    )
    def post(self, request, store_id):
        _require_admin_with_2fa(request, "manage_stores")

        store = get_object_or_404(
            _prefetched_stores_queryset(),
            pk=store_id,
        )
        if store.owner_id == request.user.id:
            raise PermissionDenied(
                "لا يمكن لمالك المتجر مراجعة أو اعتماد متجره بنفسه."
            )

        serializer = StoreReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["status"]
        review_note = serializer.validated_data.get("review_note", "").strip()
        previous_status = store.status

        action_map = {
            Store.Status.APPROVED: "approve_store",
            Store.Status.REJECTED: "reject_store",
            Store.Status.SUSPENDED: "suspend_store",
        }

        with transaction.atomic():
            store.status = new_status
            store.save(update_fields=["status", "updated_at"])
            record_audit_log(
                actor=request.user,
                action=action_map[new_status],
                target_type="Store",
                target_id=store.id,
                metadata={
                    "previous_status": previous_status,
                    "new_status": new_status,
                    "review_note": review_note,
                },
                request=request,
            )
            if new_status == Store.Status.APPROVED:
                create_notification(
                    recipient=store.owner,
                    notification_type=Notification.NotificationType.STORE_APPROVED,
                    title="تم اعتماد متجرك",
                    body=(
                        f"تهانينا! تم اعتماد المتجر «{store.name}» وأصبح ظاهراً للعملاء."
                        + (f"\nملاحظة الإدارة: {review_note}" if review_note else "")
                    ),
                    related_object_type="Store",
                    related_object_id=store.id,
                    actor=request.user,
                )
            elif new_status in {Store.Status.REJECTED, Store.Status.SUSPENDED}:
                title = (
                    "تم رفض طلب المتجر"
                    if new_status == Store.Status.REJECTED
                    else "تم إيقاف المتجر مؤقتاً"
                )
                body = (
                    f"تم تحديث حالة المتجر «{store.name}» إلى: "
                    f"{'مرفوض' if new_status == Store.Status.REJECTED else 'موقوف'}."
                    + (f"\nالسبب/الملاحظة: {review_note}" if review_note else "")
                )
                create_notification(
                    recipient=store.owner,
                    notification_type=Notification.NotificationType.STORE_REJECTED,
                    title=title,
                    body=body,
                    related_object_type="Store",
                    related_object_id=store.id,
                    actor=request.user,
                )

        return Response(
            AdminStoreSerializer(store, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class AdminVerificationDocumentListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = VerificationDocumentSerializer

    def get_queryset(self):
        _require_admin_with_2fa(
            self.request,
            "manage_verification_documents",
        )

        queryset = VerificationDocument.objects.select_related("store")

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(VerificationDocument.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة الوثيقة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        store_id = _parse_positive_int_query_param(self.request, "store_id")
        if store_id is not None:
            queryset = queryset.filter(store_id=store_id)

        return queryset.order_by("-created_at")

    @extend_schema(
        tags=["Admin Verification Documents"],
        summary="عرض وثائق التحقق للمراجعة الإدارية (manage_verification_documents + 2FA)",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
            OpenApiParameter(name="store_id", type=int, required=False),
        ],
        responses={200: VerificationDocumentSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AdminVerificationDocumentReviewView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Verification Documents"],
        summary="مراجعة وثيقة تحقق (اعتماد / رفض) مع التسجيل في AuditLog",
        request=VerificationDocumentReviewSerializer,
        responses={200: VerificationDocumentSerializer},
    )
    def post(self, request, document_id):
        _require_admin_with_2fa(request, "manage_verification_documents")

        document = get_object_or_404(
            VerificationDocument.objects.select_related("store"),
            pk=document_id,
        )
        if document.store.owner_id == request.user.id:
            raise PermissionDenied(
                "لا يمكن لمالك المتجر اعتماد أو مراجعة وثائق متجره بنفسه."
            )

        serializer = VerificationDocumentReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["status"]
        review_note = serializer.validated_data.get("review_note", "").strip()
        previous_status = document.status

        action_map = {
            VerificationDocument.Status.APPROVED: "approve_verification_document",
            VerificationDocument.Status.REJECTED: "reject_verification_document",
        }

        with transaction.atomic():
            document.status = new_status
            document.review_note = review_note
            document.reviewed_by = request.user
            document.reviewed_at = timezone.now()
            document.full_clean()
            document.save()

            record_audit_log(
                actor=request.user,
                action=action_map[new_status],
                target_type="VerificationDocument",
                target_id=document.id,
                metadata={
                    "store_id": document.store_id,
                    "previous_status": previous_status,
                    "new_status": new_status,
                    "review_note": review_note,
                },
                request=request,
            )
            doc_notif_type = (
                Notification.NotificationType.STORE_APPROVED
                if new_status == VerificationDocument.Status.APPROVED
                else Notification.NotificationType.STORE_REJECTED
            )
            doc_title = (
                "تم اعتماد وثيقة التوثيق"
                if new_status == VerificationDocument.Status.APPROVED
                else "تم رفض وثيقة التوثيق"
            )
            doc_body = (
                f"تم {'اعتماد' if new_status == VerificationDocument.Status.APPROVED else 'رفض'} "
                f"وثيقة التحقق لمتجر «{document.store.name}»."
                + (f"\nملاحظة المراجعة: {review_note}" if review_note else "")
            )
            create_notification(
                recipient=document.store.owner,
                notification_type=doc_notif_type,
                title=doc_title,
                body=doc_body,
                related_object_type="VerificationDocument",
                related_object_id=document.id,
                actor=request.user,
            )

        return Response(
            VerificationDocumentSerializer(
                document,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )


class StoreAnalyticsMetricsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Analytics"],
        summary="عرض مؤشرات المتجر المحسوبة من قاعدة البيانات (للمالك أو view_analytics)",
        responses={200: StoreAnalyticsMetricsSerializer},
    )
    def get(self, request, store_id):
        store = get_object_or_404(Store, pk=store_id)
        if not can_view_store_analytics(request.user, store):
            raise PermissionDenied(
                "ليس لديك صلاحية عرض تحليلات ومؤشرات هذا المتجر."
            )

        metrics = compute_store_analytics_metrics(store)
        metrics["insights"] = fetch_merchant_insights(metrics)
        serializer = StoreAnalyticsMetricsSerializer(metrics)
        return Response(serializer.data, status=status.HTTP_200_OK)