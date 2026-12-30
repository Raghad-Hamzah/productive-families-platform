from stores.models import StoreEmployee


def can_reply_store_conversations(user, store):
    """Return True if user owns the store or holds active reply_to_conversations permission."""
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
        and "reply_to_conversations" in employee.permissions
    )


def can_manage_store_orders(user, store):
    """Return True if user owns the store or holds active manage_orders permission."""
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


def can_start_store_conversation(user, store):
    """Return True if user can initiate a store-side conversation (owner, reply_to_conversations, or manage_orders)."""
    return can_reply_store_conversations(user, store) or can_manage_store_orders(
        user, store
    )


def can_access_conversation(user, conversation):
    if not user or not user.is_authenticated or not user.is_active:
        return False

    if conversation.customer_id == user.id:
        return True

    return can_reply_store_conversations(user, conversation.store)
