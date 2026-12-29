from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Subquery
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from catalog.models import Product
from catalog.permissions import get_public_products_queryset_filter
from catalog.serializers import ProductSerializer
from config.exceptions import ConflictError
from orders.models import Order, OrderItem
from security.permissions import has_admin_permission_with_2fa
from stores.models import Store, StoreBlockedUser
from stores.serializers import StoreSerializer
from stores.views import (
    _parse_positive_int_query_param,
    _prefetched_stores_queryset,
)

from .models import (
    ProductComment,
    ProductFavorite,
    ProductLike,
    ProductReport,
    StoreFollow,
)
from .serializers import (
    FavoritesSyncResponseSerializer,
    FavoritesSyncSerializer,
    FavoriteToggleResponseSerializer,
    ProductCommentCreateSerializer,
    ProductCommentSerializer,
    ProductLikeResponseSerializer,
    ProductReportCreateSerializer,
    ProductReportReviewSerializer,
    ProductReportSerializer,
    StoreFollowResponseSerializer,
)


def _get_public_product_or_404(product_id):
    return get_object_or_404(
        Product.objects.filter(get_public_products_queryset_filter())
        .select_related("store__district__governorate", "category")
        .prefetch_related("images"),
        pk=product_id,
    )


def _ensure_not_blocked_from_store(user, store):
    if StoreBlockedUser.objects.filter(store=store, user=user).exists():
        raise PermissionDenied(
            "لا يمكنك التفاعل مع هذا المتجر لأنك محظور منه."
        )


@extend_schema(
    tags=["Favorites"],
    summary="عرض قائمة المنتجات المفضلة للمستخدم الحالي (المنتجات الصالحة للعرض فقط)",
)
class FavoriteProductListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductSerializer

    def get_queryset(self):
        return (
            Product.objects.filter(
                get_public_products_queryset_filter(),
                favorites__user=self.request.user,
            )
            .select_related("store__district__governorate", "category")
            .prefetch_related("images")
            .order_by("-favorites__created_at", "-id")
        )


class ProductFavoriteToggleView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Favorites"],
        summary="إضافة منتج إلى المفضلة",
        request=None,
        responses={
            200: FavoriteToggleResponseSerializer,
            201: FavoriteToggleResponseSerializer,
        },
    )
    def post(self, request, product_id):
        product = _get_public_product_or_404(product_id)
        _, created = ProductFavorite.objects.get_or_create(
            user=request.user,
            product=product,
        )
        return Response(
            {"product_id": product.id, "is_favorited": True},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Favorites"],
        summary="إزالة منتج من المفضلة",
        responses={200: FavoriteToggleResponseSerializer},
    )
    def delete(self, request, product_id):
        product = get_object_or_404(Product, pk=product_id)
        ProductFavorite.objects.filter(
            user=request.user,
            product=product,
        ).delete()
        return Response(
            {"product_id": product.id, "is_favorited": False},
            status=status.HTTP_200_OK,
        )


