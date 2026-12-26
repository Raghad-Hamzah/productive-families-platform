from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from catalog.models import Category, Product
from locations.models import District, Governorate
from messaging.models import Conversation, ConversationMessage
from notifications.models import Notification
from orders.models import Order
from stores.models import Store, StoreBlockedUser, StoreEmployee


class MessagingModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Messaging Governorate"
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Messaging District",
        )

        cls.customer = User.objects.create_user(
            email="messaging-customer@example.com",
            full_name="Messaging Customer",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.store_owner = User.objects.create_user(
            email="messaging-owner@example.com",
            full_name="Messaging Store Owner",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.other_user = User.objects.create_user(
            email="messaging-other@example.com",
            full_name="Messaging Other User",
            district=cls.district,
            password="StrongPass123!",
        )

        cls.store = Store.objects.create(
            owner=cls.store_owner,
            district=cls.district,
            name="Messaging Store",
            description="Messaging store description",
            address="Messaging store address",
        )

    def create_order(self, order_number="MSG-ORD-0001"):
        return Order.objects.create(
            order_number=order_number,
            customer=self.customer,
            store=self.store,
            currency="SAR",
            total_amount=Decimal("0.00"),
            delivery_address={
                "address_line": "Messaging address",
                "district_id": self.district.id,
                "district_name": self.district.name,
                "governorate_id": self.governorate.id,
                "governorate_name": self.governorate.name,
                "additional_details": "",
            },
        )

    def test_conversation_can_be_created_without_order(self):
        conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )

        self.assertEqual(conversation.status, Conversation.Status.OPEN)
        self.assertIsNone(conversation.order)

    def test_conversation_can_be_linked_to_matching_order(self):
        order = self.create_order()

        conversation = Conversation(
            customer=self.customer,
            store=self.store,
            order=order,
        )
        conversation.full_clean()

    def test_conversation_rejects_order_for_different_customer(self):
        order = self.create_order()

        conversation = Conversation(
            customer=self.other_user,
            store=self.store,
            order=order,
        )

        with self.assertRaises(ValidationError):
            conversation.full_clean()

    def test_customer_can_send_message(self):
        conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )

        message = ConversationMessage(
            conversation=conversation,
            sender=self.customer,
            body="Hello, I would like to ask about this product.",
        )
        message.full_clean()

    def test_store_owner_can_send_message(self):
        conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )

        message = ConversationMessage(
            conversation=conversation,
            sender=self.store_owner,
            body="Welcome. How can we help you?",
        )
        message.full_clean()

    def test_unrelated_user_cannot_send_message(self):
        conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )

        message = ConversationMessage(
            conversation=conversation,
            sender=self.other_user,
            body="This message should not be allowed.",
        )

        with self.assertRaises(ValidationError):
            message.full_clean()

    def test_message_defaults(self):
        conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )

        message = ConversationMessage.objects.create(
            conversation=conversation,
            sender=self.customer,
            body="A new message",
        )

        self.assertEqual(message.message_type, ConversationMessage.MessageType.TEXT)
        self.assertFalse(message.is_read)


class MessagingAPITests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.customer = User.objects.create_user(
            email="msg-cust@example.com",
            full_name="Messaging Customer",
            district=self.district,
            password="StrongPassword123!",
        )
        self.owner = User.objects.create_user(
            email="msg-owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.chat_staff = User.objects.create_user(
            email="msg-staff@example.com",
            full_name="Chat Staff",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_staff = User.objects.create_user(
            email="msg-other-staff@example.com",
            full_name="Orders Only Staff",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر المحادثات",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.chat_staff,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["reply_to_conversations"],
            invited_by=self.owner,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.other_staff,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders"],
            invited_by=self.owner,
        )

    def _auth(self, user):
        tokens = issue_tokens_for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_conversation_lifecycle_staff_permission_notifications_and_block(self):
        conv_url = reverse("conversation-list-create")
        store_conv_url = reverse(
            "store-conversation-list",
            kwargs={"store_id": self.store.id},
        )

        # مالك المتجر ممنوع من مراسلة متجره كعميل
        self._auth(self.owner)
        self.assertEqual(
            self.client.post(
                conv_url,
                {"store_id": self.store.id},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # العميل يبدأ محادثة ويرسل رسالة
        self._auth(self.customer)
        start_res = self.client.post(
            conv_url,
            {"store_id": self.store.id},
            format="json",
        )
        self.assertEqual(start_res.status_code, status.HTTP_201_CREATED)
        conv_id = start_res.data["id"]

        msgs_url = reverse(
            "conversation-message-list-create",
            kwargs={"conversation_id": conv_id},
        )
        read_url = reverse(
            "conversation-mark-read",
            kwargs={"conversation_id": conv_id},
        )

        msg1 = self.client.post(
            msgs_url,
            {"body": "السلام عليكم، هل يتوفر توصيل سريع؟"},
            format="json",
        )
        self.assertEqual(msg1.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.owner,
                notification_type=Notification.NotificationType.NEW_MESSAGE,
                related_object_id=conv_id,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.chat_staff,
                notification_type=Notification.NotificationType.NEW_MESSAGE,
                related_object_id=conv_id,
            ).exists()
        )

        # موظف بدون reply_to_conversations يُرفض
        self._auth(self.other_staff)
        self.assertEqual(
            self.client.get(store_conv_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                msgs_url,
                {"body": "محاولة"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # موظف reply_to_conversations يستعرض ويرد ويقرأ
        self._auth(self.chat_staff)
        store_list = self.client.get(store_conv_url)
        self.assertEqual(store_list.status_code, status.HTTP_200_OK)
        self.assertEqual(store_list.data["count"], 1)
        row = store_list.data["results"][0]
        self.assertEqual(row["customer_id"], self.customer.id)
        self.assertEqual(row["unread_count"], 1)
        self.assertFalse(row["is_customer_blocked"])

        mark_read = self.client.post(read_url, {}, format="json")
        self.assertEqual(mark_read.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_read.data["updated_count"], 1)

        reply = self.client.post(
            msgs_url,
            {"body": "أهلاً بك، نعم التوصيل متاح خلال ساعتين."},
            format="json",
        )
        self.assertEqual(reply.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.customer,
                notification_type=Notification.NotificationType.NEW_MESSAGE,
                related_object_id=conv_id,
            ).exists()
        )

        # حظر العميل يظهر is_customer_blocked=True ويمنع الإرسال في المحادثة
        StoreBlockedUser.objects.create(
            store=self.store,
            user=self.customer,
            blocked_by=self.owner,
        )
        store_list_blocked = self.client.get(store_conv_url)
        self.assertTrue(
            store_list_blocked.data["results"][0]["is_customer_blocked"]
        )

        self._auth(self.customer)
        blocked_send = self.client.post(
            msgs_url,
            {"body": "رسالة بعد الحظر"},
            format="json",
        )
        self.assertEqual(blocked_send.status_code, status.HTTP_403_FORBIDDEN)

    def test_merchant_and_chat_staff_can_start_conversation_with_order_customer(
        self,
    ):
        conv_url = reverse("conversation-list-create")
        store_conv_url = reverse(
            "store-conversation-list",
            kwargs={"store_id": self.store.id},
        )
        order = Order.objects.create(
            order_number="ORD-MSG-2026",
            customer=self.customer,
            store=self.store,
            currency="SAR",
            total_amount="50.00",
            delivery_address={
                "recipient_name": "العميل",
                "phone": "777000000",
                "governorate_id": self.gov.id,
                "district_id": self.district.id,
                "address_line": "إب",
            },
        )

        # موظف بدون reply_to_conversations يُرفض حتى مع customer_id
        self._auth(self.other_staff)
        self.assertEqual(
            self.client.post(
                conv_url,
                {
                    "store_id": self.store.id,
                    "order_id": order.id,
                    "customer_id": self.customer.id,
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # التاجر يبدأ محادثة مرتبطة بالطلب عبر POST /api/v1/conversations
        self._auth(self.owner)
        owner_start = self.client.post(
            conv_url,
            {
                "store_id": self.store.id,
                "order_id": order.id,
                "customer_id": self.customer.id,
            },
            format="json",
        )
        self.assertEqual(owner_start.status_code, status.HTTP_201_CREATED)
        self.assertEqual(owner_start.data["customer_id"], self.customer.id)
        self.assertEqual(owner_start.data["order_id"], order.id)

        # وموظف المحادثات يسترجع/يفتح عبر POST /api/v1/stores/<id>/conversations
        self._auth(self.chat_staff)
        staff_start = self.client.post(
            store_conv_url,
            {"customer_id": self.customer.id, "order_id": order.id},
            format="json",
        )
        self.assertEqual(staff_start.status_code, status.HTTP_200_OK)
        self.assertEqual(staff_start.data["id"], owner_start.data["id"])