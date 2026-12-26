import uuid
from collections import OrderedDict
from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from catalog.models import Product
from locations.models import District
from notifications.models import Notification
from notifications.services import (
    create_notification,
    get_store_notification_recipients,
)
from promotions.models import Offer
from stores.activity import record_store_activity
from stores.models import Store, StoreBlockedUser, StorePaymentAccount

from .models import CartItem, Order, OrderItem

ORDER_STATUS_LABELS = {
    Order.Status.PENDING: "قيد الانتظار",
    Order.Status.ACCEPTED: "مقبول",
    Order.Status.REJECTED: "مرفوض",
    Order.Status.PREPARING: "قيد التجهيز",
    Order.Status.READY: "جاهز للتسليم",
    Order.Status.COMPLETED: "مكتمل",
    Order.Status.CANCELLED: "ملغي",
}


def generate_unique_order_number():
    stamp = timezone.now().strftime("%Y%m%d%H%M%S")
    return f"ORD-{stamp}-{uuid.uuid4().hex[:6].upper()}"


def is_product_purchasable(product):
    return (
        product.is_active
        and product.availability_status == Product.AvailabilityStatus.ACTIVE
        and product.category.is_active
        and product.store.status == Store.Status.APPROVED
        and product.store.is_active
    )


def ensure_user_not_blocked_from_store(user, store):
    if StoreBlockedUser.objects.filter(store=store, user=user).exists():
        raise PermissionDenied(
            "لا يمكنك إتمام الطلب من هذا المتجر لأن حسابك محظور لديه."
        )


def validate_product_purchase_eligibility(product, user, quantity):
    if not is_product_purchasable(product):
        raise serializers.ValidationError(
            {"product_id": "هذا المنتج غير متاح للشراء حالياً."}
        )
    ensure_user_not_blocked_from_store(user, product.store)
    if quantity <= 0:
        raise serializers.ValidationError(
            {"quantity": "الكمية المطلوبة يجب أن تكون 1 على الأقل."}
        )
    if product.quantity < quantity:
        raise serializers.ValidationError(
            {
                "quantity": (
                    f"الكمية المطلوبة للمنتج «{product.name}» تتجاوز المتاح ({product.quantity})."
                )
            }
        )