class FavoritesSyncView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Favorites"],
        summary="مزامنة مفضلة الزائر من localStorage بعد تسجيل الدخول أو إنشاء الحساب",
        request=FavoritesSyncSerializer,
        responses={200: FavoritesSyncResponseSerializer},
    )
    def post(self, request):
        serializer = FavoritesSyncSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        unique_ids = list(
            dict.fromkeys(serializer.validated_data["product_ids"])
        )
        valid_products = list(
            Product.objects.filter(
                get_public_products_queryset_filter(),
                id__in=unique_ids,
            ).only("id")
        )
        valid_ids_set = {p.id for p in valid_products}
        skipped_ids = [pid for pid in unique_ids if pid not in valid_ids_set]

        with transaction.atomic():
            existing_ids = set(
                ProductFavorite.objects.filter(
                    user=request.user,
                    product_id__in=valid_ids_set,
                ).values_list("product_id", flat=True)
            )
            to_create = [
                ProductFavorite(user=request.user, product_id=pid)
                for pid in unique_ids
                if pid in valid_ids_set and pid not in existing_ids
            ]
            if to_create:
                ProductFavorite.objects.bulk_create(
                    to_create,
                    ignore_conflicts=True,
                )

        user_favorites = list(
            Product.objects.filter(
                get_public_products_queryset_filter(),
                favorites__user=request.user,
            )
            .select_related("store__district__governorate", "category")
            .prefetch_related("images")
            .order_by("-favorites__created_at", "-id")
        )

        return Response(
            {
                "synced_count": len(to_create),
                "already_favorited_count": len(existing_ids),
                "skipped_ids": skipped_ids,
                "total_favorites": len(user_favorites),
                "results": ProductSerializer(
                    user_favorites,
                    many=True,
                    context={"request": request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class ProductLikeToggleView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Interactions"],
        summary="الإعجاب بمنتج مع إرجاع عدد الإعجابات المحسوب لحظياً",
        request=None,
        responses={
            200: ProductLikeResponseSerializer,
            201: ProductLikeResponseSerializer,
        },
    )
    def post(self, request, product_id):
        product = _get_public_product_or_404(product_id)
        _, created = ProductLike.objects.get_or_create(
            user=request.user,
            product=product,
        )
        likes_count = ProductLike.objects.filter(product=product).count()
        store_likes_count = ProductLike.objects.filter(
            product__store_id=product.store_id
        ).count()
        return Response(
            {
                "product_id": product.id,
                "is_liked": True,
                "likes_count": likes_count,
                "store_id": product.store_id,
                "store_likes_count": store_likes_count,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Interactions"],
        summary="إلغاء الإعجاب بمنتج مع إرجاع عدد الإعجابات المحسوب لحظياً",
        responses={200: ProductLikeResponseSerializer},
    )
    def delete(self, request, product_id):
        product = get_object_or_404(Product, pk=product_id)
        ProductLike.objects.filter(
            user=request.user,
            product=product,
        ).delete()
        likes_count = ProductLike.objects.filter(product=product).count()
        store_likes_count = ProductLike.objects.filter(
            product__store_id=product.store_id
        ).count()
        return Response(
            {
                "product_id": product.id,
                "is_liked": False,
                "likes_count": likes_count,
                "store_id": product.store_id,
                "store_likes_count": store_likes_count,
            },
            status=status.HTTP_200_OK,
        )


class StoreFollowToggleView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Interactions"],
        summary="متابعة متجر معتمد وفعّال (يمنع متابعة المالك لمتجره والمحظور)",
        request=None,
        responses={
            200: StoreFollowResponseSerializer,
            201: StoreFollowResponseSerializer,
        },
    )
    def post(self, request, store_id):
        store = get_object_or_404(
            Store,
            pk=store_id,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        if store.owner_id == request.user.id:
            raise serializers.ValidationError("لا يمكنك متابعة متجرك الخاص.")

        _ensure_not_blocked_from_store(request.user, store)

        _, created = StoreFollow.objects.get_or_create(
            user=request.user,
            store=store,
        )
        followers_count = StoreFollow.objects.filter(store=store).count()
        return Response(
            {
                "store_id": store.id,
                "is_following": True,
                "followers_count": followers_count,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Interactions"],
        summary="إلغاء متابعة متجر",
        responses={200: StoreFollowResponseSerializer},
    )
    def delete(self, request, store_id):
        store = get_object_or_404(Store, pk=store_id)
        StoreFollow.objects.filter(
            user=request.user,
            store=store,
        ).delete()
        followers_count = StoreFollow.objects.filter(store=store).count()
        return Response(
            {
                "store_id": store.id,
                "is_following": False,
                "followers_count": followers_count,
            },
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Interactions"],
    summary="عرض المتاجر المعتمدة الفعالة التي يتابعها المستخدم الحالي",
)
class FollowingStoresListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = StoreSerializer

    def get_queryset(self):
        return _prefetched_stores_queryset(
            Store.objects.filter(
                status=Store.Status.APPROVED,
                is_active=True,
                followers__user=self.request.user,
            )
        ).order_by("-followers__created_at", "-id")


class ProductCommentListCreateView(generics.ListCreateAPIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ProductCommentCreateSerializer
        return ProductCommentSerializer

    def get_queryset(self):
        product = _get_public_product_or_404(self.kwargs["product_id"])
        verified_buyer_exists = Exists(
            OrderItem.objects.filter(
                product_id=OuterRef("product_id"),
                order__customer_id=OuterRef("user_id"),
                order__status=Order.Status.COMPLETED,
            )
        )
        return (
            ProductComment.objects.filter(product=product)
            .select_related("user")
            .annotate(_is_verified_buyer=verified_buyer_exists)
            .order_by("-created_at", "-id")
        )

    @extend_schema(
        tags=["Comments"],
        summary="عرض تعليقات منتج عام (بدون نجوم أو تقييم رقمي)",
        responses={200: ProductCommentSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        product = _get_public_product_or_404(self.kwargs["product_id"])
        response = super().get(request, *args, **kwargs)
        can_comment = False
        user = request.user
        if user and user.is_authenticated:
            is_blocked = StoreBlockedUser.objects.filter(
                store=product.store,
                user=user,
            ).exists()
            if not is_blocked:
                can_comment = OrderItem.objects.filter(
                    product_id=product.id,
                    order__customer_id=user.id,
                    order__status=Order.Status.COMPLETED,
                ).exists()
        if isinstance(response.data, dict):
            response.data["can_comment"] = can_comment
        return response

    @extend_schema(
        tags=["Comments"],
        summary="إضافة تعليق على منتج (فقط لمن أكمل شراء المنتج وغير محظور)",
        request=ProductCommentCreateSerializer,
        responses={201: ProductCommentSerializer},
    )
    def post(self, request, *args, **kwargs):
        product = _get_public_product_or_404(self.kwargs["product_id"])
        _ensure_not_blocked_from_store(request.user, product.store)

        has_completed_purchase = OrderItem.objects.filter(
            product_id=product.id,
            order__customer_id=request.user.id,
            order__status=Order.Status.COMPLETED,
        ).exists()
        if not has_completed_purchase:
            raise PermissionDenied(
                "لا يمكنك التعليق على هذا المنتج إلا بعد شرائه وإكمال الطلب."
            )

        serializer = ProductCommentCreateSerializer(
            data=request.data,
            context={"product": product, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        comment = serializer.save()
        return Response(
            ProductCommentSerializer(comment).data,
            status=status.HTTP_201_CREATED,
        )


class ProductCommentDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Comments"],
        summary="حذف تعليق (لصاحب التعليق أو مشرف manage_comments + 2FA مع AuditLog)",
        responses={204: None},
    )
    def delete(self, request, product_id, comment_id):
        comment = get_object_or_404(
            ProductComment.objects.select_related("product", "user"),
            pk=comment_id,
            product_id=product_id,
        )
        is_author = comment.user_id == request.user.id
        is_moderator = has_admin_permission_with_2fa(
            request,
            "manage_comments",
        )
        if not (is_author or is_moderator):
            raise PermissionDenied(
                "ليس لديك صلاحية حذف هذا التعليق."
            )

        deleted_comment_id = comment.id
        comment_author_id = comment.user_id

        with transaction.atomic():
            comment.reports.filter(
                status__in=[
                    ProductReport.Status.PENDING,
                    ProductReport.Status.UNDER_REVIEW,
                ]
            ).update(
                status=ProductReport.Status.RESOLVED,
                reviewed_at=timezone.now(),
                review_note="تم حل البلاغ بعد حذف التعليق.",
            )
            comment.reports.update(comment=None)
            comment.delete()

            if not is_author and is_moderator:
                record_audit_log(
                    actor=request.user,
                    action="delete_product_comment",
                    target_type="ProductComment",
                    target_id=deleted_comment_id,
                    metadata={
                        "product_id": product_id,
                        "comment_author_id": comment_author_id,
                    },
                    request=request,
                )

        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportCreateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Reports"],
        summary="إرسال بلاغ على منتج أو تعليق (يمنع تكرار البلاغ المفتوح بـ 409)",
        request=ProductReportCreateSerializer,
        responses={201: ProductReportSerializer},
    )
    def post(self, request):
        serializer = ProductReportCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        report = serializer.save()
        return Response(
            ProductReportSerializer(report).data,
            status=status.HTTP_201_CREATED,
        )


def _require_manage_reports_with_2fa(request):
    if not has_admin_permission_with_2fa(request, "manage_reports"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_reports مع إتمام المصادقة الثنائية (2FA)."
        )


class AdminReportListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductReportSerializer

    def get_queryset(self):
        _require_manage_reports_with_2fa(self.request)

        pending_subquery = (
            ProductReport.objects.filter(
                product__store_id=OuterRef("product__store_id"),
                status=ProductReport.Status.PENDING,
            )
            .order_by()
            .values("product__store_id")
            .annotate(total=Count("id"))
            .values("total")[:1]
        )
        queryset = ProductReport.objects.select_related(
            "product__store",
            "reported_by",
        ).annotate(
            _store_pending_reports_count=Coalesce(
                Subquery(pending_subquery),
                0,
            )
        )

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(ProductReport.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة البلاغ غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        reason_filter = self.request.query_params.get("reason", "").strip()
        if reason_filter:
            if reason_filter not in set(ProductReport.Reason.values):
                raise serializers.ValidationError(
                    {"reason": "سبب البلاغ غير صالح."}
                )
            queryset = queryset.filter(reason=reason_filter)

        target_type = (
            self.request.query_params.get("target_type", "").strip().lower()
        )
        if target_type == "product":
            queryset = queryset.filter(comment__isnull=True)
        elif target_type == "comment":
            queryset = queryset.filter(comment__isnull=False)
        elif target_type:
            raise serializers.ValidationError(
                {"target_type": "القيمة المسموحة: product أو comment."}
            )

        product_id = _parse_positive_int_query_param(self.request, "product_id")
        if product_id is not None:
            queryset = queryset.filter(product_id=product_id)

        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Admin Reports"],
        summary="عرض البلاغات للمراجعة الإدارية (manage_reports + 2FA)",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
            OpenApiParameter(name="reason", type=str, required=False),
            OpenApiParameter(name="target_type", type=str, required=False),
            OpenApiParameter(name="product_id", type=int, required=False),
        ],
        responses={200: ProductReportSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AdminReportReviewView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Reports"],
        summary="مراجعة بلاغ (قيد المراجعة / تم الحل / مرفوض) مع التسجيل في AuditLog",
        request=ProductReportReviewSerializer,
        responses={200: ProductReportSerializer},
    )
    def post(self, request, report_id):
        _require_manage_reports_with_2fa(request)

        report = get_object_or_404(
            ProductReport.objects.select_related(
                "product__store",
                "reported_by",
            ),
            pk=report_id,
        )
        if report.status in {
            ProductReport.Status.RESOLVED,
            ProductReport.Status.REJECTED,
        }:
            raise ConflictError("تمت مراجعة وإغلاق هذا البلاغ مسبقاً.")

        serializer = ProductReportReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        previous_status = report.status
        new_status = serializer.validated_data["status"]
        review_note = serializer.validated_data.get("review_note", "")

        with transaction.atomic():
            report.status = new_status
            report.review_note = review_note
            report.reviewed_by = request.user
            report.reviewed_at = timezone.now()
            report.save(
                update_fields=[
                    "status",
                    "review_note",
                    "reviewed_by",
                    "reviewed_at",
                ]
            )
            record_audit_log(
                actor=request.user,
                action="review_product_report",
                target_type="ProductReport",
                target_id=report.id,
                metadata={
                    "previous_status": previous_status,
                    "new_status": new_status,
                    "product_id": report.product_id,
                    "comment_id": report.comment_id,
                    "review_note": review_note,
                },
                request=request,
            )

        return Response(
            ProductReportSerializer(report).data,
            status=status.HTTP_200_OK,
        )