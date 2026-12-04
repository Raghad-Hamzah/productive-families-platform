from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase

from catalog.models import Category, Product
from locations.models import District, Governorate
from stores.models import Store

from .models import (
    ProductComment,
    ProductLike,
    ProductReport,
    StoreFollow,
)


User = get_user_model()


class InteractionsTestMixin:
    def create_base_data(self):
        governorate = Governorate.objects.create(
            name="Interactions Governorate",
        )
        district = District.objects.create(
            governorate=governorate,
            name="Interactions District",
        )

        owner = User.objects.create_user(
            email="interactions-owner@example.com",
            full_name="Interactions Owner",
            district=district,
            password="StrongPassword123!",
        )
        user = User.objects.create_user(
            email="interactions-user@example.com",
            full_name="Interactions User",
            district=district,
            password="StrongPassword123!",
        )

        store = Store.objects.create(
            owner=owner,
            name="Interactions Store",
            district=district,
        )
        category = Category.objects.create(
            name="Interactions Category",
        )
        product = Product.objects.create(
            store=store,
            category=category,
            name="Interactions Product",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=5,
        )

        return owner, user, store, product


class StoreFollowTests(InteractionsTestMixin, TestCase):
    def test_same_user_cannot_follow_same_store_twice(self):
        _, user, store, _ = self.create_base_data()

        StoreFollow.objects.create(
            user=user,
            store=store,
        )

        with self.assertRaises(IntegrityError):
            StoreFollow.objects.create(
                user=user,
                store=store,
            )


class ProductLikeTests(InteractionsTestMixin, TestCase):
    def test_same_user_cannot_like_same_product_twice(self):
        _, user, _, product = self.create_base_data()

        ProductLike.objects.create(
            user=user,
            product=product,
        )

        with self.assertRaises(IntegrityError):
            ProductLike.objects.create(
                user=user,
                product=product,
            )


class ProductCommentTests(InteractionsTestMixin, TestCase):
    def test_comment_is_saved_without_rating_or_review_status(self):
        _, user, _, product = self.create_base_data()

        comment = ProductComment.objects.create(
            user=user,
            product=product,
            comment="Useful product.",
        )

        self.assertEqual(comment.comment, "Useful product.")
        self.assertIsNotNone(comment.created_at)
        self.assertIsNotNone(comment.updated_at)
        self.assertFalse(hasattr(comment, "rating"))
        self.assertFalse(hasattr(comment, "order_id"))


class ProductReportTests(InteractionsTestMixin, TestCase):
    def test_report_must_target_a_product_or_comment(self):
        _, user, _, _ = self.create_base_data()

        report = ProductReport(
            reported_by=user,
            reason=ProductReport.Reason.OTHER,
        )

        with self.assertRaises(ValidationError):
            report.full_clean()

    def test_comment_report_must_use_the_comment_product(self):
        _, user, _, product = self.create_base_data()

        another_category = Category.objects.create(
            name="Another Interactions Category",
        )
        another_product = Product.objects.create(
            store=product.store,
            category=another_category,
            name="Another Interactions Product",
            price=Decimal("25.00"),
            currency=Product.Currency.SAR,
            quantity=2,
        )
        comment = ProductComment.objects.create(
            user=user,
            product=product,
            comment="Comment on the first product.",
        )

        report = ProductReport(
            product=another_product,
            comment=comment,
            reported_by=user,
            reason=ProductReport.Reason.WRONG_INFORMATION,
        )

        with self.assertRaises(ValidationError):
            report.full_clean()

    def test_same_open_product_report_cannot_be_submitted_twice(self):
        _, user, _, product = self.create_base_data()

        ProductReport.objects.create(
            product=product,
            reported_by=user,
            reason=ProductReport.Reason.OTHER,
            status=ProductReport.Status.PENDING,
        )

        with self.assertRaises(IntegrityError):
            ProductReport.objects.create(
                product=product,
                reported_by=user,
                reason=ProductReport.Reason.FAKE_PRODUCT,
                status=ProductReport.Status.UNDER_REVIEW,
            )