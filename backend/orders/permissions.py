from stores.models import StoreEmployee


def can_manage_store_orders(user, store):
    """Return True if user owns the store or holds manage_orders permission."""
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
        and "manage_orders" in employee.permissions
    )
