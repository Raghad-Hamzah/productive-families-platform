from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase

from accounts.models import User
from catalog.models import Category, Product
from locations.models import District, Governorate
from messaging.models import Conversation, ConversationMessage
from orders.models import Order
from stores.models import Store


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