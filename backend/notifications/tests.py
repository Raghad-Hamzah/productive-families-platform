from django.test import TestCase
from django.utils import timezone

from accounts.models import User
from locations.models import District, Governorate
from notifications.models import Notification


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