import io
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from catalog.ai_gateway import get_ai_internal_headers
from catalog.models import Category, Product
from interactions.models import ProductLike, StoreFollow
from locations.models import District, Governorate
from orders.models import Order, OrderItem
from promotions.models import CampaignProduct, Offer, SeasonalCampaign

from .models import Store, StoreEmployee

User = get_user_model()


def _banner_file(name="campaign.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), color=(40, 100, 70)).save(buffer, format="PNG")
    buffer.seek(0)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


class StoreAnalyticsPrepTests(APITestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.temp_media_root = tempfile.mkdtemp(prefix="analytics_test_media_")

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

        self.gov = Governorate.objects.create(name="صنعاء", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="السبعين",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="analytics-owner@example.com",
            full_name="Analytics Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.analyst = User.objects.create_user(
            email="analytics-emp@example.com",
            full_name="Store Analyst",
            district=self.district,
            password="StrongPassword123!",
        )
        self.no_perm_emp = User.objects.create_user(
            email="analytics-other-emp@example.com",
            full_name="Product Only Emp",
            district=self.district,
            password="StrongPassword123!",
        )
        self.outsider = User.objects.create_user(
            email="analytics-outsider@example.com",
            full_name="Outsider",
            district=self.district,
            password="StrongPassword123!",
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر الإحصائيات",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.analyst,
            permissions=["view_analytics"],
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            invited_by=self.owner,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.no_perm_emp,
            permissions=["manage_products"],
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            invited_by=self.owner,
        )

        self.category = Category.objects.create(
            name="مخبوزات",
            is_active=True,
        )
        self.product_a = Product.objects.create(
            store=self.store,
            category=self.category,
            name="كعك بلدي",
            price=Decimal("100.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.product_b = Product.objects.create(
            store=self.store,
            category=self.category,
            name="فطير بالعسل",
            price=Decimal("2500.00"),
            currency=Product.Currency.YER,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

    def _auth(self, user):
        tokens = issue_tokens_for_user(user)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def test_v04_settings_and_ai_internal_token_helper(self):
        self.assertEqual(settings.SPECTACULAR_SETTINGS["VERSION"], "0.5.0")
        self.assertTrue(bool(settings.ANALYTICS_SERVICE_URL))
        self.assertTrue(bool(settings.COORDINATOR_SERVICE_URL))

        with override_settings(AI_INTERNAL_TOKEN=""):
            self.assertEqual(get_ai_internal_headers(), {})

        with override_settings(AI_INTERNAL_TOKEN="secret-internal-token"):
            self.assertEqual(
                get_ai_internal_headers(),
                {"X-Internal-Service-Key": "secret-internal-token"},
            )

    def test_analytics_metrics_permissions_and_separated_currency_totals(self):
        now = timezone.now()
        url = f"/api/v1/stores/{self.store.id}/analytics/metrics"

        # Unauthenticated is rejected
        unauth_res = self.client.get(url)
        self.assertEqual(unauth_res.status_code, status.HTTP_401_UNAUTHORIZED)

        # Outsider & employee without view_analytics are forbidden
        self._auth(self.outsider)
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self._auth(self.no_perm_emp)
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Baseline zero-order metrics for owner
        self._auth(self.owner)
        empty_res = self.client.get(url)
        self.assertEqual(empty_res.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_res.data["active_products"], 2)
        self.assertEqual(empty_res.data["total_orders"], 0)
        self.assertEqual(empty_res.data["completed_orders"], 0)
        self.assertEqual(empty_res.data["rejected_orders"], 0)
        self.assertNotIn("total_order_value_sar", empty_res.data)
        self.assertNotIn("total_order_value_yer", empty_res.data)
        self.assertEqual(len(empty_res.data["monthly_growth"]), 6)
        self.assertEqual(len(empty_res.data["activity_heatmap"]), 7)
        self.assertEqual(empty_res.data["top_products"], [])
        self.assertEqual(len(empty_res.data["low_demand_products"]), 2)

        # Add real orders (SAR + YER + rejected), an active offer, and a campaign
        Offer.objects.create(
            product=self.product_a,
            title="خصم الكعك",
            original_price=Decimal("100.00"),
            discount_price=Decimal("80.00"),
            currency=Offer.Currency.SAR,
            quantity_limit=5,
            remaining_quantity=5,
            starts_at=now - timedelta(hours=1),
            ends_at=now + timedelta(days=2),
            status=Offer.Status.ACTIVE,
        )
        campaign = SeasonalCampaign.objects.create(
            name="حملة الشتاء",
            home_banner_image=_banner_file("home.png"),
            page_banner_image=_banner_file("page.png"),
            primary_color="#112233",
            secondary_color="#223344",
            card_color="#FFFFFF",
            text_color="#000000",
            starts_at=now - timedelta(hours=1),
            ends_at=now + timedelta(days=5),
            status=SeasonalCampaign.Status.ACTIVE,
            created_by=self.owner,
        )
        CampaignProduct.objects.create(
            campaign=campaign,
            product=self.product_a,
            added_by=self.owner,
        )

        sar_order = Order.objects.create(
            order_number="ORD-SAR-001",
            customer=self.outsider,
            store=self.store,
            status=Order.Status.COMPLETED,
            total_amount=Decimal("200.00"),
            currency=Order.Currency.SAR,
            delivery_address={"city": "صنعاء"},
        )
        OrderItem.objects.create(
            order=sar_order,
            product=self.product_a,
            product_name_snapshot=self.product_a.name,
            unit_price=Decimal("100.00"),
            currency=OrderItem.Currency.SAR,
            quantity=2,
            subtotal=Decimal("200.00"),
        )
        Order.objects.create(
            order_number="ORD-YER-001",
            customer=self.outsider,
            store=self.store,
            status=Order.Status.COMPLETED,
            total_amount=Decimal("5000.00"),
            currency=Order.Currency.YER,
            delivery_address={"city": "صنعاء"},
        )
        Order.objects.create(
            order_number="ORD-REJ-001",
            customer=self.outsider,
            store=self.store,
            status=Order.Status.REJECTED,
            total_amount=Decimal("90.00"),
            currency=Order.Currency.SAR,
            delivery_address={"city": "صنعاء"},
        )

        # Employee with view_analytics reads computed PostgreSQL metrics
        self._auth(self.analyst)
        metrics_res = self.client.get(url)
        self.assertEqual(metrics_res.status_code, status.HTTP_200_OK)
        self.assertEqual(metrics_res.data["active_products"], 2)
        self.assertEqual(metrics_res.data["total_orders"], 3)
        self.assertEqual(metrics_res.data["completed_orders"], 2)
        self.assertEqual(metrics_res.data["rejected_orders"], 1)
        self.assertNotIn("total_order_value_sar", metrics_res.data)
        self.assertNotIn("total_order_value_yer", metrics_res.data)
        self.assertEqual(
            metrics_res.data["orders_by_status"],
            {"completed": 2, "in_progress": 0, "cancelled_rejected": 1},
        )
        self.assertEqual(
            metrics_res.data["products_by_status"],
            {"active": 2, "draft_or_inactive": 0, "out_of_stock": 0},
        )
        self.assertEqual(
            metrics_res.data["offers_vs_regular_orders"],
            {"with_offer": 0, "without_offer": 3},
        )
        self.assertEqual(len(metrics_res.data["monthly_growth"]), 6)
        self.assertEqual(len(metrics_res.data["activity_heatmap"]), 7)
        self.assertEqual(metrics_res.data["active_offers"], 1)
        self.assertEqual(len(metrics_res.data["top_products"]), 1)
        self.assertEqual(
            metrics_res.data["top_products"][0]["product_id"],
            self.product_a.id,
        )
        self.assertEqual(
            metrics_res.data["top_products"][0]["product_name"],
            self.product_a.name,
        )
        self.assertEqual(len(metrics_res.data["low_demand_products"]), 1)
        self.assertEqual(
            metrics_res.data["low_demand_products"][0]["product_id"],
            self.product_b.id,
        )
        self.assertEqual(
            metrics_res.data["low_demand_products"][0]["product_name"],
            self.product_b.name,
        )
        self.assertEqual(metrics_res.data["participating_campaigns"], 1)
        self.assertEqual(
            len(metrics_res.data["participating_campaigns_details"]),
            1,
        )
        self.assertEqual(
            metrics_res.data["participating_campaigns_details"][0][
                "campaign_id"
            ],
            campaign.id,
        )
        # Safe fallback insights still present even without live analytics-service
        self.assertIn("insights", metrics_res.data)
        self.assertTrue(metrics_res.data["insights"]["summary"])
        self.assertGreater(len(metrics_res.data["insights"]["recommendations"]), 0)
        self.assertEqual(metrics_res.data["followers_count"], 0)
        self.assertEqual(metrics_res.data["total_likes"], 0)
        self.assertEqual(
            metrics_res.data["products_by_category"],
            [
                {
                    "category_id": self.category.id,
                    "category_name": self.category.name,
                    "products_count": 2,
                }
            ],
        )

    @override_settings(AI_INTERNAL_TOKEN="analytics-token")
    @patch("stores.analytics.requests.post")
    def test_store_analytics_social_metrics_and_upstream_insights_and_fallback(
        self,
        mock_post,
    ):
        StoreFollow.objects.create(store=self.store, user=self.outsider)
        ProductLike.objects.create(product=self.product_a, user=self.outsider)
        ProductLike.objects.create(product=self.product_a, user=self.analyst)
        ProductLike.objects.create(product=self.product_b, user=self.outsider)

        url = f"/api/v1/stores/{self.store.id}/analytics/metrics"
        self._auth(self.owner)

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "summary": "أداء المتجر ممتاز في فئة المخبوزات.",
            "recommendations": [
                {
                    "recommendation": "روّج لكعك بلدي نظراً لارتفاع الإعجابات.",
                    "reason": "سجّل المنتج أعلى إعجابات.",
                    "priority": "medium",
                    "based_on": ["top_liked_products"],
                }
            ],
        }
        mock_post.return_value = mock_resp

        ok_res = self.client.get(url)
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_res.data["followers_count"], 1)
        self.assertEqual(ok_res.data["total_likes"], 3)
        self.assertEqual(
            ok_res.data["top_liked_products"][0]["product_id"],
            self.product_a.id,
        )
        self.assertEqual(
            ok_res.data["top_liked_products"][0]["likes_count"],
            2,
        )
        self.assertEqual(
            ok_res.data["insights"]["summary"],
            "أداء المتجر ممتاز في فئة المخبوزات.",
        )
        self.assertEqual(
            mock_post.call_args.kwargs["headers"]["X-Internal-Service-Key"],
            "analytics-token",
        )
        sent_payload = mock_post.call_args.kwargs["json"]
        self.assertEqual(set(sent_payload.keys()), {"store_id", "metrics"})
        self.assertEqual(sent_payload["store_id"], self.store.id)
        self.assertEqual(sent_payload["metrics"]["total_likes"], 3)
        self.assertEqual(sent_payload["metrics"]["followers_count"], 1)

        # Outage must still return 200 with Django fallback insights
        mock_post.side_effect = requests.ConnectionError("analytics down")
        fallback_res = self.client.get(url)
        self.assertEqual(fallback_res.status_code, status.HTTP_200_OK)
        self.assertEqual(fallback_res.data["followers_count"], 1)
        self.assertEqual(fallback_res.data["total_likes"], 3)
        self.assertTrue(fallback_res.data["insights"]["summary"])
        self.assertGreater(
            len(fallback_res.data["insights"]["recommendations"]),
            0,
        )
