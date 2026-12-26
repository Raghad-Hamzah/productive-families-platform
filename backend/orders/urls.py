from django.urls import path

from .views import (
    CartItemAddView,
    CartItemDetailView,
    CartSyncView,
    CartView,
    CustomerOrderCancelView,
    CustomerOrderListView,
    OrderCheckoutView,
    OrderDetailView,
    OrderDirectCreateView,
    StoreOrderListView,
    StoreOrderStatusUpdateView,
)

urlpatterns = [
    path("cart", CartView.as_view(), name="cart-detail"),
    path("cart/items", CartItemAddView.as_view(), name="cart-item-add"),
    path("cart/sync", CartSyncView.as_view(), name="cart-sync"),
    path(
        "cart/items/<int:item_id>",
        CartItemDetailView.as_view(),
        name="cart-item-detail",
    ),
    path(
        "orders/checkout",
        OrderCheckoutView.as_view(),
        name="order-checkout",
    ),
    path(
        "orders/direct",
        OrderDirectCreateView.as_view(),
        name="order-direct",
    ),
    path("orders", CustomerOrderListView.as_view(), name="order-list"),
    path(
        "orders/<int:order_id>",
        OrderDetailView.as_view(),
        name="order-detail",
    ),
    path(
        "orders/<int:order_id>/cancel",
        CustomerOrderCancelView.as_view(),
        name="order-cancel",
    ),
    path(
        "stores/<int:store_id>/orders",
        StoreOrderListView.as_view(),
        name="store-order-list",
    ),
    path(
        "stores/<int:store_id>/orders/<int:order_id>/status",
        StoreOrderStatusUpdateView.as_view(),
        name="store-order-status",
    ),
]
