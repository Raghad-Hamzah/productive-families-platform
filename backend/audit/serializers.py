
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import AuditLog

AUDIT_ACTION_LABELS = {
    "create_category": "إنشاء تصنيف جديد",
    "update_category": "تحديث بيانات تصنيف",
    "moderate_product": "تعديل حالة إشراف منتج",
    "archive_product": "أرشفة منتج",
    "delete_product_comment": "حذف تعليق على منتج",
    "review_product_report": "مراجعة بلاغ منتج",
    "create_seasonal_campaign": "إنشاء حملة مناسبات خاصة ومواسم",
    "update_seasonal_campaign": "تحديث حملة مناسبات خاصة ومواسم",
    "send_admin_notification": "إرسال إشعار إداري",
    "setup_2fa": "إعداد المصادقة الثنائية (2FA)",
    "enable_2fa": "تفعيل المصادقة الثنائية (2FA)",
    "enable_2fa_failed": "محاولة فاشلة لتفعيل المصادقة الثنائية",
    "create_2fa_challenge": "إنشاء تحدي تحقق ثنائي",
    "verify_2fa_success": "نجاح التحقق الثنائي (2FA)",
    "verify_2fa_failed": "فشل التحقق الثنائي (2FA)",
    "setup_admin_password": "إعداد كلمة سر لوحة الإدارة",
    "verify_admin_password_success": "نجاح التحقق من كلمة سر لوحة الإدارة",
    "verify_admin_password_failed": "فشل التحقق من كلمة سر لوحة الإدارة",
    "change_admin_password": "تغيير كلمة سر لوحة الإدارة",
    "change_admin_password_failed": "فشل تغيير كلمة سر لوحة الإدارة",
    "request_admin_password_reset": "طلب إعادة تعيين كلمة سر لوحة الإدارة",
    "reset_admin_password": "إعادة تعيين كلمة سر لوحة الإدارة",
    "reset_admin_password_failed": "فشل إعادة تعيين كلمة سر لوحة الإدارة",
    "enable_supervisor_permission": "منح أو تفعيل صلاحية مشرف",
    "disable_supervisor_permission": "تعطيل صلاحية مشرف",
    "approve_store": "اعتماد متجر",
    "reject_store": "رفض متجر",
    "suspend_store": "إيقاف متجر",
    "store_created": "إنشاء متجر",
    "user_updated": "تحديث بيانات مستخدم",
    "approve_verification_document": "اعتماد وثيقة توثيق",
    "reject_verification_document": "رفض وثيقة توثيق",
    "create_governorate": "إضافة محافظة",
    "update_governorate": "تحديث محافظة",
    "create_district": "إضافة مديرية",
    "update_district": "تحديث مديرية",
    "reply_support_ticket": "الرد على تذكرة دعم أو تحديث حالتها",
    "reply_store_support_chat": "الرد على محادثة دعم متجر",
}

AUDIT_TARGET_LABELS = {
    "Category": "تصنيف",
    "Product": "منتج",
    "ProductComment": "تعليق على منتج",
    "ProductReport": "بلاغ منتج",
    "SeasonalCampaign": "حملة مناسبات خاصة ومواسم",
    "TwoFactorAuth": "المصادقة الثنائية",
    "TwoFactorChallenge": "تحدي التحقق الثنائي",
    "AdminPanelSecurity": "أمان لوحة الإدارة",
    "SupervisorPermission": "صلاحية مشرف",
    "Store": "متجر",
    "VerificationDocument": "وثيقة توثيق",
    "User": "مستخدم",
    "Governorate": "محافظة",
    "District": "مديرية",
    "SupportTicket": "تذكرة دعم",
    "StoreSupportMessage": "رسالة دعم متجر",
}


class AuditLogSerializer(serializers.ModelSerializer):
    actor_id = serializers.IntegerField(read_only=True, allow_null=True)
    actor_email = serializers.SerializerMethodField()
    action_label = serializers.SerializerMethodField()
    target_label = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_id",
            "actor_email",
            "action",
            "action_label",
            "target_type",
            "target_label",
            "target_id",
            "metadata",
            "ip_address",
            "user_agent",
            "created_at",
        ]

    @extend_schema_field(serializers.EmailField(allow_null=True))
    def get_actor_email(self, obj):
        if obj.actor is None:
            return None
        return obj.actor.email

    @extend_schema_field(serializers.CharField())
    def get_action_label(self, obj):
        return AUDIT_ACTION_LABELS.get(obj.action, obj.action)

    @extend_schema_field(serializers.CharField())
    def get_target_label(self, obj):
        return AUDIT_TARGET_LABELS.get(obj.target_type, obj.target_type)