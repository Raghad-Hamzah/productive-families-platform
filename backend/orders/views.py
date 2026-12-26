from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Product
from config.exceptions import ConflictError
from notifications.models import Notification
from notifications.services import (
    create_notification,
    get_store_notification_recipients,
)
from stores.models import Store

from .models import CartItem, Order
from .permissions import can_manage_store_orders
from .serializers import (
    CartItemAddSerializer,
    CartItemUpdateSerializer,
    CartResponseSerializer,
    CartSyncResponseSerializer,
    CartSyncSerializer,
    DirectOrderSerializer,
    OrderCheckoutResponseSerializer,
    OrderCheckoutSerializer,
    OrderSerializer,
    OrderStatusUpdateSerializer,
)
from .services import (
    build_cart_payload,
    create_orders_atomically,
    ensure_user_not_blocked_from_store,
    is_product_purchasable,
    log_order_store_activity,
    notify_order_status_change_to_customer,
    resolve_delivery_address_snapshot,
    restore_order_inventory,
    validate_product_purchase_eligibility,
)

ALLOWED_ORDER_STATUS_TRANSITIONS = {
    Order.Status.PENDING: {
        Order.Status.ACCEPTED,
        Order.Status.REJECTED,
    },
    Order.Status.ACCEPTED: {Order.Status.PREPARING},
    Order.Status.PREPARING: {Order.Status.READY},
    Order.Status.READY: {Order.Status.COMPLETED},
}


def _orders_queryset():
    return Order.objects.select_related(
        "customer",
        "store",
    ).prefetch_related("items")


class CartView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Cart"],
        summary="عرض سلة التسوق مجمعة حسب المتجر والعملة (فصل SAR و YER)",
        responses={200: CartResponseSerializer},
    )
    def get(self, request):
        return Response(
            build_cart_payload(request.user, request=request),
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Cart"],
        summary="تفريغ سلة التسوق بالكامل",
        responses={204: None},
    )
    def delete(self, request):
        CartItem.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class CartItemAddView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Cart"],
        summary="إضافة منتج إلى سلة التسوق",
        request=CartItemAddSerializer,
        responses={201: CartResponseSerializer},
    )
    def post(self, request):
        serializer = CartItemAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        product_id = serializer.validated_data["product_id"]
        quantity = serializer.validated_data["quantity"]

        product = get_object_or_404(
            Product.objects.select_related("store", "category"),
            pk=product_id,
        )

        with transaction.atomic():
            existing = (
                CartItem.objects.select_for_update()
                .filter(user=request.user, product=product)
                .first()
            )
            target_quantity = quantity + (existing.quantity if existing else 0)
            validate_product_purchase_eligibility(
                product,
                request.user,
                target_quantity,
            )
            if existing is None:
                CartItem.objects.create(
                    user=request.user,
                    product=product,
                    quantity=target_quantity,
                )
            else:
                existing.quantity = target_quantity
                existing.save(update_fields=["quantity", "updated_at"])

        return Response(
            build_cart_payload(request.user, request=request),
            status=status.HTTP_201_CREATED,
        )


class CartSyncView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Cart"],
        summary="مزامنة سلة الزائر عند تسجيل الدخول",
        request=CartSyncSerializer,
        responses={200: CartSyncResponseSerializer},
    )
    def post(self, request):
        serializer = CartSyncSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        incoming_items = serializer.validated_data["items"]
        merged_quantities = {}
        for entry in incoming_items:
            pid = entry["product_id"]
            merged_quantities[pid] = (
                merged_quantities.get(pid, 0) + entry["quantity"]
            )

        products_map = {
            product.id: product
            for product in Product.objects.select_related(
                "store",
                "category",
            ).filter(pk__in=merged_quantities.keys())
        }

        synced_count = 0
        skipped_items = []

        with transaction.atomic():
            for product_id, qty in merged_quantities.items():
                product = products_map.get(product_id)
                if product is None or not is_product_purchasable(product):
                    skipped_items.append(
                        {"product_id": product_id, "reason": "unavailable"}
                    )
                    continue

                try:
                    ensure_user_not_blocked_from_store(
                        request.user,
                        product.store,
                    )
                except PermissionDenied:
                    skipped_items.append(
                        {"product_id": product_id, "reason": "blocked"}
                    )
                    continue

                if product.quantity <= 0:
                    skipped_items.append(
                        {"product_id": product_id, "reason": "out_of_stock"}
                    )
                    continue

                existing = (
                    CartItem.objects.select_for_update()
                    .filter(user=request.user, product=product)
                    .first()
                )
                target_qty = min(
                    (existing.quantity if existing else 0) + qty,
                    product.quantity,
                )
                if target_qty <= 0:
                    skipped_items.append(
                        {"product_id": product_id, "reason": "out_of_stock"}
                    )
                    continue

                if existing is None:
                    CartItem.objects.create(
                        user=request.user,
                        product=product,
                        quantity=target_qty,
                    )
                else:
                    existing.quantity = target_qty
                    existing.save(update_fields=["quantity", "updated_at"])
                synced_count += 1

        payload = build_cart_payload(request.user, request=request)
        payload["synced_count"] = synced_count
        payload["skipped_items"] = skipped_items
        return Response(payload, status=status.HTTP_200_OK)


class CartItemDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Cart"],
        summary="تعديل كمية منتج في السلة (أو حذفه عند quantity=0)",
        request=CartItemUpdateSerializer,
        responses={200: CartResponseSerializer},
    )
    def patch(self, request, item_id):
        cart_item = get_object_or_404(
            CartItem.objects.select_related("product__store", "product__category"),
            pk=item_id,
            user=request.user,
        )
        serializer = CartItemUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        quantity = serializer.validated_data["quantity"]
        if quantity == 0:
            cart_item.delete()
        else:
            validate_product_purchase_eligibility(
                cart_item.product,
                request.user,
                quantity,
            )
            cart_item.quantity = quantity
            cart_item.save(update_fields=["quantity", "updated_at"])

        return Response(
            build_cart_payload(request.user, request=request),
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Cart"],
        summary="حذف عنصر من سلة التسوق",
        responses={204: None},
    )
    def delete(self, request, item_id):
        cart_item = get_object_or_404(
            CartItem,
            pk=item_id,
            user=request.user,
        )
        cart_item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class OrderCheckoutView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["Orders"],
        summary="إتمام الشراء من السلة (تجزئة تلقائية لكل متجر وعملة)",
        request=OrderCheckoutSerializer,
        responses={201: OrderCheckoutResponseSerializer},
    )
    def post(self, request):
        serializer = OrderCheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        delivery_address = resolve_delivery_address_snapshot(
            data["delivery_address"]
        )

        cart_qs = CartItem.objects.filter(user=request.user).select_related(
            "product"
        )
        store_id = data.get("store_id")
        currency = data.get("currency")
        if store_id is not None:
            cart_qs = cart_qs.filter(product__store_id=store_id)
        if currency is not None:
            cart_qs = cart_qs.filter(product__currency=currency)

        cart_items = list(cart_qs.order_by("created_at", "id"))
        if not cart_items:
            raise serializers.ValidationError(
                {"detail": "سلة التسوق فارغة أو لا توجد منتجات مطابقة للتصفية."}
            )

        line_requests = [
            {"product_id": item.product_id, "quantity": item.quantity}
            for item in cart_items
        ]
        orders = create_orders_atomically(
            customer=request.user,
            line_requests=line_requests,
            delivery_address=delivery_address,
            payment_method=data["payment_method"],
            payment_reference=data.get("payment_reference", ""),
            payment_receipt=data.get("payment_receipt"),
            customer_note=data.get("customer_note", ""),
            cart_items_to_delete=cart_items,
        )

        order_ids = [o.id for o in orders]
        reloaded_orders = list(
            _orders_queryset().filter(pk__in=order_ids).order_by("id")
        )
        return Response(
            {
                "orders": OrderSerializer(
                    reloaded_orders,
                    many=True,
                    context={"request": request},
                ).data,
                "orders_count": len(reloaded_orders),
            },
            status=status.HTTP_201_CREATED,
        )


