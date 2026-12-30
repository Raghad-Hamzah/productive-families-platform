from datetime import timedelta

from django.utils import timezone

from stores.models import StoreEmployee

from .models import Notification, NotificationPreference

NOTIFICATION_PREFERENCE_MAP = {
    Notification.NotificationType.ORDER_STATUS_CHANGED: "order_updates",
    Notification.NotificationType.NEW_MESSAGE: "new_messages",
    Notification.NotificationType.STORE_APPROVED: "store_updates",
    Notification.NotificationType.STORE_REJECTED: "store_updates",
    Notification.NotificationType.SUBSCRIPTION_APPROVED: "store_updates",
    Notification.NotificationType.SUBSCRIPTION_REJECTED: "store_updates",
    Notification.NotificationType.NEW_OFFER: "offers_and_campaigns",
    Notification.NotificationType.CAMPAIGN_UPDATE: "offers_and_campaigns",
    Notification.NotificationType.CAMPAIGN_STARTED: "offers_and_campaigns",
    Notification.NotificationType.CAMPAIGN_ENDED: "offers_and_campaigns",
    Notification.NotificationType.PRODUCT_COMMENT: "product_comments",
}


def create_notification(
    recipient,
    notification_type,
    title,
    body,
    related_object_type="",
    related_object_id=None,
    actor=None,
):
    """Create a notification while respecting NotificationPreference, self-action, and dedupe guards."""
    if recipient is None or not getattr(recipient, "is_active", True):
        return None

    if actor is not None and getattr(actor, "id", None) == recipient.id:
        return None

    pref_field = NOTIFICATION_PREFERENCE_MAP.get(notification_type)
    if pref_field is not None:
        preference = NotificationPreference.objects.filter(
            user=recipient
        ).first()
        if preference is not None and not getattr(preference, pref_field, True):
            return None

    dedupe_cutoff = timezone.now() - timedelta(seconds=60)
    existing = Notification.objects.filter(
        recipient=recipient,
        notification_type=notification_type,
        title=title,
        body=body,
        related_object_type=related_object_type or "",
        related_object_id=related_object_id,
        created_at__gte=dedupe_cutoff,
    ).first()
    if existing is not None:
        return existing

    return Notification.objects.create(
        recipient=recipient,
        notification_type=notification_type,
        title=title,
        body=body,
        related_object_type=related_object_type or "",
        related_object_id=related_object_id,
    )


def get_store_notification_recipients(
    store,
    required_permission="view_notifications",
    exclude_user_id=None,
):
    """Return deduplicated active users (owner + permitted active staff) for a store."""
    recipients = {}
    if (
        store.owner_id
        and store.owner.is_active
        and store.owner_id != exclude_user_id
    ):
        recipients[store.owner_id] = store.owner

    employees = StoreEmployee.objects.select_related("user").filter(
        store=store,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
        user__is_active=True,
    )
    for emp in employees:
        if emp.user_id == exclude_user_id:
            continue
        perms = emp.permissions if isinstance(emp.permissions, list) else []
        if required_permission in perms:
            recipients[emp.user_id] = emp.user

    return list(recipients.values())
