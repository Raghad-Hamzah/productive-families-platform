from stores.models import StoreEmployee


def can_manage_store_campaign_products(user, store):
    """Return True if user owns the store or can manage campaign products."""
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
        and "manage_campaign_products" in employee.permissions
    )
