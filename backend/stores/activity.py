from .models import StoreActivityLog

STORE_ACTIVITY_ACTION_LABELS = {
    "create_product": "إضافة منتج جديد",
    "update_product": "تعديل بيانات منتج",
    "archive_product": "أرشفة منتج",
    "upload_product_image": "رفع صورة منتج",
    "update_product_image": "تعديل صورة منتج",
    "delete_product_image": "حذف صورة منتج",
    "create_offer": "إنشاء عرض ترويجي",
    "update_offer": "تعديل عرض ترويجي",
    "deactivate_offer": "إيقاف أو إلغاء عرض ترويجي",
    "delete_offer": "حذف عرض ترويجي",
    "add_campaign_product": "ربط منتج بحملة موسمية",
    "remove_campaign_product": "إزالة منتج من حملة موسمية",
    "invite_employee": "دعوة موظف للمتجر",
    "update_employee": "تعديل صلاحيات أو حالة موظف",
    "update_store": "تحديث بيانات المتجر",
    "create_payment_account": "إضافة حساب تحويل أو محفظة",
    "update_payment_account": "تعديل حساب تحويل أو محفظة",
    "delete_payment_account": "حذف حساب تحويل أو محفظة",
    "upload_verification_document": "إضافة وثيقة توثيق للمتجر",
    "delete_verification_document": "حذف وثيقة توثيق",
    "remove_follower": "إزالة متابع من المتجر",
    "block_user": "حظر مستخدم عن المتجر",
    "unblock_user": "فك حظر مستخدم عن المتجر",
}

STORE_ACTIVITY_TARGET_LABELS = {
    "Product": "منتج",
    "ProductImage": "صورة منتج",
    "Offer": "عرض ترويجي",
    "CampaignProduct": "منتج في حملة موسمية",
    "StoreEmployee": "موظف متجر",
    "Store": "متجر",
    "StorePaymentAccount": "حساب تحويل مالي",
    "VerificationDocument": "وثيقة توثيق",
    "StoreFollow": "متابع متجر",
    "StoreBlockedUser": "مستخدم محظور",
}


def record_store_activity(
    *,
    store,
    actor,
    action,
    target_type,
    target_id=None,
    details=None,
    action_label=None,
    target_label=None,
):
    """Record a localized activity log entry for store owner/employee actions."""
    if store is None:
        return None
    resolved_actor = actor if getattr(actor, "is_authenticated", False) else None
    resolved_action_label = action_label or STORE_ACTIVITY_ACTION_LABELS.get(
        action, action
    )
    resolved_target_label = target_label or STORE_ACTIVITY_TARGET_LABELS.get(
        target_type, target_type
    )
    return StoreActivityLog.objects.create(
        store=store,
        actor=resolved_actor,
        action=action,
        action_label=resolved_action_label,
        target_type=target_type,
        target_label=resolved_target_label,
        target_id=target_id,
        details=details or {},
    )
