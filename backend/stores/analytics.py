import logging
from decimal import Decimal

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from catalog.ai_gateway import get_ai_internal_headers
from catalog.models import Product
from catalog.permissions import get_public_products_queryset_filter
from coordinator.models import CoordinatorSession
from interactions.models import ProductLike, ProductReport, StoreFollow
from orders.models import Order
from promotions.models import CampaignProduct, Offer, SeasonalCampaign

from .models import Store, StoreEmployee, VerificationDocument

logger = logging.getLogger(__name__)


def can_view_store_analytics(user, store):
    """Return True if user owns the store or holds view_analytics."""
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if store.owner_id == user.id:
        return True

    employee = StoreEmployee.objects.filter(
        user=user,
        store=store,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
    ).first()
    return bool(
        employee
        and isinstance(employee.permissions, list)
        and "view_analytics" in employee.permissions
    )


def _format_currency_total(amount):
    value = amount if amount is not None else Decimal("0.00")
    return f"{Decimal(value).quantize(Decimal('0.01'))}"


def compute_store_analytics_metrics(store):
    """Compute real PostgreSQL store metrics with separated SAR/YER totals."""
    now = timezone.now()

    active_products = Product.objects.filter(
        store=store,
        is_active=True,
        availability_status=Product.AvailabilityStatus.ACTIVE,
    ).count()

    order_stats = Order.objects.filter(store=store).aggregate(
        total_orders=Count("id"),
        completed_orders=Count(
            "id",
            filter=Q(status=Order.Status.COMPLETED),
        ),
        rejected_orders=Count(
            "id",
            filter=Q(status=Order.Status.REJECTED),
        ),
        total_order_value_sar=Coalesce(
            Sum(
                "total_amount",
                filter=Q(
                    status=Order.Status.COMPLETED,
                    currency=Order.Currency.SAR,
                ),
            ),
            Decimal("0.00"),
        ),
        total_order_value_yer=Coalesce(
            Sum(
                "total_amount",
                filter=Q(
                    status=Order.Status.COMPLETED,
                    currency=Order.Currency.YER,
                ),
            ),
            Decimal("0.00"),
        ),
    )

    product_perf_qs = (
        Product.objects.filter(store=store, is_active=True)
        .exclude(availability_status=Product.AvailabilityStatus.ARCHIVED)
        .annotate(
            orders_count=Count(
                "order_items__order",
                filter=Q(order_items__order__status=Order.Status.COMPLETED),
                distinct=True,
            ),
            total_quantity=Coalesce(
                Sum(
                    "order_items__quantity",
                    filter=Q(
                        order_items__order__status=Order.Status.COMPLETED
                    ),
                ),
                0,
            ),
            likes_count=Count("likes", distinct=True),
        )
    )

    top_products = [
        {
            "product_id": product.id,
            "product_name": product.name,
            "orders_count": product.orders_count,
            "total_quantity": product.total_quantity,
            "likes_count": product.likes_count,
        }
        for product in product_perf_qs.filter(orders_count__gt=0).order_by(
            "-total_quantity",
            "-orders_count",
            "-likes_count",
            "-id",
        )[:5]
    ]

    top_liked_products = [
        {
            "product_id": product.id,
            "product_name": product.name,
            "likes_count": product.likes_count,
            "orders_count": product.orders_count,
        }
        for product in product_perf_qs.filter(likes_count__gt=0).order_by(
            "-likes_count",
            "-orders_count",
            "-id",
        )[:5]
    ]

    products_by_category = [
        {
            "category_id": row["category_id"],
            "category_name": row["category__name"],
            "products_count": row["products_count"],
        }
        for row in Product.objects.filter(
            store=store,
            is_active=True,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .values("category_id", "category__name")
        .annotate(products_count=Count("id"))
        .order_by("-products_count", "category_id")
    ]

    followers_count = StoreFollow.objects.filter(store=store).count()
    total_likes = ProductLike.objects.filter(product__store=store).count()

    low_demand_products = [
        {
            "product_id": product.id,
            "product_name": product.name,
            "orders_count": product.orders_count,
            "likes_count": product.likes_count,
        }
        for product in product_perf_qs.filter(
            availability_status=Product.AvailabilityStatus.ACTIVE,
            orders_count=0,
        ).order_by("likes_count", "created_at", "id")[:5]
    ]

    active_offers = (
        Offer.objects.filter(
            product__store=store,
            status=Offer.Status.ACTIVE,
            starts_at__lte=now,
            ends_at__gte=now,
        )
        .filter(Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        .count()
    )

    participating_campaigns_details = [
        {
            "campaign_id": row["campaign_id"],
            "name": row["campaign__name"],
            "status": row["campaign__status"],
            "products_count": row["products_count"],
        }
        for row in CampaignProduct.objects.filter(product__store=store)
        .values("campaign_id", "campaign__name", "campaign__status")
        .annotate(products_count=Count("product_id", distinct=True))
        .order_by("-campaign_id")
    ]

    return {
        "store_id": store.id,
        "active_products": active_products,
        "total_orders": order_stats["total_orders"],
        "completed_orders": order_stats["completed_orders"],
        "rejected_orders": order_stats["rejected_orders"],
        "total_order_value_sar": _format_currency_total(
            order_stats["total_order_value_sar"]
        ),
        "total_order_value_yer": _format_currency_total(
            order_stats["total_order_value_yer"]
        ),
        "followers_count": followers_count,
        "total_likes": total_likes,
        "top_products": top_products,
        "top_liked_products": top_liked_products,
        "products_by_category": products_by_category,
        "active_offers": active_offers,
        "low_demand_products": low_demand_products,
        "participating_campaigns": len(participating_campaigns_details),
        "participating_campaigns_details": participating_campaigns_details,
        "generated_at": now,
    }


def compute_platform_analytics_metrics():
    """Compute platform-wide real metrics for the admin dashboard."""
    now = timezone.now()
    User = get_user_model()

    store_stats = Store.objects.aggregate(
        total_stores=Count("id"),
        approved_stores=Count("id", filter=Q(status=Store.Status.APPROVED)),
        pending_stores=Count("id", filter=Q(status=Store.Status.PENDING)),
        rejected_stores=Count("id", filter=Q(status=Store.Status.REJECTED)),
        suspended_stores=Count("id", filter=Q(status=Store.Status.SUSPENDED)),
    )
    verified_stores = (
        Store.objects.filter(
            verification_documents__status=VerificationDocument.Status.APPROVED
        )
        .distinct()
        .count()
    )

    active_products = Product.objects.filter(
        get_public_products_queryset_filter(),
        availability_status=Product.AvailabilityStatus.ACTIVE,
    ).count()
    inactive_products = Product.objects.filter(
        Q(is_active=False)
        | Q(availability_status=Product.AvailabilityStatus.ARCHIVED)
    ).count()

    active_offers = (
        Offer.objects.filter(
            status=Offer.Status.ACTIVE,
            starts_at__lte=now,
            ends_at__gte=now,
            product__is_active=True,
            product__availability_status=Product.AvailabilityStatus.ACTIVE,
            product__store__status=Store.Status.APPROVED,
            product__store__is_active=True,
            product__category__is_active=True,
        )
        .filter(Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        .count()
    )
    active_campaigns = SeasonalCampaign.objects.filter(
        status=SeasonalCampaign.Status.ACTIVE,
        starts_at__lte=now,
        ends_at__gte=now,
    ).count()

    total_likes = ProductLike.objects.count()
    total_follows = StoreFollow.objects.count()
    total_users = User.objects.count()
    active_users = User.objects.filter(is_active=True).count()
    owner_users = User.objects.filter(stores__isnull=False).distinct().count()
    supervisor_users = (
        User.objects.filter(
            Q(is_superuser=True) | Q(supervisor_permissions__is_active=True)
        )
        .distinct()
        .count()
    )
    customer_users = (
        User.objects.filter(is_superuser=False, stores__isnull=True)
        .exclude(supervisor_permissions__is_active=True)
        .distinct()
        .count()
    )
    open_reports = ProductReport.objects.filter(
        status__in=[
            ProductReport.Status.PENDING,
            ProductReport.Status.UNDER_REVIEW,
        ]
    ).count()
    order_stats = Order.objects.aggregate(
        total_orders=Count("id"),
        completed_orders=Count(
            "id",
            filter=Q(status=Order.Status.COMPLETED),
        ),
    )
    total_coordinator_sessions = CoordinatorSession.objects.count()

    stores_by_governorate = [
        {
            "governorate_id": row["district__governorate_id"],
            "governorate_name": row["district__governorate__name"],
            "stores_count": row["stores_count"],
        }
        for row in Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        )
        .values("district__governorate_id", "district__governorate__name")
        .annotate(stores_count=Count("id"))
        .order_by("-stores_count", "district__governorate_id")
    ]

    products_by_category = [
        {
            "category_id": row["category_id"],
            "category_name": row["category__name"],
            "products_count": row["products_count"],
        }
        for row in Product.objects.filter(
            get_public_products_queryset_filter(),
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .values("category_id", "category__name")
        .annotate(products_count=Count("id"))
        .order_by("-products_count", "category_id")
    ]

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
    active_products_subquery = (
        Product.objects.filter(
            store_id=OuterRef("pk"),
            is_active=True,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .order_by()
        .values("store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )

    top_stores_qs = (
        Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        )
        .select_related("district__governorate")
        .annotate(
            _followers_count=Coalesce(Subquery(followers_subquery), 0),
            _likes_count=Coalesce(Subquery(likes_subquery), 0),
            _active_products=Coalesce(Subquery(active_products_subquery), 0),
            _engagement_score=F("_followers_count") + F("_likes_count"),
        )
        .order_by(
            "-_engagement_score",
            "-_followers_count",
            "-_likes_count",
            "-id",
        )[:5]
    )

    top_stores = [
        {
            "store_id": st.id,
            "store_name": st.name,
            "username": st.username,
            "governorate_name": st.district.governorate.name,
            "followers_count": st._followers_count,
            "likes_count": st._likes_count,
            "active_products": st._active_products,
        }
        for st in top_stores_qs
    ]

    return {
        "total_stores": store_stats["total_stores"],
        "approved_stores": store_stats["approved_stores"],
        "pending_stores": store_stats["pending_stores"],
        "rejected_stores": store_stats["rejected_stores"],
        "active_products": active_products,
        "active_offers": active_offers,
        "total_likes": total_likes,
        "total_follows": total_follows,
        "total_users": total_users,
        "open_reports": open_reports,
        "total_coordinator_sessions": total_coordinator_sessions,
        "users_stats": {
            "total": total_users,
            "active": active_users,
            "owners": owner_users,
            "customers": customer_users,
            "supervisors": supervisor_users,
        },
        "stores_stats": {
            "total": store_stats["total_stores"],
            "approved": store_stats["approved_stores"],
            "pending": store_stats["pending_stores"],
            "rejected": store_stats["rejected_stores"],
            "suspended": store_stats["suspended_stores"],
            "verified": verified_stores,
        },
        "products_stats": {
            "active": active_products,
            "inactive": inactive_products,
            "active_offers": active_offers,
            "active_campaigns": active_campaigns,
        },
        "engagement_stats": {
            "total_follows": total_follows,
            "total_likes": total_likes,
            "total_orders": order_stats["total_orders"],
            "completed_orders": order_stats["completed_orders"],
            "total_coordinator_sessions": total_coordinator_sessions,
            "open_reports": open_reports,
        },
        "stores_by_governorate": stores_by_governorate,
        "products_by_category": products_by_category,
        "top_stores": top_stores,
        "generated_at": now,
    }


def _serialize_analytics_payload(payload):
    serialized = dict(payload)
    generated_at = serialized.get("generated_at")
    if generated_at is not None and hasattr(generated_at, "isoformat"):
        serialized["generated_at"] = generated_at.isoformat()
    return serialized


def _build_merchant_fallback_insights(metrics):
    recommendations = []
    total_orders = metrics.get("total_orders", 0) or 0
    rejected_orders = metrics.get("rejected_orders", 0) or 0
    active_products = metrics.get("active_products", 0) or 0
    active_offers = metrics.get("active_offers", 0) or 0
    low_demand = metrics.get("low_demand_products") or []
    followers_count = metrics.get("followers_count", 0) or 0

    if total_orders > 0 and rejected_orders > 0:
        ratio = rejected_orders / total_orders
        priority = "high" if ratio >= 0.2 else "medium"
        recommendations.append(
            {
                "recommendation": "مراجعة أسباب رفض الطلبات وتحديث توفر المنتجات قبل تأكيد الطلب.",
                "reason": f"تم تسجيل {rejected_orders} طلب مرفوض من أصل {total_orders} طلب.",
                "priority": priority,
                "based_on": ["rejected_orders", "total_orders"],
            }
        )

    if low_demand:
        recommendations.append(
            {
                "recommendation": "إضافة عروض ترويجية أو تحسين صور المنتجات الأقل طلباً لرفع المبيعات.",
                "reason": f"يوجد {len(low_demand)} منتجات نشطة لم تسجل طلبات مكتملة بعد.",
                "priority": "medium",
                "based_on": ["low_demand_products"],
            }
        )

    if active_products > 0 and active_offers == 0:
        recommendations.append(
            {
                "recommendation": "إنشاء عرض موسمي أو خصم مؤقت على أحد المنتجات الأكثر إعجاباً.",
                "reason": "لا توجد عروض فعالة حالياً على منتجات المتجر النشطة.",
                "priority": "low",
                "based_on": ["active_products", "active_offers"],
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "recommendation": "الاستمرار في نشر المنتجات ومشاركة رابط المتجر لجذب مزيد من المتابعين.",
                "reason": f"المتجر يضم {active_products} منتجات نشطة و{followers_count} متابعين.",
                "priority": "low",
                "based_on": ["active_products", "followers_count"],
            }
        )

    summary = (
        f"لدى المتجر {active_products} منتجات نشطة و{total_orders} طلبات إجمالاً "
        f"و{followers_count} متابعين و{metrics.get('total_likes', 0)} إعجاباً."
    )
    return {"summary": summary, "recommendations": recommendations}


def _build_platform_fallback_insights(metrics):
    recommendations = []
    pending_stores = metrics.get("pending_stores", 0) or 0
    approved_stores = metrics.get("approved_stores", 0) or 0
    active_products = metrics.get("active_products", 0) or 0
    active_offers = metrics.get("active_offers", 0) or 0
    total_sessions = metrics.get("total_coordinator_sessions", 0) or 0

    if pending_stores > 0:
        recommendations.append(
            {
                "recommendation": "تسريع مراجعة طلبات المتاجر المعلقة لتوسيع المعروض في المنصة.",
                "reason": f"يوجد حالياً {pending_stores} متاجر بانتظار المراجعة الإدارية.",
                "priority": "high" if pending_stores >= 5 else "medium",
                "based_on": ["pending_stores"],
            }
        )

    if active_products > 0 and active_offers == 0:
        recommendations.append(
            {
                "recommendation": "تشجيع الأسر المنتجة على إطلاق عروض موسمية وتنشيط الحملات.",
                "reason": "لا توجد عروض نشطة حالياً مقارنة بعدد المنتجات المتاحة.",
                "priority": "medium",
                "based_on": ["active_products", "active_offers"],
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "recommendation": "متابعة التوزيع الجغرافي للمتاجر ودعم الفئات الأكثر نمواً.",
                "reason": (
                    f"تضم المنصة {approved_stores} متاجر معتمدة و{active_products} منتجاً نشطاً "
                    f"و{total_sessions} جلسة منسّق ذكي."
                ),
                "priority": "low",
                "based_on": ["approved_stores", "active_products", "total_coordinator_sessions"],
            }
        )

    summary = (
        f"تضم المنصة {metrics.get('total_stores', 0)} متجراً ({approved_stores} معتمد، {pending_stores} قيد المراجعة)، "
        f"و{active_products} منتجاً نشطاً، و{total_sessions} جلسة في المنسّق الذكي."
    )
    return {"summary": summary, "recommendations": recommendations}


def _normalize_insights_response(raw_data, fallback):
    if not isinstance(raw_data, dict):
        return fallback
    inner = raw_data.get("insights")
    source_dict = inner if isinstance(inner, dict) else raw_data
    summary = str(source_dict.get("summary") or "").strip() or fallback["summary"]
    raw_recs = source_dict.get("recommendations")
    recommendations = (
        raw_recs if isinstance(raw_recs, list) else fallback["recommendations"]
    )
    return {
        "summary": summary,
        "recommendations": recommendations,
    }


def _post_analytics_service(
    path,
    upstream_payload,
    fallback_metrics,
    fallback_builder,
):
    fallback = fallback_builder(fallback_metrics)
    base_url = (getattr(settings, "ANALYTICS_SERVICE_URL", "") or "").rstrip("/")
    if not base_url:
        return fallback

    request_kwargs = {
        "json": upstream_payload,
        "timeout": (
            float(getattr(settings, "ANALYTICS_CONNECT_TIMEOUT", 3.0)),
            float(getattr(settings, "ANALYTICS_TIMEOUT", 10.0)),
        ),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.post(f"{base_url}{path}", **request_kwargs)
        if response.status_code >= 400:
            logger.warning(
                "Analytics service returned HTTP %s on path=%s; using Django fallback.",
                response.status_code,
                path,
            )
            return fallback
        data = response.json()
        return _normalize_insights_response(data, fallback)
    except (requests.RequestException, ValueError, TypeError) as exc:
        logger.warning(
            "Analytics service unavailable on path=%s (%s); using Django fallback.",
            path,
            type(exc).__name__,
        )
        return fallback


def fetch_merchant_insights(metrics):
    """Fetch store recommendations from analytics-service with safe Django fallback."""
    serialized_metrics = _serialize_analytics_payload(
        {
            **metrics,
            "likes": metrics.get("total_likes", 0),
            "orders": metrics.get("total_orders", 0),
        }
    )
    ai_payload = {
        "store_id": metrics["store_id"],
        "metrics": serialized_metrics,
    }
    return _post_analytics_service(
        "/api/v1/analytics/merchant-insights",
        ai_payload,
        metrics,
        _build_merchant_fallback_insights,
    )


def fetch_platform_insights(metrics):
    """Fetch platform-wide admin insights from analytics-service with safe fallback."""
    ai_payload = _serialize_analytics_payload(
        {
            **metrics,
            "total_products": metrics.get("active_products", 0),
            "coordinator_sessions_count": metrics.get(
                "total_coordinator_sessions", 0
            ),
            "top_governorates": metrics.get("stores_by_governorate", []),
            "top_categories": metrics.get("products_by_category", []),
        }
    )
    return _post_analytics_service(
        "/api/v1/analytics/platform-insights",
        ai_payload,
        metrics,
        _build_platform_fallback_insights,
    )
