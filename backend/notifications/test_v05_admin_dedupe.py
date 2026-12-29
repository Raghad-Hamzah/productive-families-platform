from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from locations.models import District, Governorate
from security.models import AdminPanelSecurity
from stores.models import Store

from .models import Notification
from .services import create_notification

User = get_user_model()


class NotificationsV05AdminAndDedupeTests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="حضرموت", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="المكلا",
            is_active=True,
        )
        self.superuser = User.objects.create_superuser(
            email="notif-admin@example.com",
            full_name="مدير المنصة",
            district=self.district,
            password="StrongPassword123!",
        )
        AdminPanelSecurity.objects.create(
            user=self.superuser,
            admin_password_hash=make_password("AdminSecret123!"),
            must_change_password=False,
        )
        self.merchant = User.objects.create_user(
            email="notif-merch@example.com",
            full_name="تاجر الإشعارات",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.merchant,
            name="متجر المكلا",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )

    def _auth(self, user, verified=False):
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=verified,
            admin_password_verified=verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_notification_deduplication_and_admin_send_endpoint(self):
        # منع إرسال إشعار للمستخدم عن فعله الشخصي
        self.assertIsNone(
            create_notification(
                recipient=self.merchant,
                notification_type=Notification.NotificationType.ADMIN_NOTICE,
                title="إشعار ذاتي",
                body="لن يرسل",
                actor=self.merchant,
            )
        )

        # منع التكرار السريع لنفس الإشعار
        n1 = create_notification(
            recipient=self.merchant,
            notification_type=Notification.NotificationType.ADMIN_NOTICE,
            title="تنبيه مكرر",
            body="محتوى موحد",
            related_object_type="Store",
            related_object_id=self.store.id,
        )
        n2 = create_notification(
            recipient=self.merchant,
            notification_type=Notification.NotificationType.ADMIN_NOTICE,
            title="تنبيه مكرر",
            body="محتوى موحد",
            related_object_type="Store",
            related_object_id=self.store.id,
        )
        self.assertEqual(n1.id, n2.id)

        send_url = reverse("admin-notification-send")

        # غير المحقق إدارياً يُرفض بـ 403
        self._auth(self.superuser, verified=False)
        unverified_resp = self.client.post(
            send_url,
            {"user_id": self.merchant.id, "title": "تجربة", "body": "نص"},
            format="json",
        )
        self.assertEqual(unverified_resp.status_code, status.HTTP_403_FORBIDDEN)

        # بعد التحقق الإداري: رفض الطلب بدون هدف، ثم نجاح الإرسال لمتجر + AuditLog
        self._auth(self.superuser, verified=True)
        bad_resp = self.client.post(
            send_url,
            {"title": "بدون هدف", "body": "نص"},
            format="json",
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

        ok_resp = self.client.post(
            send_url,
            {
                "store_id": self.store.id,
                "title": "تنبيه توثيق المتجر",
                "body": "يرجى تحديث الوثيقة المرفوعة.",
                "related_object_type": "VerificationDocument",
                "related_object_id": 99,
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ok_resp.data["sent_count"], 1)
        self.assertEqual(ok_resp.data["recipient_ids"], [self.merchant.id])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.superuser,
                action="send_admin_notification",
                target_type="Store",
                target_id=self.store.id,
            ).exists()
        )
