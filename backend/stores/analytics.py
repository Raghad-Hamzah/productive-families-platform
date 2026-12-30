import logging
from collections import defaultdict

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce, TruncMonth
from django.utils import timezone

from catalog.ai_gateway import get_ai_internal_headers
from catalog.models import Category, Product
from catalog.permissions import get_public_products_queryset_filter
from coordinator.models import CoordinatorSession
from interactions.models import ProductLike, ProductReport, StoreFollow
from orders.models import Order
from promotions.models import CampaignProduct, Offer, SeasonalCampaign

from .models import Store, StoreEmployee, VerificationDocument

logger = logging.getLogger(__name__)

# Python datetime.weekday(): Mon=0..Sun=6. Order Sat..Fri for Arabic UI.
WEEKDAY_AR_ORDER = [
    (5, "السبت"),
    (6, "الأحد"),
    (0, "الإثنين"),
    (1, "الثلاثاء"),
    (2, "الأربعاء"),
    (3, "الخميس"),
    (4, "الجمعة"),
]
HEATMAP_PERIODS = [
    ("00-06", 0, 6),
    ("06-12", 6, 12),
    ("12-18", 12, 18),
    ("18-24", 18, 24),
]

IN_PROGRESS_ORDER_STATUSES = [
    Order.Status.PENDING,
    Order.Status.ACCEPTED,
    Order.Status.PREPARING,
    Order.Status.READY,
]
CANCELLED_REJECTED_ORDER_STATUSES = [
    Order.Status.CANCELLED,
    Order.Status.REJECTED,
]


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


def _last_n_months(now, n=6):
    """Return oldest-to-newest list of (month_key 'YYYY-MM', month_start_dt)."""
    local_now = timezone.localtime(now)
    year = local_now.year
    month = local_now.month
    months = []
    for _ in range(n):
        start_dt = local_now.replace(
            year=year,
            month=month,
            day=1,
            hour=0,
            minute=0,
            second=0,
            microsecond=0,
        )
        months.append((f"{year:04d}-{month:02d}", start_dt))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    months.reverse()
    return months


def _monthly_counts_map(queryset, date_field, start_dt, extra_filter=None):
    qs = queryset.filter(**{f"{date_field}__gte": start_dt})
    if extra_filter is not None:
        qs = qs.filter(extra_filter)
    rows = (
        qs.annotate(_month=TruncMonth(date_field))
        .values("_month")
        .annotate(total=Count("id", distinct=True))
    )
    result = {}
    for row in rows:
        dt = row["_month"]
        if dt is not None:
            key = f"{dt.year:04d}-{dt.month:02d}"
            result[key] = int(row["total"] or 0)
    return result


def _build_activity_heatmap(timestamps):
    """Aggregate timestamps into 7 Arabic weekdays x 4 time periods & 24 hours."""
    day_hour_counts = defaultdict(lambda: [0] * 24)
    for dt in timestamps:
        if dt is None:
            continue
        local_dt = timezone.localtime(dt) if timezone.is_aware(dt) else dt
        day_hour_counts[local_dt.weekday()][local_dt.hour] += 1

    heatmap = []
    for py_weekday, day_name in WEEKDAY_AR_ORDER:
        hours = day_hour_counts[py_weekday]
        periods = [
            {
                "label": label,
                "count": sum(hours[start_h:end_h]),
            }
            for label, start_h, end_h in HEATMAP_PERIODS
        ]
        heatmap.append(
            {
                "day_index": py_weekday,
                "day_name": day_name,
                "total": sum(hours),
                "periods": periods,
                "hours": list(hours),
            }
        )
    return heatmap


