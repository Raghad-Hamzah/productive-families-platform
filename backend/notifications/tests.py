from django.contrib.auth.hashers import make_password
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from locations.models import District, Governorate
from notifications.models import Notification, NotificationPreference
from notifications.services import create_notification
from security.models import AdminPanelSecurity, SupervisorPermission
from stores.models import Store


class NotificationModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Notifications Governorate"
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Notifications District",
        )
        cls.user = User.objects.create_user(
            email="notification-user@example.com",
            full_name="Notification User",
            district=cls.district,
            password="StrongPass123!",
        )

    def test_notification_defaults_to_unread(self):
        notification = Notification.objects.create(
            recipient=self.user,
            notification_type=Notification.NotificationType.ADMIN_NOTICE,
            title="System notice",
            body="This is a test notification.",
        )

        self.assertFalse(notification.is_read)
        self.assertIsNone(notification.read_at)
        self.assertEqual(notification.related_object_type, "")

    def test_notification_can_reference_related_object(self):
        notification = Notification.objects.create(
            recipient=self.user,
            notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
            title="Order updated",
            body="Your order status has changed.",
            related_object_type="Order",
            related_object_id=123,
        )

        self.assertEqual(notification.related_object_type, "Order")
        self.assertEqual(notification.related_object_id, 123)

    def test_notification_can_be_marked_as_read(self):
        notification = Notification.objects.create(
            recipient=self.user,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title="New message",
            body="You have received a new message.",
            is_read=True,
            read_at=timezone.now(),
        )

        self.assertTrue(notification.is_read)
        self.assertIsNotNone(notification.read_at)

    def test_notification_type_choices_are_defined(self):
        notification_types = {
            value for value, label in Notification.NotificationType.choices
        }

        self.assertEqual(len(notification_types), 13)
        self.assertIn(
            Notification.NotificationType.ORDER_STATUS_CHANGED,
            notification_types,
        )
        self.assertIn(
            Notification.NotificationType.ADMIN_NOTICE,
            notification_types,
        )


class NotificationAPITests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.user = User.objects.create_user(
            email="notif-api-user@example.com",
            full_name="Notif User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            email="notif-other@example.com",
            full_name="Other User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="notif-admin@example.com",
            full_name="Super Admin",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )
        AdminPanelSecurity.objects.create(
            user=self.superuser,
            admin_password_hash=make_password("SuperAdminPass!123"),
        )

    def _auth(self, user, admin_verified=False):
        tokens = issue_tokens_for_user(
            user,
            admin_password_verified=admin_verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_notifications_list_unread_read_all_and_preferences(self):
        n1 = Notification.objects.create(
            recipient=self.user,
            notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
            title="تحديث طلب",
            body="تم قبول طلبك",
        )
        n2 = Notification.objects.create(
            recipient=self.user,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title="رسالة جديدة",
            body="مرحباً بك",
        )
        Notification.objects.create(
            recipient=self.other_user,
            notification_type=Notification.NotificationType.ADMIN_NOTICE,
            title="إشعار آخر",
            body="لا يجب أن يظهر",
        )

        self._auth(self.user)

        unread_res = self.client.get(reverse("notification-unread-count"))
        self.assertEqual(unread_res.status_code, status.HTTP_200_OK)
        self.assertEqual(unread_res.data["unread_count"], 2)

        list_res = self.client.get(reverse("notification-list"))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["count"], 2)
        self.assertEqual(list_res.data["unread_count"], 2)

        # تحديد إشعار واحد كمقروء
        mark_one = self.client.post(
            reverse(
                "notification-mark-read",
                kwargs={"notification_id": n1.id},
            ),
            {},
            format="json",
        )
        self.assertEqual(mark_one.status_code, status.HTTP_200_OK)
        self.assertTrue(mark_one.data["is_read"])
        self.assertIsNotNone(mark_one.data["read_at"])
        self.assertEqual(
            self.client.get(reverse("notification-unread-count")).data[
                "unread_count"
            ],
            1,
        )

        # تحديد الكل كمقروء
        read_all = self.client.post(
            reverse("notification-mark-all-read"),
            {},
            format="json",
        )
        self.assertEqual(read_all.status_code, status.HTTP_200_OK)
        self.assertEqual(read_all.data["updated_count"], 1)
        self.assertEqual(read_all.data["unread_count"], 0)
        n2.refresh_from_db()
        self.assertTrue(n2.is_read)

        # قراءة وتعديل التفضيلات والتحقق من احترام create_notification لها
        pref_url = reverse("notification-preferences")
        pref_get = self.client.get(pref_url)
        self.assertEqual(pref_get.status_code, status.HTTP_200_OK)
        self.assertTrue(pref_get.data["order_updates"])

        pref_patch = self.client.patch(
            pref_url,
            {"order_updates": False, "new_messages": True},
            format="json",
        )
        self.assertEqual(pref_patch.status_code, status.HTTP_200_OK)
        self.assertFalse(pref_patch.data["order_updates"])

        blocked_notif = create_notification(
            recipient=self.user,
            notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
            title="لن يُنشأ",
            body="موقف في التفضيلات",
        )
        self.assertIsNone(blocked_notif)

        allowed_notif = create_notification(
            recipient=self.user,
            notification_type=Notification.NotificationType.NEW_MESSAGE,
            title="سيُنشأ",
            body="مفعل في التفضيلات",
        )
        self.assertIsNotNone(allowed_notif)

    def test_store_review_creates_store_update_notification(self):
        store = Store.objects.create(
            owner=self.user,
            name="متجر الإشعارات",
            district=self.district,
            status=Store.Status.PENDING,
        )
        self._auth(self.superuser, admin_verified=True)
        resp = self.client.post(
            reverse("admin-store-review", kwargs={"store_id": store.id}),
            {"status": "approved", "review_note": "متجر مكتمل"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.user,
                notification_type=Notification.NotificationType.STORE_APPROVED,
                related_object_type="Store",
                related_object_id=store.id,
            ).exists()
        )