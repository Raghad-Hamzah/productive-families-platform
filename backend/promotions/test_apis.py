import io
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from catalog.models import Category, Product
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)
from stores.models import Store, StoreEmployee

from .models import CampaignProduct, Offer, SeasonalCampaign

User = get_user_model()


def _make_test_image(name="banner.png", with_exif=False):
    buffer = io.BytesIO()
    image = Image.new("RGB", (40, 40), color=(180, 90, 40))
    save_kwargs = {"format": "JPEG" if with_exif else "PNG"}
    if with_exif:
        exif = image.getexif()
        exif[0x010E] = "Secret Camera Metadata"
        save_kwargs["exif"] = exif.tobytes()
        name = "banner.jpg"
        content_type = "image/jpeg"
    else:
        content_type = "image/png"
    image.save(buffer, **save_kwargs)
    buffer.seek(0)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


class PromotionsAPITests(APITestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.temp_media_root = tempfile.mkdtemp(prefix="promo_test_media_")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.temp_media_root, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self._media_override = override_settings(
            MEDIA_ROOT=self.temp_media_root
        )
        self._media_override.enable()
        self.addCleanup(self._media_override.disable)

        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="promo-owner@example.com",
            full_name="Promo Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.product_manager = User.objects.create_user(
            email="promo-pm@example.com",
            full_name="Product Manager",
            district=self.district,
            password="StrongPassword123!",
        )
        self.campaign_manager = User.objects.create_user(
            email="promo-cm@example.com",
            full_name="Campaign Manager",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            email="promo-other@example.com",
            full_name="Other User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.admin_user = User.objects.create_user(
            email="promo-admin@example.com",
            full_name="Campaign Admin",
            district=self.district,
            password="StrongPassword123!",
        )
        self.admin_no_2fa = User.objects.create_user(
            email="promo-admin-no2fa@example.com",
            full_name="Campaign Admin No 2FA",
            district=self.district,
            password="StrongPassword123!",
        )

        SupervisorPermission.objects.create(
            user=self.admin_user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_CAMPAIGNS,
            granted_by=self.admin_user,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.admin_user,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
            verified_at=timezone.now(),
        )
        SupervisorPermission.objects.create(
            user=self.admin_no_2fa,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_CAMPAIGNS,
            granted_by=self.admin_no_2fa,
            is_active=True,
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر العروض",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.pending_store = Store.objects.create(
            owner=self.other_user,
            name="متجر قيد المراجعة",
            district=self.district,
            status=Store.Status.PENDING,
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.product_manager,
            permissions=["manage_products"],
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            invited_by=self.owner,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.campaign_manager,
            permissions=["manage_campaign_products"],
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            invited_by=self.owner,
        )

        self.category = Category.objects.create(
            name="حلويات تقليدية",
            is_active=True,
        )
        self.product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="بسبوسة بالقشطة",
            price=Decimal("5000.00"),
            currency=Product.Currency.YER,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.archived_product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="منتج مؤرشف",
            price=Decimal("3000.00"),
            currency=Product.Currency.YER,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ARCHIVED,
            is_active=True,
        )
        self.pending_store_product = Product.objects.create(
            store=self.pending_store,
            category=self.category,
            name="منتج غير معتمد",
            price=Decimal("100.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

    def _auth(self, user, admin_2fa=False):
        if admin_2fa:
            AdminPanelSecurity.objects.get_or_create(
                user=user,
                defaults={
                    "admin_password_hash": make_password("TestAdminPass!999")
                },
            )
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa,
            admin_password_verified=admin_2fa,
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def test_offer_crud_quantity_overlap_currency_and_public_visibility(self):
        now = timezone.now()
        # Employee with manage_products creates an active offer with quantity_limit
        self._auth(self.product_manager)
        create_res = self.client.post(
            "/api/v1/offers/my",
            {
                "product_id": self.product.id,
                "title": "عرض نهاية الأسبوع",
                "original_price": "5000.00",
                "discount_price": "3800.00",
                "currency": "YER",
                "quantity_limit": 4,
                "starts_at": (now - timedelta(hours=1)).isoformat(),
                "ends_at": (now + timedelta(days=2)).isoformat(),
                "status": "active",
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        offer_id = create_res.data["id"]
        self.assertEqual(create_res.data["quantity_limit"], 4)
        self.assertEqual(create_res.data["remaining_quantity"], 4)
        self.assertEqual(create_res.data["currency"], "YER")

        # Catalog product price remains untouched
        self.product.refresh_from_db()
        self.assertEqual(self.product.price, Decimal("5000.00"))

        # Currency mismatch is rejected
        mismatch_res = self.client.post(
            "/api/v1/offers/my",
            {
                "product_id": self.product.id,
                "title": "عرض بعملة مخالفة",
                "original_price": "5000.00",
                "discount_price": "4000.00",
                "currency": "SAR",
                "starts_at": (now + timedelta(days=5)).isoformat(),
                "ends_at": (now + timedelta(days=6)).isoformat(),
                "status": "draft",
            },
            format="json",
        )
        self.assertEqual(mismatch_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Overlapping active offer for the same product returns 409 Conflict
        overlap_res = self.client.post(
            "/api/v1/offers/my",
            {
                "product_id": self.product.id,
                "title": "عرض متداخل",
                "original_price": "5000.00",
                "discount_price": "3500.00",
                "currency": "YER",
                "starts_at": now.isoformat(),
                "ends_at": (now + timedelta(days=3)).isoformat(),
                "status": "active",
            },
            format="json",
        )
        self.assertEqual(overlap_res.status_code, status.HTTP_409_CONFLICT)

        # Employee with only manage_campaign_products cannot create or update offers
        self._auth(self.campaign_manager)
        forbidden_res = self.client.post(
            "/api/v1/offers/my",
            {
                "product_id": self.product.id,
                "title": "محاولة غير مخولة",
                "original_price": "5000.00",
                "discount_price": "3500.00",
                "starts_at": (now + timedelta(days=5)).isoformat(),
                "ends_at": (now + timedelta(days=6)).isoformat(),
            },
            format="json",
        )
        self.assertEqual(forbidden_res.status_code, status.HTTP_403_FORBIDDEN)

        # Public GET /api/v1/offers lists the active offer
        self.client.credentials()
        public_res = self.client.get(
            f"/api/v1/offers?category_id={self.category.id}&currency=YER"
        )
        self.assertEqual(public_res.status_code, status.HTTP_200_OK)
        self.assertEqual(public_res.data["count"], 1)
        self.assertEqual(public_res.data["results"][0]["id"], offer_id)

        # When remaining_quantity drops to 0, it disappears from public offers
        self._auth(self.owner)
        patch_res = self.client.patch(
            f"/api/v1/offers/my/{offer_id}",
            {"remaining_quantity": 0},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["remaining_quantity"], 0)

        self.client.credentials()
        public_empty = self.client.get("/api/v1/offers")
        self.assertEqual(public_empty.status_code, status.HTTP_200_OK)
        self.assertEqual(public_empty.data["count"], 0)

        # DB CheckConstraint prevents negative remaining_quantity
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Offer.objects.filter(pk=offer_id).update(remaining_quantity=-1)

        # Owner can delete the offer
        self._auth(self.owner)
        del_res = self.client.delete(f"/api/v1/offers/{offer_id}")
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)

    def test_admin_campaign_exif_single_active_and_store_participation(self):
        now = timezone.now()

        # Without 2FA verified token, admin endpoint is forbidden
        self._auth(self.admin_no_2fa, admin_2fa=False)
        no_2fa_res = self.client.get("/api/v1/admin/campaigns")
        self.assertEqual(no_2fa_res.status_code, status.HTTP_403_FORBIDDEN)

        # Authorized admin creates active campaign with EXIF JPEG banners
        self._auth(self.admin_user, admin_2fa=True)
        create_res = self.client.post(
            "/api/v1/admin/campaigns",
            {
                "name": "موسم الأعياد",
                "description": "تخفيضات ومنتجات موسمية",
                "home_banner_image": _make_test_image(with_exif=True),
                "page_banner_image": _make_test_image(with_exif=True),
                "primary_color": "#0e5a3b",
                "secondary_color": "#d4a373",
                "card_color": "#ffffff",
                "text_color": "#1a1a1a",
                "starts_at": (now - timedelta(hours=2)).isoformat(),
                "ends_at": (now + timedelta(days=7)).isoformat(),
                "status": "active",
            },
            format="multipart",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        campaign_id = create_res.data["id"]
        self.assertEqual(create_res.data["primary_color"], "#0E5A3B")
        self.assertTrue(
            AuditLog.objects.filter(
                action="create_seasonal_campaign",
                target_id=campaign_id,
            ).exists()
        )

        # Verify EXIF metadata was stripped and RandomUploadPath was used
        campaign_obj = SeasonalCampaign.objects.get(pk=campaign_id)
        self.assertIn("campaigns/home-banners/", campaign_obj.home_banner_image.name)
        with Image.open(campaign_obj.home_banner_image.path) as saved_img:
            self.assertEqual(len(saved_img.getexif()), 0)

        # Second active campaign is blocked (409)
        second_active = self.client.post(
            "/api/v1/admin/campaigns",
            {
                "name": "حملة ثانية متزامنة",
                "home_banner_image": _make_test_image(),
                "page_banner_image": _make_test_image(),
                "primary_color": "#111111",
                "secondary_color": "#222222",
                "card_color": "#333333",
                "text_color": "#444444",
                "starts_at": now.isoformat(),
                "ends_at": (now + timedelta(days=5)).isoformat(),
                "status": "active",
            },
            format="multipart",
        )
        self.assertEqual(second_active.status_code, status.HTTP_409_CONFLICT)

        # JSON PATCH works without re-uploading images
        patch_res = self.client.patch(
            f"/api/v1/admin/campaigns/{campaign_id}",
            {"description": "وصف محدث"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["description"], "وصف محدث")

        # Employee without manage_campaign_products cannot add to active campaign
        self._auth(self.product_manager)
        forbidden_add = self.client.post(
            "/api/v1/campaigns/active/products",
            {"product_id": self.product.id},
            format="json",
        )
        self.assertEqual(forbidden_add.status_code, status.HTTP_403_FORBIDDEN)

        # Employee with manage_campaign_products adds store product to active campaign
        self._auth(self.campaign_manager)
        add_res = self.client.post(
            "/api/v1/campaigns/active/products",
            {"product_id": self.product.id},
            format="json",
        )
        self.assertEqual(add_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(add_res.data["campaign_id"], campaign_id)
        self.assertEqual(add_res.data["product_id"], self.product.id)

        # Duplicate addition returns 409
        dup_res = self.client.post(
            "/api/v1/campaigns/active/products",
            {"product_id": self.product.id},
            format="json",
        )
        self.assertEqual(dup_res.status_code, status.HTTP_409_CONFLICT)

        # Archived product is rejected (400)
        archived_res = self.client.post(
            "/api/v1/campaigns/active/products",
            {"product_id": self.archived_product.id},
            format="json",
        )
        self.assertEqual(archived_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Public GET /api/v1/campaigns/active returns campaign and eligible product
        self.client.credentials()
        public_campaign = self.client.get("/api/v1/campaigns/active")
        self.assertEqual(public_campaign.status_code, status.HTTP_200_OK)
        self.assertEqual(len(public_campaign.data["products"]), 1)
        self.assertEqual(
            public_campaign.data["products"][0]["id"],
            self.product.id,
        )

        # Public GET /api/v1/campaigns/{id}/products returns paginated Product list
        public_products = self.client.get(
            f"/api/v1/campaigns/{campaign_id}/products"
        )
        self.assertEqual(public_products.status_code, status.HTTP_200_OK)
        self.assertEqual(public_products.data["count"], 1)

        # Owner removes product from active campaign
        self._auth(self.owner)
        remove_res = self.client.delete(
            f"/api/v1/campaigns/active/products/{self.product.id}"
        )
        self.assertEqual(remove_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            CampaignProduct.objects.filter(
                campaign_id=campaign_id,
                product=self.product,
            ).exists()
        )

        from stores.models import StoreActivityLog

        self.assertTrue(
            StoreActivityLog.objects.filter(
                store=self.store,
                action="add_campaign_product",
            ).exists()
        )
        self.assertTrue(
            StoreActivityLog.objects.filter(
                store=self.store,
                action="remove_campaign_product",
            ).exists()
        )

    def test_campaign_without_home_banner_image_is_allowed(self):
        now = timezone.now()
        self._auth(self.admin_user, admin_2fa=True)
        res = self.client.post(
            "/api/v1/admin/campaigns",
            {
                "name": "حملة بدون بانر رئيسي",
                "page_banner_image": _make_test_image(with_exif=True),
                "primary_color": "#112233",
                "secondary_color": "#445566",
                "card_color": "#FFFFFF",
                "text_color": "#000000",
                "starts_at": now.isoformat(),
                "ends_at": (now + timedelta(days=3)).isoformat(),
                "status": "scheduled",
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(res.data["home_banner_image"])
        self.assertIsNotNone(res.data["page_banner_image"])