class OrderDirectCreateView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["Orders"],
        summary="الطلب المباشر لمنتج واحد («الطلب الآن»)",
        request=DirectOrderSerializer,
        responses={201: OrderSerializer},
    )
    def post(self, request):
        serializer = DirectOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        delivery_address = resolve_delivery_address_snapshot(
            data["delivery_address"]
        )
        orders = create_orders_atomically(
            customer=request.user,
            line_requests=[
                {
                    "product_id": data["product_id"],
                    "quantity": data["quantity"],
                }
            ],
            delivery_address=delivery_address,
            payment_method=data["payment_method"],
            payment_reference=data.get("payment_reference", ""),
            payment_receipt=data.get("payment_receipt"),
            customer_note=data.get("customer_note", ""),
            cart_items_to_delete=None,
        )
        reloaded = _orders_queryset().get(pk=orders[0].pk)
        return Response(
            OrderSerializer(reloaded, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class CustomerOrderListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = OrderSerializer

    def get_queryset(self):
        queryset = _orders_queryset().filter(customer=self.request.user)
        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(Order.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة الطلب غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)
        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Orders"],
        summary="عرض طلبات العميل الحالي",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
        ],
        responses={200: OrderSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class OrderDetailView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Orders"],
        summary="عرض تفاصيل طلب (للعميل أو مالك/موظف المتجر بصلاحية manage_orders)",
        responses={200: OrderSerializer},
    )
    def get(self, request, order_id):
        order = get_object_or_404(_orders_queryset(), pk=order_id)
        if not (
            order.customer_id == request.user.id
            or can_manage_store_orders(request.user, order.store)
        ):
            raise PermissionDenied(
                "ليس لديك صلاحية الاطلاع على تفاصيل هذا الطلب."
            )
        return Response(
            OrderSerializer(order, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class CustomerOrderCancelView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Orders"],
        summary="إلغاء الطلب من العميل (فقط عندما يكون pending) مع إرجاع المخزون",
        request=None,
        responses={200: OrderSerializer},
    )
    def post(self, request, order_id):
        with transaction.atomic():
            order = get_object_or_404(
                Order.objects.select_for_update().select_related(
                    "customer", "store", "store__owner"
                ),
                pk=order_id,
            )
            if order.customer_id != request.user.id:
                raise PermissionDenied(
                    "فقط صاحب الطلب يمكنه إلغاء الطلب."
                )
            if order.status != Order.Status.PENDING:
                raise ConflictError(
                    "لا يمكن إلغاء الطلب إلا عندما يكون في حالة قيد الانتظار (pending)."
                )

            restore_order_inventory(order)
            order.status = Order.Status.CANCELLED
            order.save(update_fields=["status", "updated_at"])

            for recipient in get_store_notification_recipients(
                order.store,
                required_permission="view_notifications",
                exclude_user_id=request.user.id,
            ):
                create_notification(
                    recipient=recipient,
                    notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
                    title=f"تم إلغاء الطلب #{order.order_number}",
                    body=f"قام العميل {request.user.full_name} بإلغاء الطلب #{order.order_number}.",
                    related_object_type="Order",
                    related_object_id=order.id,
                )

        reloaded = _orders_queryset().get(pk=order.id)
        return Response(
            OrderSerializer(reloaded, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class StoreOrderListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = OrderSerializer

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if not can_manage_store_orders(self.request.user, store):
            raise PermissionDenied(
                "ليس لديك صلاحية إدارة طلبات هذا المتجر."
            )

        queryset = _orders_queryset().filter(store=store)
        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(Order.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة الطلب غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)
        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Store Orders"],
        summary="عرض طلبات المتجر (للمالك أو الموظف بصلاحية manage_orders)",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
        ],
        responses={200: OrderSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class StoreOrderStatusUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Store Orders"],
        summary="تحديث حالة الطلب في المتجر مع إرجاع المخزون عند الرفض وإشعار العميل",
        request=OrderStatusUpdateSerializer,
        responses={200: OrderSerializer},
    )
    def post(self, request, store_id, order_id):
        store = get_object_or_404(Store, pk=store_id)
        if not can_manage_store_orders(request.user, store):
            raise PermissionDenied(
                "ليس لديك صلاحية تحديث حالة طلبات هذا المتجر."
            )

        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]
        merchant_note = (
            serializer.validated_data.get("merchant_note") or ""
        ).strip()

        with transaction.atomic():
            order = get_object_or_404(
                Order.objects.select_for_update().select_related(
                    "customer",
                    "store",
                ),
                pk=order_id,
                store=store,
            )
            allowed_next = ALLOWED_ORDER_STATUS_TRANSITIONS.get(
                order.status,
                set(),
            )
            if new_status not in allowed_next:
                raise ConflictError(
                    f"لا يمكن الانتقال بحالة الطلب من '{order.status}' إلى '{new_status}'."
                )

            previous_status = order.status
            if new_status == Order.Status.REJECTED:
                restore_order_inventory(order)

            order.status = new_status
            if merchant_note:
                order.merchant_note = merchant_note
            order.save(update_fields=["status", "merchant_note", "updated_at"])

            notify_order_status_change_to_customer(
                order,
                new_status=new_status,
                merchant_note=merchant_note,
            )
            log_order_store_activity(
                order=order,
                actor=request.user,
                action="update_order_status",
                details={
                    "order_number": order.order_number,
                    "previous_status": previous_status,
                    "new_status": new_status,
                },
            )

        reloaded = _orders_queryset().get(pk=order.id)
        return Response(
            OrderSerializer(reloaded, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )
