from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from locations.models import District, Governorate
from notifications.models import Notification
from security.models import AdminPanelSecurity, SupervisorPermission
from stores.models import Store

from .models import SupportTicket

User = get_user_model()


class SupportTicketAPITests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.customer = User.objects.create_user(
            email="sup-cust@example.com",
            full_name="Support Customer",
            district=self.district,
            password="StrongPassword123!",
        )
        self.merchant = User.objects.create_user(
            email="sup-merch@example.com",
            full_name="Support Merchant",
            district=self.district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="sup-admin@example.com",
            full_name="Reports Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="sup-super@example.com",
            full_name="Super Admin",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_REPORTS,
            granted_by=self.superuser,
            is_active=True,
        )
        AdminPanelSecurity.objects.create(
            user=self.supervisor,
            admin_password_hash=make_password("SupportAdmin!999"),
        )
        self.store = Store.objects.create(
            owner=self.merchant,
            name="متجر التاجر",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )

    def _auth(self, user, admin_password_verified=False):
        tokens = issue_tokens_for_user(
            user,
            admin_password_verified=admin_password_verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_support_ticket_create_list_and_admin_reply_flow(self):
        user_url = reverse("support-ticket-list-create")
        admin_url = reverse("admin-support-ticket-list")

        # 1) المستخدم يرسل تذكرة دعم
        self._auth(self.customer)
        create_res = self.client.post(
            user_url,
            {
                "subject": "تأخر توصيل الطلب",
                "category": "orders",
                "message": "لم يصل الطلب رقم ORD-100 حتى الآن.",
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        ticket_id = create_res.data["id"]

        # لا يستطيع ربط تذكرته بمتجر غيره
        self.assertEqual(
            self.client.post(
                user_url,
                {
                    "store_id": self.store.id,
                    "subject": "محاولة",
                    "category": "other",
                    "message": "نص",
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # التاجر يربط تذكرته بمتجره ويظهر كل مستخدم تذاكره فقط
        self._auth(self.merchant)
        merch_res = self.client.post(
            user_url,
            {
                "store_id": self.store.id,
                "subject": "استفسار حول التوثيق",
                "category": "store_verification",
                "message": "ما حالة وثيقة الهوية؟",
            },
            format="json",
        )
        self.assertEqual(merch_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(merch_res.data["store_id"], self.store.id)
        self.assertEqual(self.client.get(user_url).data["count"], 1)

        # 2) مسارات الإدارة محمية بصلاحية manage_reports + جلسة إدارية موثقة
        self._auth(self.supervisor, admin_password_verified=False)
        self.assertEqual(
            self.client.get(admin_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth(self.supervisor, admin_password_verified=True)
        admin_list = self.client.get(admin_url)
        self.assertEqual(admin_list.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_list.data["count"], 2)

        patch_res = self.client.patch(
            reverse(
                "admin-support-ticket-update",
                kwargs={"ticket_id": ticket_id},
            ),
            {
                "status": "resolved",
                "admin_reply": "تم التواصل مع المتجر وجارٍ تسليم الطلب اليوم.",
            },
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["status"], "resolved")
        self.assertEqual(patch_res.data["replied_by_id"], self.supervisor.id)
        self.assertIsNotNone(patch_res.data["replied_at"])

        # إشعار ADMIN_NOTICE للعميل + AuditLog
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.customer,
                notification_type=Notification.NotificationType.ADMIN_NOTICE,
                related_object_type="SupportTicket",
                related_object_id=ticket_id,
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="reply_support_ticket",
                target_type="SupportTicket",
                target_id=ticket_id,
            ).exists()
        )
