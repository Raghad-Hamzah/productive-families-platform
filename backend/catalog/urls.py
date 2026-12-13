from django.urls import path

from .views import (
    CategoryDetailUpdateView,
    CategoryListCreateView,
    MyProductsListView,
    ProductDetailUpdateDeleteView,
    ProductImageDetailUpdateDeleteView,
    ProductImageListCreateView,
    ProductListCreateView,
    ProductSearchView,
)

urlpatterns = [
    path(
        "categories",
        CategoryListCreateView.as_view(),
        name="category-list-create",
    ),
    path(
        "categories/<int:category_id>",
        CategoryDetailUpdateView.as_view(),
        name="category-detail",
    ),
    path(
        "products",
        ProductListCreateView.as_view(),
        name="product-list-create",
    ),
    path(
        "products/my",
        MyProductsListView.as_view(),
        name="product-my-list",
    ),
    path(
        "products/<int:product_id>",
        ProductDetailUpdateDeleteView.as_view(),
        name="product-detail",
    ),
    path(
        "products/<int:product_id>/images",
        ProductImageListCreateView.as_view(),
        name="product-image-list-create",
    ),
    path(
        "products/<int:product_id>/images/<int:image_id>",
        ProductImageDetailUpdateDeleteView.as_view(),
        name="product-image-detail",
    ),
    path(
        "search",
        ProductSearchView.as_view(),
        name="product-search",
    ),
]