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
from stores.models import Store, StoreEmployee

from .models import StoreSupportMessage, SupportTicket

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

    def test_store_direct_support_chat_with_admin(self):
        emp = User.objects.create_user(
            email="sup-store-emp@example.com",
            full_name="Store Staff",
            district=self.district,
            password="StrongPassword123!",
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=emp,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["view_notifications"],
            invited_by=self.merchant,
        )

        store_chat_url = reverse(
            "store-support-chat",
            kwargs={"store_id": self.store.id},
        )
        admin_chats_url = reverse("admin-support-store-chat-list")
        admin_msgs_url = reverse(
            "admin-support-store-chat-messages",
            kwargs={"store_id": self.store.id},
        )

        # طرف خارجي مرفوض من محادثة المتجر
        self._auth(self.customer)
        self.assertEqual(
            self.client.get(store_chat_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # المالك أو الموظف النشط يرسل رسالة دعم للإدارة
        self._auth(self.merchant)
        post_msg = self.client.post(
            store_chat_url,
            {"body": "مرحباً، نحتاج مساعدة بخصوص توثيق متجرنا."},
            format="json",
        )
        self.assertEqual(post_msg.status_code, status.HTTP_201_CREATED)
        self.assertFalse(post_msg.data["is_from_admin"])

        # الإدارة بدون جلسة موثقة تُرفض
        self._auth(self.supervisor, admin_password_verified=False)
        self.assertEqual(
            self.client.get(admin_chats_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # الإدارة ترى المتجر مع unread_count=1 وlast_message
        self._auth(self.supervisor, admin_password_verified=True)
        chats_list = self.client.get(admin_chats_url)
        self.assertEqual(chats_list.status_code, status.HTTP_200_OK)
        self.assertEqual(chats_list.data["count"], 1)
        chat_row = chats_list.data["results"][0]
        self.assertEqual(chat_row["store_id"], self.store.id)
        self.assertEqual(chat_row["unread_count"], 1)
        self.assertIn("توثيق متجرنا", chat_row["last_message"]["body"])

        # الإدارة تفتح المحادثة ثم ترد -> تصفر غير المقروء وتنبه أعضاء المتجر وتسجل AuditLog
        msgs_get = self.client.get(admin_msgs_url)
        self.assertEqual(msgs_get.status_code, status.HTTP_200_OK)
        self.assertEqual(msgs_get.data["count"], 1)
        self.assertEqual(
            self.client.get(admin_chats_url).data["results"][0]["unread_count"],
            0,
        )

        admin_reply = self.client.post(
            admin_msgs_url,
            {"body": "تمت المراجعة، أرسلوا صورة الرخصة وسنعتمدها فوراً."},
            format="json",
        )
        self.assertEqual(admin_reply.status_code, status.HTTP_201_CREATED)
        self.assertTrue(admin_reply.data["is_from_admin"])

        # المالك والموظف استلما إشعار ADMIN_NOTICE
        for member in (self.merchant, emp):
            self.assertTrue(
                Notification.objects.filter(
                    recipient=member,
                    notification_type=Notification.NotificationType.ADMIN_NOTICE,
                    related_object_type="StoreSupportMessage",
                    related_object_id=admin_reply.data["id"],
                ).exists()
            )
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="reply_store_support_chat",
                target_type="StoreSupportMessage",
                target_id=admin_reply.data["id"],
            ).exists()
        )

        # الموظف يقرأ المحادثة المحدثة فتصبح رسائل الإدارة مقروءة
        self._auth(emp)
        emp_chat = self.client.get(store_chat_url)
        self.assertEqual(emp_chat.status_code, status.HTTP_200_OK)
        self.assertEqual(emp_chat.data["count"], 2)