def _compute_orders_status_breakdown(order_queryset):
    stats = order_queryset.aggregate(
        completed=Count("id", filter=Q(status=Order.Status.COMPLETED)),
        in_progress=Count("id", filter=Q(status__in=IN_PROGRESS_ORDER_STATUSES)),
        cancelled_rejected=Count(
            "id",
            filter=Q(status__in=CANCELLED_REJECTED_ORDER_STATUSES),
        ),
    )
    return {
        "completed": int(stats["completed"] or 0),
        "in_progress": int(stats["in_progress"] or 0),
        "cancelled_rejected": int(stats["cancelled_rejected"] or 0),
    }


def _compute_offers_vs_regular_orders(order_queryset):
    total = order_queryset.count()
    with_offer = (
        order_queryset.filter(items__offer__isnull=False).distinct().count()
    )
    return {
        "with_offer": with_offer,
        "without_offer": max(0, total - with_offer),
    }


def _compute_products_status_breakdown(product_queryset):
    stats = product_queryset.aggregate(
        active=Count(
            "id",
            filter=Q(
                is_active=True,
                availability_status=Product.AvailabilityStatus.ACTIVE,
            ),
        ),
        out_of_stock=Count(
            "id",
            filter=Q(
                is_active=True,
                availability_status=Product.AvailabilityStatus.OUT_OF_STOCK,
            ),
        ),
        draft_or_inactive=Count(
            "id",
            filter=Q(is_active=False)
            | Q(
                availability_status__in=[
                    Product.AvailabilityStatus.DRAFT,
                    Product.AvailabilityStatus.ARCHIVED,
                ]
            ),
        ),
    )
    return {
        "active": int(stats["active"] or 0),
        "draft_or_inactive": int(stats["draft_or_inactive"] or 0),
        "out_of_stock": int(stats["out_of_stock"] or 0),
    }


