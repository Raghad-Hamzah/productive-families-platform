from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from audit.serializers import AUDIT_ACTION_LABELS, AUDIT_TARGET_LABELS
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)


User = get_user_model()


class AuditLogTests(TestCase):
    def create_user(self):
        governorate = Governorate.objects.create(
            name="Audit Governorate",
        )
        district = District.objects.create(
            governorate=governorate,
            name="Audit District",
        )

        return User.objects.create_user(
            email="audit-user@example.com",
            full_name="Audit User",
            district=district,
            password="StrongPassword123!",
        )

    def test_audit_log_stores_required_fields_and_metadata(self):
        actor = self.create_user()

        audit_log = AuditLog.objects.create(
            actor=actor,
            action="store_created",
            target_type="Store",
            target_id=123,
            metadata={"source": "admin_panel", "success": True},
            ip_address="192.168.1.10",
            user_agent="Test browser",
        )

        audit_log.refresh_from_db()

        self.assertEqual(audit_log.actor, actor)
        self.assertEqual(audit_log.action, "store_created")
        self.assertEqual(audit_log.target_type, "Store")
        self.assertEqual(audit_log.target_id, 123)
        self.assertEqual(
            audit_log.metadata,
            {"source": "admin_panel", "success": True},
        )
        self.assertEqual(audit_log.ip_address, "192.168.1.10")
        self.assertEqual(audit_log.user_agent, "Test browser")
        self.assertIsNotNone(audit_log.created_at)

    def test_audit_log_is_preserved_when_actor_is_deleted(self):
        actor = self.create_user()

        audit_log = AuditLog.objects.create(
            actor=actor,
            action="user_updated",
            target_type="User",
            metadata={"field": "full_name"},
        )

        actor.delete()

        audit_log.refresh_from_db()

        self.assertIsNone(audit_log.actor)
        self.assertEqual(audit_log.action, "user_updated")


class AdminAuditLogAPITests(APITestCase):
    def setUp(self):
        governorate = Governorate.objects.create(name="إب", is_active=True)
        district = District.objects.create(
            governorate=governorate,
            name="الظهار",
            is_active=True,
        )
        self.customer = User.objects.create_user(
            email="customer-audit@example.com",
            full_name="Customer",
            district=district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="supervisor-audit@example.com",
            full_name="Supervisor",
            district=district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="super-audit@example.com",
            full_name="Super Admin",
            district=district,
            password="StrongPassword123!",
            is_superuser=True,
        )

        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.VIEW_PLATFORM_ANALYTICS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        self.log1 = AuditLog.objects.create(
            actor=self.superuser,
            action="approve_store",
            target_type="Store",
            target_id=10,
        )
        self.log2 = AuditLog.objects.create(
            actor=self.supervisor,
            action="reject_store",
            target_type="Store",
            target_id=11,
        )

    def _auth_as(self, user, admin_2fa_verified=False):
        if admin_2fa_verified:
            AdminPanelSecurity.objects.get_or_create(
                user=user,
                defaults={
                    "admin_password_hash": make_password("TestAdminPass!999")
                },
            )
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa_verified,
            admin_password_verified=admin_2fa_verified,
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def test_audit_logs_require_superuser_with_2fa_and_are_read_only(self):
        url = reverse("admin-audit-logs")

        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self._auth_as(self.customer)
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.superuser, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.superuser, admin_2fa_verified=True)
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["count"], 2)

        filtered = self.client.get(url, {"action": "approve_store"})
        self.assertEqual(filtered.data["count"], 1)
        row = filtered.data["results"][0]
        self.assertEqual(row["id"], self.log1.id)
        self.assertEqual(row["action_label"], "اعتماد متجر")
        self.assertEqual(row["target_label"], "متجر")

        required_actions = {
            "create_category",
            "update_category",
            "moderate_product",
            "archive_product",
            "delete_product_comment",
            "review_product_report",
            "create_seasonal_campaign",
            "update_seasonal_campaign",
            "enable_2fa",
            "create_2fa_challenge",
            "verify_2fa_success",
            "verify_2fa_failed",
            "setup_admin_password",
            "verify_admin_password_success",
            "verify_admin_password_failed",
            "change_admin_password",
            "change_admin_password_failed",
            "request_admin_password_reset",
            "reset_admin_password",
            "reset_admin_password_failed",
            "enable_supervisor_permission",
            "disable_supervisor_permission",
            "approve_store",
            "reject_store",
            "suspend_store",
            "approve_verification_document",
            "reject_verification_document",
        }
        for action_code in required_actions:
            self.assertIn(action_code, AUDIT_ACTION_LABELS)
            self.assertTrue(bool(AUDIT_ACTION_LABELS[action_code].strip()))
        self.assertIn("Store", AUDIT_TARGET_LABELS)

        # السجل للقراءة فقط
        self.assertEqual(
            self.client.post(url, {}, format="json").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )