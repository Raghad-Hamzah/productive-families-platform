from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from catalog.models import Category, Product
from locations.models import District, Governorate
from stores.models import Store

from .models import CampaignProduct, Offer, SeasonalCampaign


User = get_user_model()


def image_file(name):
    return SimpleUploadedFile(
        name=name,
        content=b"test-image-content",
        content_type="image/png",
    )


class PromotionsTestMixin:
    def create_product(self):
        governorate = Governorate.objects.create(
            name="Promotions Governorate",
        )
        district = District.objects.create(
            governorate=governorate,
            name="Promotions District",
        )
        user = User.objects.create_user(
            email="promotions@example.com",
            full_name="Promotions User",
            district=district,
            password="StrongPassword123!",
        )
        store = Store.objects.create(
            owner=user,
            name="Promotions Store",
            district=district,
        )
        category = Category.objects.create(
            name="Promotions Category",
        )
        product = Product.objects.create(
            store=store,
            category=category,
            name="Promotions Product",
            price=Decimal("100.00"),
            currency=Product.Currency.SAR,
            quantity=10,
        )
        return user, product


class OfferTests(PromotionsTestMixin, TestCase):
    def test_discount_price_must_be_less_than_original_price(self):
        _, product = self.create_product()

        with self.assertRaises(IntegrityError):
            Offer.objects.create(
                product=product,
                title="Invalid offer",
                original_price=Decimal("100.00"),
                discount_price=Decimal("100.00"),
                currency=Offer.Currency.SAR,
                starts_at=timezone.now(),
                ends_at=timezone.now() + timedelta(days=1),
            )


class SeasonalCampaignTests(PromotionsTestMixin, TestCase):
    def test_campaign_requires_starts_before_ends(self):
        user, _ = self.create_product()

        with self.assertRaises(IntegrityError):
            SeasonalCampaign.objects.create(
                name="Invalid campaign",
                home_banner_image=image_file("home.png"),
                page_banner_image=image_file("page.png"),
                primary_color="#FFFFFF",
                secondary_color="#000000",
                card_color="#FFFFFF",
                text_color="#000000",
                starts_at=timezone.now() + timedelta(days=1),
                ends_at=timezone.now(),
                status=SeasonalCampaign.Status.DRAFT,
                created_by=user,
            )

    def test_only_one_active_campaign_is_allowed(self):
        user, _ = self.create_product()
        now = timezone.now()

        SeasonalCampaign.objects.create(
            name="First active campaign",
            home_banner_image=image_file("first-home.png"),
            page_banner_image=image_file("first-page.png"),
            primary_color="#FFFFFF",
            secondary_color="#000000",
            card_color="#FFFFFF",
            text_color="#000000",
            starts_at=now,
            ends_at=now + timedelta(days=1),
            status=SeasonalCampaign.Status.ACTIVE,
            created_by=user,
        )

        with self.assertRaises(IntegrityError):
            SeasonalCampaign.objects.create(
                name="Second active campaign",
                home_banner_image=image_file("second-home.png"),
                page_banner_image=image_file("second-page.png"),
                primary_color="#FFFFFF",
                secondary_color="#000000",
                card_color="#FFFFFF",
                text_color="#000000",
                starts_at=now,
                ends_at=now + timedelta(days=1),
                status=SeasonalCampaign.Status.ACTIVE,
                created_by=user,
            )


class CampaignProductTests(PromotionsTestMixin, TestCase):
    def test_same_product_cannot_be_added_to_campaign_twice(self):
        user, product = self.create_product()
        now = timezone.now()

        campaign = SeasonalCampaign.objects.create(
            name="Test campaign",
            home_banner_image=image_file("home.png"),
            page_banner_image=image_file("page.png"),
            primary_color="#FFFFFF",
            secondary_color="#000000",
            card_color="#FFFFFF",
            text_color="#000000",
            starts_at=now,
            ends_at=now + timedelta(days=1),
            created_by=user,
        )

        CampaignProduct.objects.create(
            campaign=campaign,
            product=product,
            added_by=user,
        )

        with self.assertRaises(IntegrityError):
            CampaignProduct.objects.create(
                campaign=campaign,
                product=product,
                added_by=user,
            )