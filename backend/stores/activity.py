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
    "add_campaign_product": "ربط منتج بحملة مناسبات خاصة ومواسم",
    "remove_campaign_product": "إزالة منتج من حملة مناسبات خاصة ومواسم",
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
    "update_order_status": "تحديث حالة طلب",
}

STORE_ACTIVITY_TARGET_LABELS = {
    "Product": "منتج",
    "ProductImage": "صورة منتج",
    "Offer": "عرض ترويجي",
    "CampaignProduct": "منتج في حملة مناسبات خاصة ومواسم",
    "StoreEmployee": "موظف متجر",
    "Store": "متجر",
    "StorePaymentAccount": "حساب تحويل مالي",
    "VerificationDocument": "وثيقة توثيق",
    "StoreFollow": "متابع متجر",
    "StoreBlockedUser": "مستخدم محظور",
    "Order": "طلب",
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


_EMPLOYMENT_STATUS_LABELS = {
    "active": "نشط",
    "suspended": "موقوف",
    "ended": "منتهي",
    "pending": "قيد الانتظار",
    "rejected": "مرفوض",
}

_DOCUMENT_TYPE_LABELS = {
    "national_id": "الهوية الوطنية",
    "commercial_register": "السجل التجاري",
    "home_license": "ترخيص أسرة منتجة",
    "social_link": "رابط تواصل",
    "text_note": "ملاحظة نصية",
    "other": "وثيقة أخرى",
}

_PERMISSION_LABELS = {
    "manage_products": "إدارة المنتجات",
    "manage_orders": "إدارة الطلبات",
    "reply_to_conversations": "الرد على المحادثات",
    "view_notifications": "عرض الإشعارات",
    "view_analytics": "عرض التحليلات",
    "manage_campaign_products": "إدارة منتجات الحملات",
}


def format_store_activity_details(log_obj):
    """Render a readable Arabic details summary for a StoreActivityLog record."""
    details = log_obj.details if isinstance(log_obj.details, dict) else {}
    action_label = log_obj.action_label or STORE_ACTIVITY_ACTION_LABELS.get(
        log_obj.action, log_obj.action
    )
    parts = []

    if details.get("product_name"):
        parts.append(f"المنتج: {details['product_name']}")
    elif details.get("product_id"):
        parts.append(f"رقم المنتج: {details['product_id']}")

    if details.get("title"):
        parts.append(f"العنوان: {details['title']}")
    if details.get("campaign_name"):
        parts.append(f"الحملة: {details['campaign_name']}")

    emp_display = details.get("employee_name") or details.get("employee_email")
    if emp_display:
        parts.append(f"الموظف: {emp_display}")

    if details.get("employment_status"):
        st = _EMPLOYMENT_STATUS_LABELS.get(
            details["employment_status"], details["employment_status"]
        )
        parts.append(f"الحالة: {st}")

    if isinstance(details.get("permissions"), list):
        perms = [
            _PERMISSION_LABELS.get(p, p) for p in details["permissions"] if p
        ]
        parts.append(
            f"الصلاحيات: {'، '.join(perms) if perms else 'بدون صلاحيات'}"
        )

    if details.get("provider_name"):
        parts.append(f"الجهة: {details['provider_name']}")
    if details.get("document_type"):
        doc_label = _DOCUMENT_TYPE_LABELS.get(
            details["document_type"], details["document_type"]
        )
        parts.append(f"نوع الوثيقة: {doc_label}")

    for email_key, prefix in (
        ("blocked_user_email", "المحظور"),
        ("unblocked_user_email", "المستخدم"),
        ("follower_email", "المتابع"),
    ):
        if details.get(email_key):
            parts.append(f"{prefix}: {details[email_key]}")

    if isinstance(details.get("fields"), list) and details["fields"]:
        parts.append(f"الحقول: {'، '.join(str(f) for f in details['fields'])}")

    if not parts:
        return action_label
    return f"{action_label} — {' | '.join(parts)}"
