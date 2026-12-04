from datetime import timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone

from django.db import IntegrityError
from accounts.models import User
from locations.models import District, Governorate
from subscriptions.models import (
    CustomerSubscription,
    PaymentProof,
    SubscriptionPackage,
)


class SubscriptionModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Subscriptions Governorate"
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Subscriptions District",
        )

        cls.user = User.objects.create_user(
            email="subscription-user@example.com",
            full_name="Subscription User",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.reviewer = User.objects.create_user(
            email="subscription-reviewer@example.com",
            full_name="Subscription Reviewer",
            district=cls.district,
            password="StrongPass123!",
        )

        cls.package = SubscriptionPackage.objects.create(
            name="Monthly AI Package",
            description="Monthly coordinator access",
            price=Decimal("100.00"),
            currency="SAR",
            duration_days=30,
        )

    def create_subscription(self, **extra_fields):
        fields = {
            "user": self.user,
            "package": self.package,
            "currency": "SAR",
        }
        fields.update(extra_fields)
        return CustomerSubscription.objects.create(**fields)

    def create_payment_file(self):
        return SimpleUploadedFile(
            "payment-proof.pdf",
            b"test payment proof content",
            content_type="application/pdf",
        )

    def test_package_defaults_are_correct(self):
        self.assertTrue(self.package.is_active)
        self.assertEqual(self.package.currency, "SAR")
        self.assertEqual(self.package.duration_days, 30)

    def test_package_rejects_negative_price(self):
        package = SubscriptionPackage(
            name="Invalid Package",
            price=Decimal("-1.00"),
            currency="SAR",
            duration_days=30,
        )

        with self.assertRaises(ValidationError):
            package.full_clean()

    def test_package_rejects_zero_duration(self):
        package = SubscriptionPackage(
            name="Invalid Duration Package",
            price=Decimal("10.00"),
            currency="SAR",
            duration_days=0,
        )

        with self.assertRaises(ValidationError):
            package.full_clean()

    def test_subscription_defaults_to_pending_review(self):
        subscription = self.create_subscription()

        self.assertEqual(
            subscription.status,
            CustomerSubscription.Status.PENDING_REVIEW,
        )
        self.assertIsNone(subscription.starts_at)
        self.assertIsNone(subscription.ends_at)

    def test_active_subscription_requires_activation_data(self):
        subscription = CustomerSubscription(
            user=self.user,
            package=self.package,
            status=CustomerSubscription.Status.ACTIVE,
            currency="SAR",
        )

        with self.assertRaises(ValidationError):
            subscription.full_clean()

    def test_rejected_subscription_requires_review_note(self):
        subscription = CustomerSubscription(
            user=self.user,
            package=self.package,
            status=CustomerSubscription.Status.REJECTED,
            currency="SAR",
        )

        with self.assertRaises(ValidationError):
            subscription.full_clean()

    def test_only_one_active_subscription_is_allowed_per_user(self):
        starts_at = timezone.now()
        ends_at = starts_at + timedelta(days=30)

        first_subscription = self.create_subscription(
            status=CustomerSubscription.Status.ACTIVE,
            starts_at=starts_at,
            ends_at=ends_at,
            price_paid=Decimal("100.00"),
        )

        second_subscription = CustomerSubscription(
            user=self.user,
            package=self.package,
            status=CustomerSubscription.Status.ACTIVE,
            starts_at=starts_at,
            ends_at=ends_at,
            price_paid=Decimal("100.00"),
            currency="SAR",
        )

        first_subscription.full_clean()

        with self.assertRaises(ValidationError):
            second_subscription.full_clean()

    def test_payment_proof_defaults_to_pending(self):
        subscription = self.create_subscription()

        proof = PaymentProof.objects.create(
            subscription=subscription,
            file=self.create_payment_file(),
        )

        self.assertEqual(proof.status, PaymentProof.Status.PENDING)
        self.assertIsNone(proof.reviewed_by)
        self.assertIsNone(proof.reviewed_at)

    def test_rejected_payment_proof_requires_review_note(self):
        subscription = self.create_subscription()

        proof = PaymentProof(
            subscription=subscription,
            file=self.create_payment_file(),
            status=PaymentProof.Status.REJECTED,
        )

        with self.assertRaises(ValidationError):
            proof.full_clean()

    def test_payment_proof_can_be_reviewed_by_user(self):
        subscription = self.create_subscription()

        proof = PaymentProof.objects.create(
            subscription=subscription,
            file=self.create_payment_file(),
            status=PaymentProof.Status.APPROVED,
            reviewed_by=self.reviewer,
            reviewed_at=timezone.now(),
        )

        self.assertEqual(proof.reviewed_by, self.reviewer)
        self.assertEqual(proof.status, PaymentProof.Status.APPROVED)

    def test_only_one_approved_payment_proof_is_allowed_per_subscription(self):
        subscription = self.create_subscription()

        PaymentProof.objects.create(
            subscription=subscription,
            file=self.create_payment_file(),
            status=PaymentProof.Status.APPROVED,
            reviewed_by=self.reviewer,
            reviewed_at=timezone.now(),
        )

        with self.assertRaises(IntegrityError):
            PaymentProof.objects.create(
                subscription=subscription,
                file=self.create_payment_file(),
                status=PaymentProof.Status.APPROVED,
                reviewed_by=self.reviewer,
                reviewed_at=timezone.now(),
            )