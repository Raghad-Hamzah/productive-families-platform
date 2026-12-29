from django.db import IntegrityError, transaction
from django.db.models import Q
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from catalog.models import Product
from catalog.permissions import (
    can_manage_store_products,
    get_manageable_product_store_ids,
    get_public_products_queryset_filter,
)
from catalog.serializers import ProductSerializer
from config.exceptions import ConflictError
from security.permissions import has_admin_permission_with_2fa
from stores.activity import record_store_activity
from stores.models import Store
from stores.views import _parse_positive_int_query_param

from .models import CampaignProduct, Offer, SeasonalCampaign
from .permissions import can_manage_store_campaign_products
from .serializers import (
    CampaignProductAddSerializer,
    CampaignProductSerializer,
    OfferCreateSerializer,
    OfferSerializer,
    OfferUpdateSerializer,
    SeasonalCampaignDetailSerializer,
    SeasonalCampaignSerializer,
    SeasonalCampaignWriteSerializer,
)


def _offers_base_queryset():
    return Offer.objects.select_related(
        "product",
        "product__category",
        "product__store",
        "product__store__district",
        "product__store__district__governorate",
    ).prefetch_related(
        "product__images",
        "product__store__verification_documents",
    )


def _active_offers_filter(now):
    return (
        Q(status=Offer.Status.ACTIVE)
        & Q(starts_at__lte=now)
        & Q(ends_at__gte=now)
        & (Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        & Q(product__store__status=Store.Status.APPROVED)
        & Q(product__store__is_active=True)
        & Q(product__category__is_active=True)
        & Q(product__is_active=True)
        & Q(
            product__availability_status__in=[
                Product.AvailabilityStatus.ACTIVE,
                Product.AvailabilityStatus.OUT_OF_STOCK,
            ]
        )
    )


def _is_offer_publicly_active(offer, now=None):
    current = now or timezone.now()
    return (
        offer.status == Offer.Status.ACTIVE
        and offer.starts_at <= current <= offer.ends_at
        and (
            offer.remaining_quantity is None
            or offer.remaining_quantity > 0
        )
        and offer.product.store.status == Store.Status.APPROVED
        and offer.product.store.is_active
        and offer.product.category.is_active
        and offer.product.is_active
        and offer.product.availability_status
        in {
            Product.AvailabilityStatus.ACTIVE,
            Product.AvailabilityStatus.OUT_OF_STOCK,
        }
    )


def _get_active_campaign_or_404(campaign_id=None):
    now = timezone.now()
    qs = SeasonalCampaign.objects.filter(
        status=SeasonalCampaign.Status.ACTIVE,
        starts_at__lte=now,
        ends_at__gte=now,
    )
    if campaign_id is not None:
        campaign = qs.filter(pk=campaign_id).first()
    else:
        campaign = qs.order_by("-starts_at", "-id").first()
    if campaign is None:
        raise NotFound("لا توجد حملة مناسبات خاصة ومواسم فعالة حالياً.")
    return campaign


def _require_manage_campaigns_with_2fa(request):
    if not has_admin_permission_with_2fa(request, "manage_campaigns"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_campaigns مع إتمام المصادقة الثنائية (2FA)."
        )


def _validate_product_for_offer(product):
    if product.availability_status == Product.AvailabilityStatus.ARCHIVED:
        raise serializers.ValidationError(
            {"product_id": "لا يمكن إنشاء عرض لمنتج مؤرشف."}
        )
    if not product.is_active:
        raise serializers.ValidationError(
            {"product_id": "لا يمكن إنشاء عرض لمنتج غير فعّال."}
        )


def _validate_product_for_campaign(product):
    if (
        product.store.status != Store.Status.APPROVED
        or not product.store.is_active
    ):
        raise serializers.ValidationError(
            {"product_id": "يجب أن يكون المتجر معتمداً وفعالاً للمشاركة في الحملة."}
        )
    if not product.category.is_active:
        raise serializers.ValidationError(
            {"product_id": "تصنيف المنتج غير فعّال."}
        )
    if (
        not product.is_active
        or product.availability_status
        not in {
            Product.AvailabilityStatus.ACTIVE,
            Product.AvailabilityStatus.OUT_OF_STOCK,
        }
    ):
        raise serializers.ValidationError(
            {"product_id": "المنتج غير مؤهل للعرض في حملة المناسبات الخاصة والمواسم."}
        )


@extend_schema(
    tags=["Offers"],
    summary="عرض العروض الفعالة المتاحة للعامة",
    parameters=[
        OpenApiParameter("category_id", int, description="تصفية بالتصنيف"),
        OpenApiParameter("governorate_id", int, description="تصفية بالمحافظة"),
        OpenApiParameter("district_id", int, description="تصفية بالمديرية"),
        OpenApiParameter("store_id", int, description="تصفية بالمتجر"),
        OpenApiParameter("currency", str, description="SAR أو YER"),
        OpenApiParameter("search", str, description="بحث في عنوان العرض أو المنتج"),
    ],
)
class PublicOfferListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = OfferSerializer

    def get_queryset(self):
        now = timezone.now()
        queryset = _offers_base_queryset().filter(_active_offers_filter(now))

        category_id = _parse_positive_int_query_param(
            self.request,
            "category_id",
        )
        governorate_id = _parse_positive_int_query_param(
            self.request,
            "governorate_id",
        )
        district_id = _parse_positive_int_query_param(
            self.request,
            "district_id",
        )
        store_id = _parse_positive_int_query_param(
            self.request,
            "store_id",
        )

        if category_id is not None:
            queryset = queryset.filter(product__category_id=category_id)
        if governorate_id is not None:
            queryset = queryset.filter(
                product__store__district__governorate_id=governorate_id
            )
        if district_id is not None:
            queryset = queryset.filter(product__store__district_id=district_id)
        if store_id is not None:
            queryset = queryset.filter(product__store_id=store_id)

        currency = (self.request.query_params.get("currency") or "").strip().upper()
        if currency:
            if currency not in {Offer.Currency.SAR, Offer.Currency.YER}:
                raise serializers.ValidationError(
                    {"currency": "العملة المحددة غير مدعومة."}
                )
            queryset = queryset.filter(currency=currency)

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(description__icontains=search)
                | Q(product__name__icontains=search)
                | Q(product__store__name__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")


class MyOfferListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return OfferCreateSerializer
        return OfferSerializer

    def get_queryset(self):
        store_ids = get_manageable_product_store_ids(self.request.user)
        queryset = _offers_base_queryset().filter(
            product__store_id__in=store_ids
        )

        store_id = _parse_positive_int_query_param(self.request, "store_id")
        if store_id is not None:
            queryset = queryset.filter(product__store_id=store_id)

        product_id = _parse_positive_int_query_param(self.request, "product_id")
        if product_id is not None:
            queryset = queryset.filter(product_id=product_id)

        status_filter = (self.request.query_params.get("status") or "").strip()
        if status_filter:
            valid_statuses = {choice[0] for choice in Offer.Status.choices}
            if status_filter not in valid_statuses:
                raise serializers.ValidationError(
                    {"status": "حالة العرض المحددة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(description__icontains=search)
                | Q(product__name__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Offers"],
        summary="عرض عروض المتاجر التي يديرها المستخدم",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Offers"],
        summary="إنشاء عرض جديد لمنتج يملكه المستخدم أو يملك صلاحية manage_products",
        request=OfferCreateSerializer,
        responses={201: OfferSerializer},
    )
    def post(self, request, *args, **kwargs):
        raw_product_id = request.data.get("product_id")
        try:
            product_id = int(raw_product_id)
        except (TypeError, ValueError) as exc:
            raise serializers.ValidationError(
                {"product_id": "معرف المنتج مطلوب ويجب أن يكون رقماً صحيحاً."}
            ) from exc

        product = get_object_or_404(
            Product.objects.select_related("store"),
            pk=product_id,
        )
        if not can_manage_store_products(request.user, product.store):
            raise PermissionDenied(
                "ليس لديك صلاحية إدارة منتجات أو عروض هذا المتجر."
            )

        _validate_product_for_offer(product)

        serializer = OfferCreateSerializer(
            data=request.data,
            context={"request": request, "product": product},
        )
        serializer.is_valid(raise_exception=True)
        offer = serializer.save()
        record_store_activity(
            store=product.store,
            actor=request.user,
            action="create_offer",
            target_type="Offer",
            target_id=offer.id,
            details={"title": offer.title, "product_id": product.id},
        )

        refetched = _offers_base_queryset().get(pk=offer.pk)
        return Response(
            OfferSerializer(refetched, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class OfferDetailUpdateDeleteView(APIView):
    def get_permissions(self):
        if self.request.method == "GET":
            return [AllowAny()]
        return [IsAuthenticated()]

    def _get_offer(self, offer_id):
        return get_object_or_404(_offers_base_queryset(), pk=offer_id)

    @extend_schema(
        tags=["Offers"],
        summary="عرض تفاصيل عرض محدد",
        responses={200: OfferSerializer},
    )
    def get(self, request, offer_id):
        offer = self._get_offer(offer_id)
        can_manage = (
            request.user
            and request.user.is_authenticated
            and can_manage_store_products(request.user, offer.product.store)
        )
        if not can_manage and not _is_offer_publicly_active(offer):
            raise NotFound("العرض غير موجود أو غير متاح.")

        return Response(
            OfferSerializer(offer, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Offers"],
        summary="تعديل عرض للمالك أو موظف manage_products",
        request=OfferUpdateSerializer,
        responses={200: OfferSerializer},
    )
    def patch(self, request, offer_id):
        offer = self._get_offer(offer_id)
        if not can_manage_store_products(request.user, offer.product.store):
            raise PermissionDenied(
                "ليس لديك صلاحية تعديل هذا العرض."
            )

        serializer = OfferUpdateSerializer(
            offer,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()
        offer_action = (
            "deactivate_offer"
            if updated.status == Offer.Status.CANCELLED
            else "update_offer"
        )
        record_store_activity(
            store=offer.product.store,
            actor=request.user,
            action=offer_action,
            target_type="Offer",
            target_id=updated.id,
            details={"title": updated.title, "status": updated.status},
        )

        refetched = _offers_base_queryset().get(pk=updated.pk)
        return Response(
            OfferSerializer(refetched, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Offers"],
        summary="حذف عرض للمالك أو موظف manage_products",
        responses={204: None},
    )
    def delete(self, request, offer_id):
        offer = self._get_offer(offer_id)
        if not can_manage_store_products(request.user, offer.product.store):
            raise PermissionDenied(
                "ليس لديك صلاحية حذف هذا العرض."
            )

        offer_id_val = offer.id
        offer_title = offer.title
        offer_store = offer.product.store
        try:
            offer.delete()
        except ProtectedError as exc:
            raise ConflictError(
                "لا يمكن حذف هذا العرض لارتباطه بطلبات قائمة؛ يمكنك إلغاؤه بدلاً من الحذف."
            ) from exc

        record_store_activity(
            store=offer_store,
            actor=request.user,
            action="delete_offer",
            target_type="Offer",
            target_id=offer_id_val,
            details={"title": offer_title},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ActiveCampaignDetailView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Campaigns"],
        summary="عرض حملة المناسبات الخاصة والمواسم الفعالة حالياً ومنتجاتها المؤهلة",
        responses={200: SeasonalCampaignDetailSerializer},
    )
    def get(self, request):
        campaign = _get_active_campaign_or_404()
        return Response(
            SeasonalCampaignDetailSerializer(
                campaign,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )


class CampaignDetailView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Campaigns"],
        summary="عرض تفاصيل حملة مناسبات خاصة ومواسم محددة ومنتجاتها المؤهلة",
        responses={200: SeasonalCampaignDetailSerializer},
    )
    def get(self, request, campaign_id):
        campaign = get_object_or_404(
            SeasonalCampaign.objects.exclude(
                status__in=[
                    SeasonalCampaign.Status.DRAFT,
                    SeasonalCampaign.Status.CANCELLED,
                ]
            ),
            pk=campaign_id,
        )
        return Response(
            SeasonalCampaignDetailSerializer(
                campaign,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )


def _campaign_products_queryset(campaign):
    return (
        Product.objects.filter(
            get_public_products_queryset_filter(),
            campaign_memberships__campaign=campaign,
        )
        .select_related("store__district__governorate", "category")
        .prefetch_related("images")
        .order_by("-campaign_memberships__created_at", "-id")
    )


def _add_product_to_campaign(request, campaign):
    serializer = CampaignProductAddSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    product = get_object_or_404(
        Product.objects.select_related("store", "category"),
        pk=serializer.validated_data["product_id"],
    )
    if not can_manage_store_campaign_products(request.user, product.store):
        raise PermissionDenied(
            "ليس لديك صلاحية إضافة منتجات هذا المتجر إلى حملة المناسبات الخاصة والمواسم."
        )

    _validate_product_for_campaign(product)

    if CampaignProduct.objects.filter(
        campaign=campaign,
        product=product,
    ).exists():
        raise ConflictError(
            "هذا المنتج مضاف مسبقاً إلى حملة المناسبات الخاصة والمواسم الفعالة."
        )

    try:
        membership = CampaignProduct.objects.create(
            campaign=campaign,
            product=product,
            added_by=request.user,
        )
    except IntegrityError as exc:
        raise ConflictError(
            "هذا المنتج مضاف مسبقاً إلى حملة المناسبات الخاصة والمواسم الفعالة."
        ) from exc

    membership = (
        CampaignProduct.objects.select_related(
            "product__store__district__governorate",
            "product__category",
        )
        .prefetch_related("product__images")
        .get(pk=membership.pk)
    )
    record_store_activity(
        store=product.store,
        actor=request.user,
        action="add_campaign_product",
        target_type="CampaignProduct",
        target_id=membership.id,
        details={
            "campaign_id": campaign.id,
            "campaign_name": campaign.name,
            "product_id": product.id,
            "product_name": product.name,
        },
    )
    return Response(
        CampaignProductSerializer(
            membership,
            context={"request": request},
        ).data,
        status=status.HTTP_201_CREATED,
    )


def _remove_product_from_campaign(request, campaign, product_id):
    membership = get_object_or_404(
        CampaignProduct.objects.select_related("product__store"),
        campaign=campaign,
        product_id=product_id,
    )
    if not can_manage_store_campaign_products(
        request.user,
        membership.product.store,
    ):
        raise PermissionDenied(
            "ليس لديك صلاحية إزالة منتجات هذا المتجر من حملة المناسبات الخاصة والمواسم."
        )
    membership_id = membership.id
    store = membership.product.store
    product_name = membership.product.name
    membership.delete()
    record_store_activity(
        store=store,
        actor=request.user,
        action="remove_campaign_product",
        target_type="CampaignProduct",
        target_id=membership_id,
        details={
            "campaign_id": campaign.id,
            "product_id": product_id,
            "product_name": product_name,
        },
    )
    return Response(status=status.HTTP_204_NO_CONTENT)


class ActiveCampaignProductListCreateView(generics.ListAPIView):
    serializer_class = ProductSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_queryset(self):
        campaign = _get_active_campaign_or_404()
        return _campaign_products_queryset(campaign)

    @extend_schema(
        tags=["Campaigns"],
        summary="عرض منتجات حملة المناسبات الخاصة والمواسم الفعالة",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Campaigns"],
        summary="إضافة منتج إلى حملة المناسبات الخاصة والمواسم الفعالة (المالك أو manage_campaign_products)",
        request=CampaignProductAddSerializer,
        responses={201: CampaignProductSerializer},
    )
    def post(self, request):
        campaign = _get_active_campaign_or_404()
        return _add_product_to_campaign(request, campaign)


class ActiveCampaignProductDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Campaigns"],
        summary="إزالة منتج من حملة المناسبات الخاصة والمواسم الفعالة",
        responses={204: None},
    )
    def delete(self, request, product_id):
        campaign = _get_active_campaign_or_404()
        return _remove_product_from_campaign(request, campaign, product_id)


class CampaignProductListCreateView(generics.ListAPIView):
    serializer_class = ProductSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_queryset(self):
        campaign = get_object_or_404(
            SeasonalCampaign.objects.exclude(
                status__in=[
                    SeasonalCampaign.Status.DRAFT,
                    SeasonalCampaign.Status.CANCELLED,
                ]
            ),
            pk=self.kwargs["campaign_id"],
        )
        return _campaign_products_queryset(campaign)

    @extend_schema(
        tags=["Campaigns"],
        summary="عرض منتجات حملة مناسبات خاصة ومواسم محددة",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Campaigns"],
        summary="إضافة منتج إلى حملة المناسبات الخاصة والمواسم الفعالة عبر معرفها",
        request=CampaignProductAddSerializer,
        responses={201: CampaignProductSerializer},
    )
    def post(self, request, campaign_id):
        campaign = _get_active_campaign_or_404(campaign_id=campaign_id)
        return _add_product_to_campaign(request, campaign)


class CampaignProductDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Campaigns"],
        summary="إزالة منتج من حملة المناسبات الخاصة والمواسم الفعالة عبر معرفها",
        responses={204: None},
    )
    def delete(self, request, campaign_id, product_id):
        campaign = _get_active_campaign_or_404(campaign_id=campaign_id)
        return _remove_product_from_campaign(request, campaign, product_id)


class AdminCampaignListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return SeasonalCampaignWriteSerializer
        return SeasonalCampaignSerializer

    def get_queryset(self):
        _require_manage_campaigns_with_2fa(self.request)
        queryset = SeasonalCampaign.objects.select_related("created_by").all()

        status_filter = (self.request.query_params.get("status") or "").strip()
        if status_filter:
            valid_statuses = {
                choice[0] for choice in SeasonalCampaign.Status.choices
            }
            if status_filter not in valid_statuses:
                raise serializers.ValidationError(
                    {"status": "حالة الحملة المحددة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(description__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Admin Campaigns"],
        summary="عرض حملات المناسبات الخاصة والمواسم للإدارة (manage_campaigns + 2FA)",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Admin Campaigns"],
        summary="إنشاء حملة مناسبات خاصة ومواسم جديدة (manage_campaigns + 2FA + AuditLog)",
        request=SeasonalCampaignWriteSerializer,
        responses={201: SeasonalCampaignSerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_manage_campaigns_with_2fa(request)

        serializer = SeasonalCampaignWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            campaign = serializer.save(created_by=request.user)
            record_audit_log(
                actor=request.user,
                action="create_seasonal_campaign",
                target_type="SeasonalCampaign",
                target_id=campaign.id,
                metadata={
                    "name": campaign.name,
                    "status": campaign.status,
                },
                request=request,
            )

        return Response(
            SeasonalCampaignSerializer(
                campaign,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class AdminCampaignDetailUpdateView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["Admin Campaigns"],
        summary="عرض تفاصيل حملة مناسبات خاصة ومواسم للإدارة (manage_campaigns + 2FA)",
        responses={200: SeasonalCampaignSerializer},
    )
    def get(self, request, campaign_id):
        _require_manage_campaigns_with_2fa(request)
        campaign = get_object_or_404(SeasonalCampaign, pk=campaign_id)
        return Response(
            SeasonalCampaignSerializer(
                campaign,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Admin Campaigns"],
        summary="تحديث حملة مناسبات خاصة ومواسم (manage_campaigns + 2FA + AuditLog)",
        request=SeasonalCampaignWriteSerializer,
        responses={200: SeasonalCampaignSerializer},
    )
    def patch(self, request, campaign_id):
        _require_manage_campaigns_with_2fa(request)
        campaign = get_object_or_404(SeasonalCampaign, pk=campaign_id)
        previous_status = campaign.status

        serializer = SeasonalCampaignWriteSerializer(
            campaign,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            updated = serializer.save()
            record_audit_log(
                actor=request.user,
                action="update_seasonal_campaign",
                target_type="SeasonalCampaign",
                target_id=updated.id,
                metadata={
                    "previous_status": previous_status,
                    "new_status": updated.status,
                    "name": updated.name,
                },
                request=request,
            )

        return Response(
            SeasonalCampaignSerializer(
                updated,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )
