
from django.db.models import Q

from stores.models import Store, StoreEmployee


def can_manage_store_products(user, store):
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
        and "manage_products" in employee.permissions
    )


def get_manageable_product_store_ids(user):
    if not user or not user.is_authenticated or not user.is_active:
        return []

    owned_ids = list(
        Store.objects.filter(owner=user).values_list("id", flat=True)
    )
    active_employments = StoreEmployee.objects.filter(
        user=user,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
    ).only("store_id", "permissions")

    employee_store_ids = [
        item.store_id
        for item in active_employments
        if isinstance(item.permissions, list)
        and "manage_products" in item.permissions
    ]

    return list(dict.fromkeys(owned_ids + employee_store_ids))


def get_public_products_queryset_filter():
    return Q(
        store__status=Store.Status.APPROVED,
        store__is_active=True,
        category__is_active=True,
        is_active=True,
        availability_status__in=[
            "active",
            "out_of_stock",
        ],
    )