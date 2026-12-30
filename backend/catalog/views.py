from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import (
    BooleanField,
    Case,
    Count,
    Exists,
    F,
    IntegerField,
    OuterRef,
    Q,
    Subquery,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.http import Http404
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from interactions.models import ProductLike
from locations.models import District
from orders.models import Order, OrderItem
from security.permissions import has_admin_permission_with_2fa
from stores.activity import record_store_activity
from stores.models import Store, StoreBlockedUser, VerificationDocument
from stores.views import _parse_positive_int_query_param

from .ai_gateway import (
    search_similar_product_images,
    try_delete_product_image_vector,
    try_index_product_image,
)
from .models import Category, Product, ProductImage
from .permissions import (
    can_manage_store_products,
    get_manageable_product_store_ids,
    get_public_products_queryset_filter,
)
from .search_utils import rank_queryset_by_text, score_text_match
from .serializers import (
    CategorySerializer,
    CategoryWriteSerializer,
    ImageSearchRequestSerializer,
    ImageSearchResponseSerializer,
    ProductAdminModerationSerializer,
    ProductCreateSerializer,
    ProductImageCreateSerializer,
    ProductImageSerializer,
    ProductImageUpdateSerializer,
    ProductImageUploadResponseSerializer,
    ProductSerializer,
    ProductUpdateSerializer,
    SearchSuggestionsResponseSerializer,
    _build_media_url,
)
from .thumbnails import sanitize_product_image


def _require_manage_products_admin_with_2fa(request):
    if not has_admin_permission_with_2fa(request, "manage_products"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_products مع إتمام المصادقة الثنائية (2FA)."
        )


def _is_product_public(product):
    return (
        product.store.status == Store.Status.APPROVED
        and product.store.is_active
        and product.category.is_active
        and product.is_active
        and product.availability_status
        in {
            Product.AvailabilityStatus.ACTIVE,
            Product.AvailabilityStatus.OUT_OF_STOCK,
        }
    )


def _is_product_hidden_from_ai(product):
    return (
        not product.is_active
        or product.availability_status == Product.AvailabilityStatus.ARCHIVED
    )


def _sync_product_vectors_after_update(
    updated_product,
    was_hidden,
):
    is_now_hidden = _is_product_hidden_from_ai(updated_product)
    if not was_hidden and is_now_hidden:
        for img in updated_product.images.all():
            try_delete_product_image_vector(img.id)
    elif was_hidden and not is_now_hidden:
        for img in updated_product.images.all():
            try_index_product_image(img)


def _with_product_social_annotations(queryset, user=None):
    likes_subquery = (
        ProductLike.objects.filter(product_id=OuterRef("pk"))
        .order_by()
        .values("product_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    annotated = queryset.annotate(
        _likes_count=Coalesce(Subquery(likes_subquery), 0),
    )
    if user is not None and getattr(user, "is_authenticated", False):
        annotated = annotated.annotate(
            _is_liked=Exists(
                ProductLike.objects.filter(
                    product_id=OuterRef("pk"),
                    user_id=user.id,
                )
            ),
            _can_comment=(
                Exists(
                    OrderItem.objects.filter(
                        product_id=OuterRef("pk"),
                        order__customer_id=user.id,
                        order__status=Order.Status.COMPLETED,
                    )
                )
                & ~Exists(
                    StoreBlockedUser.objects.filter(
                        store_id=OuterRef("store_id"),
                        user_id=user.id,
                    )
                )
            ),
        )
    else:
        annotated = annotated.annotate(
            _is_liked=Value(False, output_field=BooleanField()),
            _can_comment=Value(False, output_field=BooleanField()),
        )
    return annotated


def _search_eligible_products_queryset(user=None):
    has_primary_image = Exists(
        ProductImage.objects.filter(
            product_id=OuterRef("pk"),
            is_primary=True,
        )
    )
    return _with_product_social_annotations(
        Product.objects.filter(
            has_primary_image,
            store__status=Store.Status.APPROVED,
            store__is_active=True,
            category__is_active=True,
            is_active=True,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .select_related("store__district__governorate", "category")
        .prefetch_related("images"),
        user=user,
    )


def _parse_decimal_query_param(request, param_name):
    raw_value = request.query_params.get(param_name, "").strip()
    if not raw_value:
        return None
    try:
        parsed = Decimal(raw_value)
    except InvalidOperation:
        raise serializers.ValidationError(
            {param_name: "يجب أن تكون قيمة السعر رقماً عشرياً صالحاً."}
        )
    if parsed < Decimal("0.00"):
        raise serializers.ValidationError(
            {param_name: "السعر يجب أن يكون أكبر من أو يساوي 0."}
        )
    return parsed


def _apply_product_filters(queryset, request):
    store_id = _parse_positive_int_query_param(request, "store_id")
    if store_id is not None:
        queryset = queryset.filter(store_id=store_id)

    category_id = _parse_positive_int_query_param(request, "category_id")
    if category_id is not None:
        queryset = queryset.filter(category_id=category_id)

    availability_status = request.query_params.get(
        "availability_status",
        "",
    ).strip()
    if availability_status:
        if availability_status not in set(Product.AvailabilityStatus.values):
            raise serializers.ValidationError(
                {"availability_status": "حالة التوفر غير صالحة."}
            )
        queryset = queryset.filter(availability_status=availability_status)

    currency = request.query_params.get("currency", "").strip().upper()
    if currency:
        if currency not in set(Product.Currency.values):
            raise serializers.ValidationError(
                {"currency": "العملة غير معتمدة. المسموح: SAR أو YER."}
            )
        queryset = queryset.filter(currency=currency)

    search = (
        request.query_params.get("search")
        or request.query_params.get("q")
        or ""
    ).strip()
    if search:
        queryset = rank_queryset_by_text(
            queryset,
            search,
            field_names=("name", "description"),
        )

    return queryset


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


class ProductListCreateView(generics.ListCreateAPIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ProductCreateSerializer
        return ProductSerializer

    def get_queryset(self):
        queryset = _with_product_social_annotations(
            Product.objects.filter(get_public_products_queryset_filter())
            .select_related("store__district__governorate", "category")
            .prefetch_related("images"),
            user=self.request.user,
        )
        queryset = _apply_product_filters(queryset, self.request)
        if not (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip():
            return queryset.order_by("-created_at")
        return queryset

    @extend_schema(
        tags=["Products"],
        summary="عرض المنتجات العامة من المتاجر المعتمدة الفعالة",
        parameters=[
            OpenApiParameter(name="store_id", type=int, required=False),
            OpenApiParameter(name="category_id", type=int, required=False),
            OpenApiParameter(
                name="availability_status",
                type=str,
                required=False,
            ),
            OpenApiParameter(name="currency", type=str, required=False),
            OpenApiParameter(name="search", type=str, required=False),
        ],
        responses={200: ProductSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Products"],
        summary="إضافة منتج جديد (لمالك المتجر أو موظف نشط بصلاحية manage_products)",
        request=ProductCreateSerializer,
        responses={201: ProductSerializer},
    )
    def post(self, request, *args, **kwargs):
        serializer = ProductCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        product = serializer.save()
        record_store_activity(
            store=product.store,
            actor=request.user,
            action="create_product",
            target_type="Product",
            target_id=product.id,
            details={"product_name": product.name},
        )
        return Response(
            ProductSerializer(product, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


@extend_schema(
    tags=["Products"],
    summary="عرض منتجات المتاجر التي يديرها المستخدم الحالي",
    parameters=[
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="category_id", type=int, required=False),
        OpenApiParameter(name="availability_status", type=str, required=False),
        OpenApiParameter(name="currency", type=str, required=False),
        OpenApiParameter(name="search", type=str, required=False),
    ],
)
class MyProductsListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductSerializer

    def get_queryset(self):
        store_ids = get_manageable_product_store_ids(self.request.user)
        queryset = _with_product_social_annotations(
            Product.objects.filter(store_id__in=store_ids)
            .select_related("store__district__governorate", "category")
            .prefetch_related("images"),
            user=self.request.user,
        )
        queryset = _apply_product_filters(queryset, self.request)
        return queryset.order_by("-created_at")


class ProductDetailUpdateDeleteView(APIView):
    def get_permissions(self):
        if self.request.method in {"PATCH", "DELETE"}:
            return [IsAuthenticated()]
        return [AllowAny()]

    def _get_product(self, product_id, user=None):
        return get_object_or_404(
            _with_product_social_annotations(
                Product.objects.select_related(
                    "store__district__governorate",
                    "category",
                ).prefetch_related("images"),
                user=user,
            ),
            pk=product_id,
        )

    @extend_schema(
        tags=["Products"],
        summary="عرض تفاصيل منتج",
        responses={200: ProductSerializer},
    )
    def get(self, request, product_id):
        product = self._get_product(product_id, user=request.user)
        if not _is_product_public(product):
            can_manage = can_manage_store_products(
                request.user,
                product.store,
            )
            is_admin = has_admin_permission_with_2fa(
                request,
                "manage_products",
            )
            if not (can_manage or is_admin):
                raise Http404("المنتج غير موجود.")
        Product.objects.filter(pk=product.pk).update(
            views_count=F("views_count") + 1
        )
        product.refresh_from_db(fields=["views_count"])
        return Response(
            ProductSerializer(product, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Products"],
        summary="تعديل منتج (للمالك/الموظف المخول، أو التعطيل الإداري لمشرف manage_products + 2FA)",
        request=ProductUpdateSerializer,
        responses={200: ProductSerializer},
    )
    def patch(self, request, product_id):
        product = self._get_product(product_id)
        was_hidden = _is_product_hidden_from_ai(product)

        if can_manage_store_products(request.user, product.store):
            serializer = ProductUpdateSerializer(
                instance=product,
                data=request.data,
                partial=True,
            )
            serializer.is_valid(raise_exception=True)
            updated_product = serializer.save()
            _sync_product_vectors_after_update(updated_product, was_hidden)
            record_store_activity(
                store=updated_product.store,
                actor=request.user,
                action="update_product",
                target_type="Product",
                target_id=updated_product.id,
                details={
                    "product_name": updated_product.name,
                    "fields": sorted(serializer.validated_data.keys()),
                },
            )
            return Response(
                ProductSerializer(
                    updated_product,
                    context={"request": request},
                ).data,
                status=status.HTTP_200_OK,
            )

        if has_admin_permission_with_2fa(request, "manage_products"):
            previous_status = product.availability_status
            previous_is_active = product.is_active
            serializer = ProductAdminModerationSerializer(
                instance=product,
                data=request.data,
                partial=True,
            )
            serializer.is_valid(raise_exception=True)
            reason = serializer.validated_data.get("reason", "").strip()

            with transaction.atomic():
                updated_product = serializer.save()
                record_audit_log(
                    actor=request.user,
                    action="moderate_product",
                    target_type="Product",
                    target_id=updated_product.id,
                    metadata={
                        "store_id": updated_product.store_id,
                        "previous_status": previous_status,
                        "new_status": updated_product.availability_status,
                        "previous_is_active": previous_is_active,
                        "new_is_active": updated_product.is_active,
                        "reason": reason,
                    },
                    request=request,
                )

            _sync_product_vectors_after_update(updated_product, was_hidden)
            return Response(
                ProductSerializer(
                    updated_product,
                    context={"request": request},
                ).data,
                status=status.HTTP_200_OK,
            )

        raise PermissionDenied("ليس لديك صلاحية تعديل هذا المنتج.")

    @extend_schema(
        tags=["Products"],
        summary="أرشفة وتعطيل منتج بأمان وحذف متجهات صوره من البحث بالصورة",
        responses={200: ProductSerializer},
    )
    def delete(self, request, product_id):
        product = self._get_product(product_id)
        is_merchant = can_manage_store_products(request.user, product.store)
        is_admin = has_admin_permission_with_2fa(request, "manage_products")

        if not (is_merchant or is_admin):
            raise PermissionDenied("ليس لديك صلاحية أرشفة هذا المنتج.")

        previous_status = product.availability_status
        image_ids = list(product.images.values_list("id", flat=True))

        with transaction.atomic():
            product.availability_status = Product.AvailabilityStatus.ARCHIVED
            product.is_active = False
            product.save(
                update_fields=[
                    "availability_status",
                    "is_active",
                    "updated_at",
                ]
            )
            if is_merchant:
                record_store_activity(
                    store=product.store,
                    actor=request.user,
                    action="archive_product",
                    target_type="Product",
                    target_id=product.id,
                    details={
                        "product_name": product.name,
                        "previous_status": previous_status,
                    },
                )
            elif is_admin:
                record_audit_log(
                    actor=request.user,
                    action="archive_product",
                    target_type="Product",
                    target_id=product.id,
                    metadata={
                        "store_id": product.store_id,
                        "previous_status": previous_status,
                    },
                    request=request,
                )

        for img_id in image_ids:
            try_delete_product_image_vector(img_id)

        return Response(
            ProductSerializer(product, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ProductImageListCreateView(generics.ListCreateAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ProductImageCreateSerializer
        return ProductImageSerializer

    def _get_product(self):
        return get_object_or_404(
            Product.objects.select_related(
                "store__district__governorate",
                "category",
            ),
            pk=self.kwargs["product_id"],
        )

    def get_queryset(self):
        product = self._get_product()
        if not _is_product_public(product):
            can_manage = can_manage_store_products(
                self.request.user,
                product.store,
            )
            is_admin = has_admin_permission_with_2fa(
                self.request,
                "manage_products",
            )
            if not (can_manage or is_admin):
                raise Http404("المنتج غير موجود.")

        return ProductImage.objects.filter(product=product).order_by(
            "-is_primary",
            "display_order",
            "id",
        )

    @extend_schema(
        tags=["Product Images"],
        summary="عرض صور المنتج",
        responses={200: ProductImageSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Product Images"],
        summary="رفع صورة منتج وتوليد صورة مصغرة وفهرستها في خدمة البحث بالصورة",
        request=ProductImageCreateSerializer,
        responses={201: ProductImageUploadResponseSerializer},
    )
    def post(self, request, *args, **kwargs):
        product = self._get_product()
        if not can_manage_store_products(request.user, product.store):
            raise PermissionDenied("ليس لديك صلاحية إضافة صور لهذا المنتج.")

        serializer = ProductImageCreateSerializer(
            data=request.data,
            context={"product": product, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        product_image = serializer.save()

        record_store_activity(
            store=product.store,
            actor=request.user,
            action="upload_product_image",
            target_type="ProductImage",
            target_id=product_image.id,
            details={
                "product_id": product.id,
                "product_name": product.name,
            },
        )

        ai_indexed, ai_index_warning = try_index_product_image(product_image)
        payload = ProductImageSerializer(
            product_image,
            context={"request": request},
        ).data
        payload["ai_indexed"] = ai_indexed
        payload["ai_index_warning"] = ai_index_warning

        return Response(payload, status=status.HTTP_201_CREATED)


class ProductImageDetailUpdateDeleteView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _get_product_and_image(self, request, product_id, image_id):
        product = get_object_or_404(
            Product.objects.select_related("store", "category"),
            pk=product_id,
        )
        if not can_manage_store_products(request.user, product.store):
            raise PermissionDenied("ليس لديك صلاحية تعديل صور هذا المنتج.")

        product_image = get_object_or_404(
            ProductImage,
            pk=image_id,
            product=product,
        )
        return product, product_image

    @extend_schema(
        tags=["Product Images"],
        summary="تعديل صورة منتج أو استبدالها أو تعيينها كأساسية",
        request=ProductImageUpdateSerializer,
        responses={200: ProductImageUploadResponseSerializer},
    )
    def patch(self, request, product_id, image_id):
        _, product_image = self._get_product_and_image(
            request,
            product_id,
            image_id,
        )
        serializer = ProductImageUpdateSerializer(
            instance=product_image,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        image_replaced = "image" in serializer.validated_data
        updated_image = serializer.save()
        record_store_activity(
            store=updated_image.product.store,
            actor=request.user,
            action="update_product_image",
            target_type="ProductImage",
            target_id=updated_image.id,
            details={
                "product_id": updated_image.product_id,
                "image_replaced": image_replaced,
            },
        )

        payload = ProductImageSerializer(
            updated_image,
            context={"request": request},
        ).data
        if image_replaced:
            try_delete_product_image_vector(updated_image.id)
            ai_indexed, ai_index_warning = try_index_product_image(
                updated_image
            )
            payload["ai_indexed"] = ai_indexed
            payload["ai_index_warning"] = ai_index_warning

        return Response(payload, status=status.HTTP_200_OK)

    @extend_schema(
        tags=["Product Images"],
        summary="حذف صورة منتج وإزالة متجهها من البحث بالصورة",
        responses={204: None},
    )
    def delete(self, request, product_id, image_id):
        product, product_image = self._get_product_and_image(
            request,
            product_id,
            image_id,
        )
        deleted_image_id = product_image.id
        product_image.delete()
        try_delete_product_image_vector(deleted_image_id)
        record_store_activity(
            store=product.store,
            actor=request.user,
            action="delete_product_image",
            target_type="ProductImage",
            target_id=deleted_image_id,
            details={
                "product_id": product.id,
                "product_name": product.name,
            },
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(
    tags=["Search"],
    summary="البحث النصي والفلترة والترتيب الجغرافي للمنتجات الفعالة",
    parameters=[
        OpenApiParameter(name="q", type=str, required=False),
        OpenApiParameter(name="search", type=str, required=False),
        OpenApiParameter(name="category_id", type=int, required=False),
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="governorate_id", type=int, required=False),
        OpenApiParameter(name="district_id", type=int, required=False),
        OpenApiParameter(name="currency", type=str, required=False),
        OpenApiParameter(name="min_price", type=str, required=False),
        OpenApiParameter(name="max_price", type=str, required=False),
    ],
)
class ProductSearchView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = ProductSerializer

    def get_queryset(self):
        queryset = _search_eligible_products_queryset(user=self.request.user)

        query_text = (
            self.request.query_params.get("q")
            or self.request.query_params.get("search")
            or ""
        ).strip()

        category_id = _parse_positive_int_query_param(
            self.request,
            "category_id",
        )
        if category_id is not None:
            queryset = queryset.filter(category_id=category_id)

        store_id = _parse_positive_int_query_param(self.request, "store_id")
        if store_id is not None:
            queryset = queryset.filter(store_id=store_id)

        governorate_id = _parse_positive_int_query_param(
            self.request,
            "governorate_id",
        )
        if governorate_id is not None:
            queryset = queryset.filter(
                store__district__governorate_id=governorate_id
            )

        district_id = _parse_positive_int_query_param(
            self.request,
            "district_id",
        )
        if district_id is not None:
            queryset = queryset.filter(store__district_id=district_id)

        currency = self.request.query_params.get("currency", "").strip().upper()
        if currency:
            if currency not in set(Product.Currency.values):
                raise serializers.ValidationError(
                    {"currency": "العملة غير معتمدة. المسموح: SAR أو YER."}
                )
            queryset = queryset.filter(currency=currency)

        min_price = _parse_decimal_query_param(self.request, "min_price")
        max_price = _parse_decimal_query_param(self.request, "max_price")

        if (min_price is not None or max_price is not None) and not currency:
            raise serializers.ValidationError(
                {
                    "currency": (
                        "يجب تحديد العملة (SAR أو YER) عند استخدام "
                        "فلترة min_price أو max_price لمنع خلط العملات."
                    )
                }
            )

        if (
            min_price is not None
            and max_price is not None
            and min_price > max_price
        ):
            raise serializers.ValidationError(
                {
                    "min_price": (
                        "الحد الأدنى للسعر لا يمكن أن يكون أكبر من الحد الأعلى."
                    )
                }
            )

        if min_price is not None:
            queryset = queryset.filter(price__gte=min_price)
        if max_price is not None:
            queryset = queryset.filter(price__lte=max_price)

        user = self.request.user
        geo_tie_breaker = None
        if user and user.is_authenticated and user.district_id:
            user_governorate_id = (
                District.objects.filter(pk=user.district_id)
                .values_list("governorate_id", flat=True)
                .first()
            )
            when_clauses = [
                When(store__district_id=user.district_id, then=Value(0)),
            ]
            if user_governorate_id is not None:
                when_clauses.append(
                    When(
                        store__district__governorate_id=user_governorate_id,
                        then=Value(1),
                    )
                )
            queryset = queryset.annotate(
                geo_rank=Case(
                    *when_clauses,
                    default=Value(2),
                    output_field=IntegerField(),
                )
            )
            if query_text:
                geo_tie_breaker = dict(
                    queryset.values_list("id", "geo_rank")
                )
            else:
                return queryset.order_by("geo_rank", "-created_at", "-id")

        if query_text:
            return rank_queryset_by_text(
                queryset,
                query_text,
                field_names=("name", "description"),
                tie_breaker_map=geo_tie_breaker,
            )

        return queryset.order_by("-created_at", "-id")


class SearchSuggestionsView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Search"],
        summary="اقتراحات البحث الذكية الفورية أثناء الكتابة (منتجات ومتاجر)",
        parameters=[
            OpenApiParameter(name="q", type=str, required=False),
            OpenApiParameter(name="search", type=str, required=False),
        ],
        responses={200: SearchSuggestionsResponseSerializer},
    )
    def get(self, request):
        query_text = (
            request.query_params.get("q")
            or request.query_params.get("search")
            or ""
        ).strip()
        if not query_text:
            return Response(
                {
                    "query": "",
                    "products": [],
                    "stores": [],
                    "suggestions": [],
                },
                status=status.HTTP_200_OK,
            )

        product_candidates = (
            Product.objects.filter(
                store__status=Store.Status.APPROVED,
                store__is_active=True,
                category__is_active=True,
                is_active=True,
                availability_status=Product.AvailabilityStatus.ACTIVE,
            )
            .select_related("store")
            .prefetch_related("images")
        )
        scored_products = []
        for product in product_candidates:
            score = score_text_match(
                query_text,
                product.name,
                product.description,
                product.store.name,
            )
            if score > 0:
                scored_products.append((score, product))
        scored_products.sort(key=lambda item: (-item[0], -item[1].id))
        top_products = [item[1] for item in scored_products[:5]]

        product_suggestions = []
        for prod in top_products:
            primary_img = next(
                (img for img in prod.images.all() if img.is_primary),
                next(iter(prod.images.all()), None),
            )
            product_suggestions.append(
                {
                    "id": prod.id,
                    "type": "product",
                    "name": prod.name,
                    "price": f"{prod.price:.2f}",
                    "currency": prod.currency,
                    "image": (
                        _build_media_url(request, primary_img.thumbnail or primary_img.image)
                        if primary_img is not None
                        else None
                    ),
                    "store_id": prod.store_id,
                    "store_name": prod.store.name,
                }
            )

        store_candidates = Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        ).prefetch_related("verification_documents")
        scored_stores = []
        clean_query = query_text.lstrip("@")
        for st in store_candidates:
            score = score_text_match(
                clean_query,
                st.name,
                st.description,
                st.username or "",
            )
            if score > 0:
                scored_stores.append((score, st))
        scored_stores.sort(key=lambda item: (-item[0], -item[1].id))
        top_stores = [item[1] for item in scored_stores[:5]]

        store_suggestions = []
        for st in top_stores:
            is_verified = any(
                doc.status == VerificationDocument.Status.APPROVED
                for doc in st.verification_documents.all()
            )
            store_suggestions.append(
                {
                    "id": st.id,
                    "type": "store",
                    "name": st.name,
                    "username": st.username,
                    "logo": _build_media_url(request, st.logo),
                    "is_verified_store": is_verified,
                }
            )

        return Response(
            {
                "query": query_text,
                "products": product_suggestions,
                "stores": store_suggestions,
                "suggestions": product_suggestions + store_suggestions,
            },
            status=status.HTTP_200_OK,
        )


class ImageSearchView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["Search"],
        summary="البحث بالصورة عبر بوابة الذكاء الاصطناعي (التحقق من المنتجات الفعالة من PostgreSQL)",
        request=ImageSearchRequestSerializer,
        responses={200: ImageSearchResponseSerializer},
    )
    def post(self, request):
        serializer = ImageSearchRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        clean_query_image = sanitize_product_image(
            serializer.validated_data["image"]
        )
        score_threshold = serializer.validated_data.get("score_threshold")

        raw_matches = search_similar_product_images(
            image_file=clean_query_image,
            top_k=20,
            score_threshold=score_threshold,
        )

        best_by_product = {}
        for item in raw_matches:
            pid = item["product_id"]
            existing = best_by_product.get(pid)
            if (
                existing is None
                or item["similarity_score"] > existing["similarity_score"]
            ):
                best_by_product[pid] = item

        ordered_product_ids = sorted(
            best_by_product.keys(),
            key=lambda pid: best_by_product[pid]["similarity_score"],
            reverse=True,
        )

        if not ordered_product_ids:
            return Response(
                {"count": 0, "results": []},
                status=status.HTTP_200_OK,
            )

        products = _search_eligible_products_queryset(user=request.user).filter(
            id__in=ordered_product_ids
        )
        product_map = {product.id: product for product in products}

        results = []
        for pid in ordered_product_ids:
            product = product_map.get(pid)
            if product is None:
                continue
            item_data = ProductSerializer(
                product,
                context={"request": request},
            ).data
            item_data["similarity_score"] = round(
                best_by_product[pid]["similarity_score"],
                6,
            )
            item_data["matched_image_id"] = best_by_product[pid][
                "matched_image_id"
            ]
            results.append(item_data)

        return Response(
            {"count": len(results), "results": results},
            status=status.HTTP_200_OK,
        )