def get_active_offers_map(product_ids, now=None):
    if not product_ids:
        return {}
    current = now or timezone.now()
    offers = (
        Offer.objects.filter(
            product_id__in=product_ids,
            status=Offer.Status.ACTIVE,
            starts_at__lte=current,
            ends_at__gte=current,
        )
        .filter(Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        .order_by("-created_at", "-id")
    )
    offer_map = {}
    for offer in offers:
        if offer.product_id not in offer_map:
            offer_map[offer.product_id] = offer
    return offer_map


def get_supported_payment_methods_for_product(
    product,
    has_active_bank_account=None,
):
    if has_active_bank_account is None:
        has_active_bank_account = StorePaymentAccount.objects.filter(
            store=product.store,
            is_active=True,
        ).exists()

    supported = []
    if product.payment_options in {
        Product.PaymentOptions.CASH_ON_DELIVERY,
        Product.PaymentOptions.BOTH,
    }:
        supported.append(Order.PaymentMethod.CASH_ON_DELIVERY)

    if (
        product.payment_options
        in {
            Product.PaymentOptions.BANK_TRANSFER,
            Product.PaymentOptions.BOTH,
        }
        and has_active_bank_account
    ):
        supported.append(Order.PaymentMethod.BANK_TRANSFER)

    return supported


def _build_media_url(request, file_field):
    if not file_field:
        return None
    url = file_field.url
    if request is not None:
        return request.build_absolute_uri(url)
    return url


def _get_primary_image_url(product, request=None):
    images = list(product.images.all())
    for img in images:
        if img.is_primary:
            return _build_media_url(request, img.image)
    if images:
        return _build_media_url(request, images[0].image)
    return None


def build_cart_payload(user, request=None):
    """Build grouped cart payload separated strictly by (store_id, currency)."""
    cart_items = list(
        CartItem.objects.filter(user=user)
        .select_related(
            "product__store__district__governorate",
            "product__category",
        )
        .prefetch_related(
            "product__images",
            "product__store__payment_accounts",
        )
        .order_by("created_at", "id")
    )
    now = timezone.now()
    active_offers = get_active_offers_map(
        [item.product_id for item in cart_items],
        now=now,
    )

    serialized_items = []
    groups_map = OrderedDict()
    total_items_count = 0

    for cart_item in cart_items:
        product = cart_item.product
        store = product.store
        has_active_bank = any(
            acc.is_active for acc in store.payment_accounts.all()
        )
        supported_methods = get_supported_payment_methods_for_product(
            product,
            has_active_bank_account=has_active_bank,
        )
        offer = active_offers.get(product.id)
        offer_applicable = offer is not None and (
            offer.remaining_quantity is None
            or offer.remaining_quantity >= cart_item.quantity
        )
        unit_price = (
            offer.discount_price if offer_applicable else product.price
        )
        subtotal = (unit_price * cart_item.quantity).quantize(Decimal("0.01"))
        total_items_count += cart_item.quantity

        item_data = {
            "id": cart_item.id,
            "product_id": product.id,
            "product_name": product.name,
            "store_id": store.id,
            "store_name": store.name,
            "store_username": store.username,
            "currency": product.currency,
            "unit_price": f"{unit_price:.2f}",
            "original_price": f"{product.price:.2f}",
            "discount_price": (
                f"{offer.discount_price:.2f}" if offer_applicable else None
            ),
            "has_active_offer": offer_applicable,
            "active_offer_id": offer.id if offer_applicable else None,
            "quantity": cart_item.quantity,
            "subtotal": f"{subtotal:.2f}",
            "available_quantity": product.quantity,
            "payment_options": product.payment_options,
            "payment_options_supported": supported_methods,
            "primary_image": _get_primary_image_url(product, request=request),
            "is_available": bool(
                is_product_purchasable(product)
                and product.quantity >= cart_item.quantity
            ),
            "created_at": cart_item.created_at,
            "updated_at": cart_item.updated_at,
        }
        serialized_items.append(item_data)

        group_key = (store.id, product.currency)
        if group_key not in groups_map:
            groups_map[group_key] = {
                "store_id": store.id,
                "store_name": store.name,
                "store_username": store.username,
                "currency": product.currency,
                "subtotal_decimal": Decimal("0.00"),
                "supported_set": set(supported_methods),
                "items": [],
            }
        else:
            groups_map[group_key]["supported_set"] &= set(supported_methods)

        groups_map[group_key]["subtotal_decimal"] += subtotal
        groups_map[group_key]["items"].append(item_data)

    groups = []
    for group in groups_map.values():
        ordered_methods = [
            method
            for method in (
                Order.PaymentMethod.CASH_ON_DELIVERY,
                Order.PaymentMethod.BANK_TRANSFER,
            )
            if method in group["supported_set"]
        ]
        groups.append(
            {
                "store_id": group["store_id"],
                "store_name": group["store_name"],
                "store_username": group["store_username"],
                "currency": group["currency"],
                "subtotal": f"{group['subtotal_decimal']:.2f}",
                "payment_options_supported": ordered_methods,
                "items": group["items"],
            }
        )

    return {
        "items": serialized_items,
        "total_items_count": total_items_count,
        "groups": groups,
    }


def resolve_delivery_address_snapshot(address_data):
    district = (
        District.objects.select_related("governorate")
        .filter(
            pk=address_data["district_id"],
            governorate_id=address_data["governorate_id"],
            is_active=True,
            governorate__is_active=True,
        )
        .first()
    )
    if district is None:
        raise serializers.ValidationError(
            {
                "delivery_address": (
                    "المحافظة أو المديرية المحددة في عنوان التوصيل غير صالحة أو غير فعالة."
                )
            }
        )
    snapshot = {
        "recipient_name": " ".join(address_data["recipient_name"].split()),
        "phone": address_data["phone"].strip(),
        "governorate_id": district.governorate_id,
        "governorate_name": district.governorate.name,
        "district_id": district.id,
        "district_name": district.name,
        "address_line": " ".join(address_data["address_line"].split()),
    }
    additional = (address_data.get("additional_details") or "").strip()
    if additional:
        snapshot["additional_details"] = additional
    return snapshot


def create_orders_atomically(
    *,
    customer,
    line_requests,
    delivery_address,
    payment_method,
    payment_reference="",
    payment_receipt=None,
    customer_note="",
    cart_items_to_delete=None,
):
    """
    Create one Order per (store, currency) inside transaction.atomic().

    Locks product and active offer rows with select_for_update(), verifies stock,
    blocking, payment method compatibility, and store payment accounts, deducts stock
    and offer remaining_quantity, cleans purchased cart items, and notifies stores.
    """
    if not line_requests:
        raise serializers.ValidationError(
            {"detail": "لا توجد منتجات لإتمام الطلب."}
        )

    now = timezone.now()
    sorted_product_ids = sorted({entry["product_id"] for entry in line_requests})
    created_orders = []

    with transaction.atomic():
        locked_products = {
            product.id: product
            for product in (
                Product.objects.select_for_update()
                .select_related("store__owner", "category")
                .filter(pk__in=sorted_product_ids)
                .order_by("id")
            )
        }
        locked_offers_qs = (
            Offer.objects.select_for_update()
            .filter(
                product_id__in=sorted_product_ids,
                status=Offer.Status.ACTIVE,
                starts_at__lte=now,
                ends_at__gte=now,
            )
            .filter(
                Q(remaining_quantity__isnull=True)
                | Q(remaining_quantity__gt=0)
            )
            .order_by("-created_at", "-id")
        )
        locked_offers = {}
        for offer in locked_offers_qs:
            if offer.product_id not in locked_offers:
                locked_offers[offer.product_id] = offer

        # Group validated lines strictly by (store_id, currency)
        grouped_lines = OrderedDict()
        store_bank_cache = {}
        blocked_checked_stores = set()

        for entry in line_requests:
            product = locked_products.get(entry["product_id"])
            if product is None:
                raise serializers.ValidationError(
                    {"product_id": "أحد المنتجات المطلوبة غير موجود."}
                )

            qty = entry["quantity"]
            if product.store_id not in blocked_checked_stores:
                ensure_user_not_blocked_from_store(customer, product.store)
                blocked_checked_stores.add(product.store_id)

            if not is_product_purchasable(product):
                raise serializers.ValidationError(
                    {
                        "product_id": (
                            f"المنتج «{product.name}» غير متاح للطلب حالياً."
                        )
                    }
                )

            if product.quantity < qty:
                raise serializers.ValidationError(
                    {
                        "quantity": (
                            f"الكمية المتاحة من المنتج «{product.name}» هي {product.quantity} فقط."
                        )
                    }
                )

            if product.store_id not in store_bank_cache:
                store_bank_cache[product.store_id] = (
                    StorePaymentAccount.objects.filter(
                        store_id=product.store_id,
                        is_active=True,
                    ).exists()
                )
            has_bank = store_bank_cache[product.store_id]
            supported = get_supported_payment_methods_for_product(
                product,
                has_active_bank_account=has_bank,
            )
            if payment_method not in supported:
                if (
                    payment_method == Order.PaymentMethod.BANK_TRANSFER
                    and product.payment_options
                    in {
                        Product.PaymentOptions.BANK_TRANSFER,
                        Product.PaymentOptions.BOTH,
                    }
                    and not has_bank
                ):
                    raise serializers.ValidationError(
                        {
                            "payment_method": (
                                f"المتجر «{product.store.name}» لا يملك حساباً بنكياً فعالاً للتحويل حالياً."
                            )
                        }
                    )
                raise serializers.ValidationError(
                    {
                        "payment_method": (
                            f"طريقة الدفع المختارة غير مدعومة للمنتج «{product.name}»."
                        )
                    }
                )

            offer = locked_offers.get(product.id)
            if offer is not None and offer.remaining_quantity is not None:
                if offer.remaining_quantity < qty:
                    raise serializers.ValidationError(
                        {
                            "quantity": (
                                f"الكمية المطلوبة للمنتج «{product.name}» تتجاوز الكمية المتبقية في العرض ({offer.remaining_quantity})."
                            )
                        }
                    )

            unit_price = offer.discount_price if offer is not None else product.price
            line_subtotal = (unit_price * qty).quantize(Decimal("0.01"))

            group_key = (product.store_id, product.currency)
            if group_key not in grouped_lines:
                grouped_lines[group_key] = {
                    "store": product.store,
                    "currency": product.currency,
                    "total_amount": Decimal("0.00"),
                    "lines": [],
                }
            grouped_lines[group_key]["total_amount"] += line_subtotal
            grouped_lines[group_key]["lines"].append(
                {
                    "product": product,
                    "offer": offer,
                    "quantity": qty,
                    "unit_price": unit_price,
                    "subtotal": line_subtotal,
                }
            )

        receipt_content = None
        receipt_name = None
        if payment_receipt is not None and len(grouped_lines) > 1:
            payment_receipt.seek(0)
            receipt_content = payment_receipt.read()
            receipt_name = payment_receipt.name or "receipt.jpg"
            payment_receipt.seek(0)

        from django.core.files.base import ContentFile

        for idx, group in enumerate(grouped_lines.values()):
            store = group["store"]
            order_receipt = payment_receipt
            if idx > 0 and receipt_content is not None:
                order_receipt = ContentFile(receipt_content, name=receipt_name)

            order = Order.objects.create(
                order_number=generate_unique_order_number(),
                customer=customer,
                store=store,
                status=Order.Status.PENDING,
                payment_method=payment_method,
                payment_reference=(payment_reference or "").strip(),
                payment_receipt=order_receipt,
                total_amount=group["total_amount"],
                currency=group["currency"],
                delivery_address=delivery_address,
                customer_note=(customer_note or "").strip(),
            )

            for line in group["lines"]:
                product = line["product"]
                offer = line["offer"]
                qty = line["quantity"]

                OrderItem.objects.create(
                    order=order,
                    product=product,
                    offer=offer,
                    product_name_snapshot=product.name,
                    unit_price=line["unit_price"],
                    currency=order.currency,
                    quantity=qty,
                    subtotal=line["subtotal"],
                )

                product.quantity -= qty
                if product.quantity == 0:
                    product.availability_status = (
                        Product.AvailabilityStatus.OUT_OF_STOCK
                    )
                product.save(
                    update_fields=[
                        "quantity",
                        "availability_status",
                        "updated_at",
                    ]
                )

                if offer is not None and offer.remaining_quantity is not None:
                    offer.remaining_quantity -= qty
                    offer.save(
                        update_fields=["remaining_quantity", "updated_at"]
                    )

            created_orders.append(order)

            for recipient in get_store_notification_recipients(
                store,
                required_permission="view_notifications",
                exclude_user_id=customer.id,
            ):
                create_notification(
                    recipient=recipient,
                    notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
                    title=f"طلب جديد #{order.order_number}",
                    body=(
                        f"وصلك طلب جديد بقيمة {order.total_amount} {order.currency} "
                        f"من {customer.full_name}."
                    ),
                    related_object_type="Order",
                    related_object_id=order.id,
                )

        if cart_items_to_delete is not None:
            CartItem.objects.filter(
                pk__in=[item.pk for item in cart_items_to_delete]
            ).delete()

    return created_orders


def restore_order_inventory(order):
    """Restore product quantities and offer remaining quantities for an Order inside atomic."""
    items = list(order.items.select_related("product", "offer").all())
    product_ids = sorted({item.product_id for item in items if item.product_id})
    offer_ids = sorted({item.offer_id for item in items if item.offer_id})

    locked_products = {
        p.id: p
        for p in Product.objects.select_for_update()
        .filter(pk__in=product_ids)
        .order_by("id")
    }
    locked_offers = {
        o.id: o
        for o in Offer.objects.select_for_update()
        .filter(pk__in=offer_ids)
        .order_by("id")
    }

    for item in items:
        if item.product_id and item.product_id in locked_products:
            product = locked_products[item.product_id]
            product.quantity += item.quantity
            if (
                product.availability_status
                == Product.AvailabilityStatus.OUT_OF_STOCK
                and product.quantity > 0
            ):
                product.availability_status = Product.AvailabilityStatus.ACTIVE
            product.save(
                update_fields=["quantity", "availability_status", "updated_at"]
            )

        if item.offer_id and item.offer_id in locked_offers:
            offer = locked_offers[item.offer_id]
            if offer.remaining_quantity is not None:
                restored = offer.remaining_quantity + item.quantity
                if offer.quantity_limit is not None:
                    restored = min(offer.quantity_limit, restored)
                offer.remaining_quantity = restored
                offer.save(update_fields=["remaining_quantity", "updated_at"])


def notify_order_status_change_to_customer(order, new_status, merchant_note=""):
    label = ORDER_STATUS_LABELS.get(new_status, new_status)
    body = f"تم تحديث حالة طلبك #{order.order_number} من متجر «{order.store.name}» إلى: {label}."
    if merchant_note:
        body += f"\nملاحظة التاجر: {merchant_note}"
    create_notification(
        recipient=order.customer,
        notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
        title=f"تحديث حالة الطلب #{order.order_number}",
        body=body,
        related_object_type="Order",
        related_object_id=order.id,
    )


def log_order_store_activity(order, actor, action, details=None):
    record_store_activity(
        store=order.store,
        actor=actor,
        action=action,
        target_type="Order",
        target_id=order.id,
        details=details or {"order_number": order.order_number},
    )
