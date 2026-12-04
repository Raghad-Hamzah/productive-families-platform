from datetime import timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase
from django.utils import timezone

from accounts.models import User
from coordinator.models import CoordinatorMessage, CoordinatorSession
from locations.models import District, Governorate
from subscriptions.models import (
    CustomerSubscription,
    SubscriptionPackage,
)


class CoordinatorModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Coordinator Governorate"
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Coordinator District",
        )
        cls.user = User.objects.create_user(
            email="coordinator-user@example.com",
            full_name="Coordinator User",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.other_user = User.objects.create_user(
            email="other-coordinator-user@example.com",
            full_name="Other Coordinator User",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.package = SubscriptionPackage.objects.create(
            name="Coordinator Package",
            description="Coordinator test package",
            price=Decimal("50.00"),
            currency="SAR",
            duration_days=30,
        )

    def create_active_subscription(self, user=None):
        user = user or self.user
        starts_at = timezone.now()
        ends_at = starts_at + timedelta(days=30)

        return CustomerSubscription.objects.create(
            user=user,
            package=self.package,
            status=CustomerSubscription.Status.ACTIVE,
            starts_at=starts_at,
            ends_at=ends_at,
            price_paid=Decimal("50.00"),
            currency="SAR",
        )

    def test_session_requires_subscription_belonging_to_same_user(self):
        subscription = self.create_active_subscription()

        session = CoordinatorSession(
            user=self.other_user,
            subscription=subscription,
            title="Invalid session",
        )

        with self.assertRaises(ValidationError):
            session.full_clean()

    def test_session_stores_json_context(self):
        subscription = self.create_active_subscription()

        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
            title="Gift suggestions",
            context={
                "occasion": "birthday",
                "currency": "SAR",
                "preferences": ["handmade"],
            },
        )

        self.assertEqual(session.context["occasion"], "birthday")
        self.assertEqual(session.title, "Gift suggestions")

    def test_coordinator_message_defaults_to_text(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
            title="Test session",
        )

        message = CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.USER,
            message="I need a gift suggestion.",
        )

        self.assertEqual(
            message.message_type,
            CoordinatorMessage.MessageType.TEXT,
        )
        self.assertIsNone(message.metadata)

    def test_assistant_message_is_allowed(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
        )

        message = CoordinatorMessage(
            session=session,
            sender_type=CoordinatorMessage.SenderType.ASSISTANT,
            message="Here are some suggestions.",
        )

        message.full_clean()

    def test_system_message_is_allowed(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
        )

        message = CoordinatorMessage(
            session=session,
            sender_type=CoordinatorMessage.SenderType.SYSTEM,
            message="Session created.",
        )

        message.full_clean()