
from django.urls import path

from .views import CategoryDetailUpdateView, CategoryListCreateView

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
]