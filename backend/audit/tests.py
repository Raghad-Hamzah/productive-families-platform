from django.contrib.auth import get_user_model
from django.test import TestCase

from audit.models import AuditLog
from locations.models import District, Governorate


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