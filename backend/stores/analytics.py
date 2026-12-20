from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from catalog.models import Product
from orders.models import Order
from promotions.models import CampaignProduct, Offer

from .models import StoreEmployee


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
        "top_products": top_products,
        "active_offers": active_offers,
        "low_demand_products": low_demand_products,
        "participating_campaigns": len(participating_campaigns_details),
        "participating_campaigns_details": participating_campaigns_details,
        "generated_at": now,
    }