def compute_store_analytics_metrics(store):
    """Compute real PostgreSQL store metrics without any sales/revenue figures."""
    now = timezone.now()
    months = _last_n_months(now, n=6)
    window_start = months[0][1]

    store_products = Product.objects.filter(store=store)
    active_products = store_products.filter(
        is_active=True,
        availability_status=Product.AvailabilityStatus.ACTIVE,
    ).count()

    store_orders = Order.objects.filter(store=store)
    order_stats = store_orders.aggregate(
        total_orders=Count("id"),
        completed_orders=Count(
            "id",
            filter=Q(status=Order.Status.COMPLETED),
        ),
        rejected_orders=Count(
            "id",
            filter=Q(status=Order.Status.REJECTED),
        ),
    )

    product_perf_qs = (
        store_products.filter(is_active=True)
        .exclude(availability_status=Product.AvailabilityStatus.ARCHIVED)
        .annotate(
            orders_count=Count(
                "order_items__order",
                distinct=True,
            ),
            total_quantity=Coalesce(
                Sum("order_items__quantity"),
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
            "views_count": product.views_count,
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
            "views_count": product.views_count,
        }
        for product in product_perf_qs.filter(likes_count__gt=0).order_by(
            "-likes_count",
            "-orders_count",
            "-id",
        )[:5]
    ]

    top_viewed_products = [
        {
            "product_id": product.id,
            "product_name": product.name,
            "views_count": product.views_count,
            "likes_count": product.likes_count,
            "orders_count": product.orders_count,
        }
        for product in product_perf_qs.filter(views_count__gt=0).order_by(
            "-views_count",
            "-likes_count",
            "-orders_count",
            "-id",
        )[:5]
    ]

    total_views = (
        store_products.exclude(
            availability_status=Product.AvailabilityStatus.ARCHIVED
        ).aggregate(total=Coalesce(Sum("views_count"), 0))["total"]
        or 0
    )

    products_by_category = [
        {
            "category_id": row["category_id"],
            "category_name": row["category__name"],
            "products_count": row["products_count"],
        }
        for row in store_products.filter(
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

    orders_monthly = _monthly_counts_map(
        store_orders,
        "created_at",
        window_start,
    )
    likes_monthly = _monthly_counts_map(
        ProductLike.objects.filter(product__store=store),
        "created_at",
        window_start,
    )
    followers_monthly = _monthly_counts_map(
        StoreFollow.objects.filter(store=store),
        "created_at",
        window_start,
    )
    monthly_growth = [
        {
            "month": month_key,
            "orders_count": orders_monthly.get(month_key, 0),
            "likes_count": likes_monthly.get(month_key, 0),
            "followers_count": followers_monthly.get(month_key, 0),
        }
        for month_key, _ in months
    ]

    heatmap_timestamps = (
        list(store_orders.values_list("created_at", flat=True))
        + list(
            ProductLike.objects.filter(product__store=store).values_list(
                "created_at",
                flat=True,
            )
        )
        + list(
            StoreFollow.objects.filter(store=store).values_list(
                "created_at",
                flat=True,
            )
        )
    )

    return {
        "store_id": store.id,
        "active_products": active_products,
        "total_orders": order_stats["total_orders"],
        "completed_orders": order_stats["completed_orders"],
        "rejected_orders": order_stats["rejected_orders"],
        "followers_count": followers_count,
        "total_likes": total_likes,
        "total_views": int(total_views),
        "top_products": top_products,
        "top_liked_products": top_liked_products,
        "top_viewed_products": top_viewed_products,
        "products_by_category": products_by_category,
        "active_offers": active_offers,
        "low_demand_products": low_demand_products,
        "participating_campaigns": len(participating_campaigns_details),
        "participating_campaigns_details": participating_campaigns_details,
        "monthly_growth": monthly_growth,
        "orders_by_status": _compute_orders_status_breakdown(store_orders),
        "products_by_status": _compute_products_status_breakdown(
            store_products
        ),
        "offers_vs_regular_orders": _compute_offers_vs_regular_orders(
            store_orders
        ),
        "activity_heatmap": _build_activity_heatmap(heatmap_timestamps),
        "generated_at": now,
    }


def compute_platform_analytics_metrics():
    """Compute clean platform-wide PostgreSQL metrics and 4 chart bundles."""
    now = timezone.now()
    User = get_user_model()
    months = _last_n_months(now, n=6)
    window_start = months[0][1]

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
    unverified_stores = max(0, store_stats["total_stores"] - verified_stores)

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
    inactive_users = max(0, total_users - active_users)
    owner_users = User.objects.filter(stores__isnull=False).distinct().count()
    employee_users = (
        User.objects.filter(
            store_employments__employment_status=StoreEmployee.EmploymentStatus.ACTIVE
        )
        .distinct()
        .count()
    )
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

    all_orders = Order.objects.all()
    order_stats = all_orders.aggregate(
        total_orders=Count("id"),
        completed_orders=Count(
            "id",
            filter=Q(status=Order.Status.COMPLETED),
        ),
    )
    total_coordinator_sessions = CoordinatorSession.objects.count()

    # 6-month growth maps
    users_monthly = _monthly_counts_map(User.objects, "created_at", window_start)
    stores_monthly = _monthly_counts_map(
        Store.objects,
        "created_at",
        window_start,
    )
    approved_stores_monthly = _monthly_counts_map(
        Store.objects,
        "created_at",
        window_start,
        extra_filter=Q(status=Store.Status.APPROVED),
    )
    orders_monthly = _monthly_counts_map(
        all_orders,
        "created_at",
        window_start,
    )
    products_monthly = _monthly_counts_map(
        Product.objects,
        "created_at",
        window_start,
    )
    owners_monthly = _monthly_counts_map(
        User.objects,
        "created_at",
        window_start,
        extra_filter=Q(stores__isnull=False),
    )

    monthly_growth = [
        {
            "month": m_key,
            "new_users": users_monthly.get(m_key, 0),
            "new_stores": stores_monthly.get(m_key, 0),
            "orders_count": orders_monthly.get(m_key, 0),
        }
        for m_key, _ in months
    ]
    new_users_monthly = [
        {
            "month": m_key,
            "count": users_monthly.get(m_key, 0),
        }
        for m_key, _ in months
    ]
    customers_vs_owners_monthly = [
        {
            "month": m_key,
            "customers": max(
                0,
                users_monthly.get(m_key, 0) - owners_monthly.get(m_key, 0),
            ),
            "store_owners": owners_monthly.get(m_key, 0),
        }
        for m_key, _ in months
    ]
    stores_monthly_growth = [
        {
            "month": m_key,
            "new_stores": stores_monthly.get(m_key, 0),
            "approved_stores": approved_stores_monthly.get(m_key, 0),
        }
        for m_key, _ in months
    ]
    products_orders_monthly = [
        {
            "month": m_key,
            "new_products": products_monthly.get(m_key, 0),
            "orders_count": orders_monthly.get(m_key, 0),
        }
        for m_key, _ in months
    ]

    users_by_governorate = [
        {
            "governorate_id": row["district__governorate_id"],
            "governorate_name": row["district__governorate__name"],
            "users_count": row["users_count"],
        }
        for row in User.objects.filter(district__isnull=False)
        .values("district__governorate_id", "district__governorate__name")
        .annotate(users_count=Count("id"))
        .order_by("-users_count", "district__governorate_id")
    ]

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

    stores_status_by_governorate = [
        {
            "governorate_id": row["district__governorate_id"],
            "governorate_name": row["district__governorate__name"],
            "approved": int(row["approved"] or 0),
            "pending": int(row["pending"] or 0),
            "rejected": int(row["rejected"] or 0),
            "suspended": int(row["suspended"] or 0),
            "total": int(row["total"] or 0),
        }
        for row in Store.objects.values(
            "district__governorate_id",
            "district__governorate__name",
        )
        .annotate(
            total=Count("id"),
            approved=Count("id", filter=Q(status=Store.Status.APPROVED)),
            pending=Count("id", filter=Q(status=Store.Status.PENDING)),
            rejected=Count("id", filter=Q(status=Store.Status.REJECTED)),
            suspended=Count("id", filter=Q(status=Store.Status.SUSPENDED)),
        )
        .order_by("-total", "district__governorate_id")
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

    cat_orders_subquery = (
        Order.objects.filter(items__product__category_id=OuterRef("pk"))
        .order_by()
        .values("items__product__category_id")
        .annotate(total=Count("id", distinct=True))
        .values("total")[:1]
    )
    cat_likes_subquery = (
        ProductLike.objects.filter(product__category_id=OuterRef("pk"))
        .order_by()
        .values("product__category_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    cat_products_subquery = (
        Product.objects.filter(
            category_id=OuterRef("pk"),
            is_active=True,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .order_by()
        .values("category_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    cat_views_subquery = (
        Product.objects.filter(category_id=OuterRef("pk"), is_active=True)
        .order_by()
        .values("category_id")
        .annotate(total=Sum("views_count"))
        .values("total")[:1]
    )
    top_categories_activity = [
        {
            "category_id": cat.id,
            "category_name": cat.name,
            "products_count": int(cat._products_count or 0),
            "orders_count": int(cat._orders_count or 0),
            "likes_count": int(cat._likes_count or 0),
            "views_count": int(cat._views_count or 0),
            "activity_score": int(cat._activity_score or 0),
        }
        for cat in Category.objects.filter(is_active=True)
        .annotate(
            _products_count=Coalesce(Subquery(cat_products_subquery), 0),
            _orders_count=Coalesce(Subquery(cat_orders_subquery), 0),
            _likes_count=Coalesce(Subquery(cat_likes_subquery), 0),
            _views_count=Coalesce(Subquery(cat_views_subquery), 0),
            _activity_score=F("_orders_count") + F("_likes_count"),
        )
        .order_by("-_activity_score", "-_orders_count", "-_likes_count", "id")[:10]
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
    orders_subquery = (
        Order.objects.filter(store_id=OuterRef("pk"))
        .order_by()
        .values("store_id")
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

    top_stores_ranked_qs = (
        Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        )
        .select_related("district__governorate")
        .annotate(
            _followers_count=Coalesce(Subquery(followers_subquery), 0),
            _likes_count=Coalesce(Subquery(likes_subquery), 0),
            _orders_count=Coalesce(Subquery(orders_subquery), 0),
            _active_products=Coalesce(Subquery(active_products_subquery), 0),
            _score=F("_followers_count")
            + F("_likes_count")
            + F("_orders_count"),
        )
        .order_by(
            "-_score",
            "-_followers_count",
            "-_likes_count",
            "-_orders_count",
            "-id",
        )[:10]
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
        for st in top_stores_ranked_qs[:5]
    ]
    top_stores_ranked = [
        {
            "store_id": st.id,
            "store_name": st.name,
            "username": st.username,
            "governorate_name": st.district.governorate.name,
            "followers_count": st._followers_count,
            "likes_count": st._likes_count,
            "orders_count": st._orders_count,
            "active_products": st._active_products,
            "score": st._score,
        }
        for st in top_stores_ranked_qs
    ]

    platform_products_perf = (
        Product.objects.select_related("store")
        .exclude(availability_status=Product.AvailabilityStatus.ARCHIVED)
        .annotate(
            orders_count=Count("order_items__order", distinct=True),
            total_quantity=Coalesce(Sum("order_items__quantity"), 0),
            likes_count=Count("likes", distinct=True),
        )
    )

    top_ordered_products = [
        {
            "product_id": p.id,
            "product_name": p.name,
            "store_id": p.store_id,
            "store_name": p.store.name,
            "orders_count": p.orders_count,
            "total_quantity": p.total_quantity,
            "likes_count": p.likes_count,
            "views_count": p.views_count,
        }
        for p in platform_products_perf.filter(orders_count__gt=0).order_by(
            "-total_quantity", "-orders_count", "-likes_count", "-id"
        )[:10]
    ]
    top_liked_products = [
        {
            "product_id": p.id,
            "product_name": p.name,
            "store_id": p.store_id,
            "store_name": p.store.name,
            "likes_count": p.likes_count,
            "orders_count": p.orders_count,
            "views_count": p.views_count,
        }
        for p in platform_products_perf.filter(likes_count__gt=0).order_by(
            "-likes_count", "-orders_count", "-views_count", "-id"
        )[:10]
    ]
    top_viewed_products = [
        {
            "product_id": p.id,
            "product_name": p.name,
            "store_id": p.store_id,
            "store_name": p.store.name,
            "views_count": p.views_count,
            "likes_count": p.likes_count,
            "orders_count": p.orders_count,
        }
        for p in platform_products_perf.filter(views_count__gt=0).order_by(
            "-views_count", "-likes_count", "-orders_count", "-id"
        )[:10]
    ]

    heatmap_timestamps = (
        list(all_orders.values_list("created_at", flat=True))
        + list(ProductLike.objects.values_list("created_at", flat=True))
        + list(StoreFollow.objects.values_list("created_at", flat=True))
    )
    activity_heatmap = _build_activity_heatmap(heatmap_timestamps)

    overview = {
        "kpis": {
            "total_users": total_users,
            "approved_stores": store_stats["approved_stores"],
            "active_products": active_products,
            "total_orders": order_stats["total_orders"],
            "completed_orders": order_stats["completed_orders"],
            "total_coordinator_sessions": total_coordinator_sessions,
        },
        "monthly_growth": monthly_growth,
        "orders_by_status": _compute_orders_status_breakdown(all_orders),
        "top_categories_activity": top_categories_activity,
        "activity_heatmap": activity_heatmap,
    }
    users_analytics = {
        "new_users_monthly": new_users_monthly,
        "account_types": {
            "customers": customer_users,
            "store_owners": owner_users,
            "store_employees": employee_users,
            "supervisors": supervisor_users,
        },
        "users_by_governorate": users_by_governorate,
        "active_vs_inactive": {
            "active": active_users,
            "inactive": inactive_users,
        },
        "customers_vs_owners_monthly": customers_vs_owners_monthly,
    }
    stores_analytics = {
        "stores_by_status": {
            "approved": store_stats["approved_stores"],
            "pending": store_stats["pending_stores"],
            "rejected": store_stats["rejected_stores"],
            "suspended": store_stats["suspended_stores"],
        },
        "verified_vs_unverified": {
            "verified": verified_stores,
            "unverified": unverified_stores,
        },
        "stores_monthly_growth": stores_monthly_growth,
        "top_stores_ranked": top_stores_ranked,
        "stores_by_governorate": stores_by_governorate,
        "stores_status_by_governorate": stores_status_by_governorate,
    }
    products_offers_analytics = {
        "top_ordered_products": top_ordered_products,
        "top_liked_products": top_liked_products,
        "top_viewed_products": top_viewed_products,
        "products_orders_monthly": products_orders_monthly,
        "products_by_status": _compute_products_status_breakdown(
            Product.objects.all()
        ),
        "offers_vs_regular_orders": _compute_offers_vs_regular_orders(
            all_orders
        ),
    }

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
        "overview": overview,
        "users_analytics": users_analytics,
        "stores_analytics": stores_analytics,
        "products_offers_analytics": products_offers_analytics,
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
        priority = "high" if (rejected_orders / total_orders) >= 0.2 else "medium"
        recommendations.append(
            {
                "recommendation": "تحديث مخزون المنتجات لتقليل الرفض.",
                "reason": f"{rejected_orders} طلب مرفوض من أصل {total_orders}.",
                "priority": priority,
                "based_on": ["rejected_orders", "total_orders"],
            }
        )

    if low_demand:
        recommendations.append(
            {
                "recommendation": "إطلاق عرض على المنتجات الأقل طلباً.",
                "reason": f"{len(low_demand)} منتجات نشطة بلا طلبات بعد.",
                "priority": "medium",
                "based_on": ["low_demand_products"],
            }
        )

    if active_products > 0 and active_offers == 0:
        recommendations.append(
            {
                "recommendation": "أضف عرضاً موسمياً لجذب تفاعل جديد.",
                "reason": "لا توجد عروض فعالة حالياً.",
                "priority": "low",
                "based_on": ["active_products", "active_offers"],
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "recommendation": "شارك رابط متجرك لزيادة المتابعين.",
                "reason": f"{active_products} منتجات نشطة و{followers_count} متابع.",
                "priority": "low",
                "based_on": ["active_products", "followers_count"],
            }
        )

    summary = (
        f"{active_products} منتجات نشطة • {total_orders} طلبات • "
        f"{followers_count} متابع • {metrics.get('total_likes', 0)} إعجاب."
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
                "recommendation": "مراجعة طلبات المتاجر المعلقة.",
                "reason": f"{pending_stores} متجر بانتظار الاعتماد.",
                "priority": "high" if pending_stores >= 5 else "medium",
                "based_on": ["pending_stores"],
            }
        )

    if active_products > 0 and active_offers == 0:
        recommendations.append(
            {
                "recommendation": "تنشيط عروض المناسبات الخاصة والمواسم في المنصة.",
                "reason": "لا توجد عروض فعالة حالياً.",
                "priority": "medium",
                "based_on": ["active_products", "active_offers"],
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "recommendation": "دعم الفئات والمحافظات الأعلى نشاطاً.",
                "reason": f"{approved_stores} متجر معتمد و{total_sessions} جلسة منسق.",
                "priority": "low",
                "based_on": ["approved_stores", "total_coordinator_sessions"],
            }
        )

    summary = (
        f"{approved_stores} متجر معتمد • {pending_stores} معلق • "
        f"{active_products} منتج نشط • {total_sessions} جلسة منسق."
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
