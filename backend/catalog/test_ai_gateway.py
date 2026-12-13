import io
import shutil
import tempfile
from decimal import Decimal
from unittest.mock import MagicMock, patch

import requests
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from locations.models import District, Governorate
from stores.models import Store

from .models import Category, Product, ProductImage

User = get_user_model()


def _make_image_file(name="sample.jpg", image_format="JPEG", size=(400, 400)):
    buffer = io.BytesIO()
    img = Image.new("RGB", size=size, color=(120, 180, 90))
    img.save(buffer, format=image_format)
    buffer.seek(0)
    return SimpleUploadedFile(
        name,
        buffer.getvalue(),
        content_type="image/jpeg",
    )


class AIGatewayAndImageSearchTests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=f"{self.temp_dir}/media",
            PRIVATE_MEDIA_ROOT=f"{self.temp_dir}/private_media",
            IMAGE_SEARCH_SERVICE_URL="http://127.0.0.1:5000",
            IMAGE_SEARCH_TIMEOUT=5.0,
        )
        self.override.enable()

        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="ai-owner@example.com",
            full_name="AI Owner",
            district=self.district,
            password="StrongPassword123!",
        )

        self.approved_store = Store.objects.create(
            owner=self.owner,
            name="متجر معتمد",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.pending_store = Store.objects.create(
            owner=self.owner,
            name="متجر معلق",
            district=self.district,
            status=Store.Status.PENDING,
            is_active=True,
        )

        self.active_category = Category.objects.create(
            name="أكلات شعبية",
            is_active=True,
        )
        self.inactive_category = Category.objects.create(
            name="تصنيف معطل",
            is_active=False,
        )

        self.active_product_1 = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="بنت الصحن",
            price=Decimal("45.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.active_product_2 = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="سلتة منزلية",
            price=Decimal("35.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.no_primary_product = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="منتج بدون صورة رئيسية",
            price=Decimal("30.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.draft_product = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="منتج مسودة",
            price=Decimal("20.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.DRAFT,
            is_active=True,
        )
        self.archived_product = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="منتج مؤرشف",
            price=Decimal("20.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ARCHIVED,
            is_active=False,
        )
        self.out_of_stock_product = Product.objects.create(
            store=self.approved_store,
            category=self.active_category,
            name="منتج نافد",
            price=Decimal("20.00"),
            currency=Product.Currency.SAR,
            quantity=0,
            availability_status=Product.AvailabilityStatus.OUT_OF_STOCK,
            is_active=True,
        )
        self.pending_store_product = Product.objects.create(
            store=self.pending_store,
            category=self.active_category,
            name="منتج متجر معلق",
            price=Decimal("25.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.inactive_cat_product = Product.objects.create(
            store=self.approved_store,
            category=self.inactive_category,
            name="منتج تصنيف معطل",
            price=Decimal("25.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    @patch("catalog.ai_gateway.requests.delete")
    @patch("catalog.ai_gateway.requests.post")
    def test_upload_and_delete_product_image_syncs_with_ai_gateway(
        self,
        mock_post,
        mock_delete,
    ):
        post_resp = MagicMock()
        post_resp.status_code = 200
        post_resp.json.return_value = {"status": "ok"}
        mock_post.return_value = post_resp

        del_resp = MagicMock()
        del_resp.status_code = 200
        mock_delete.return_value = del_resp

        self.client.force_authenticate(user=self.owner)
        upload_url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.active_product_1.id},
        )
        resp = self.client.post(
            upload_url,
            {"image": _make_image_file("dish.jpg"), "is_primary": "true"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data["ai_indexed"])
        self.assertIsNone(resp.data["ai_index_warning"])

        image_id = resp.data["id"]
        mock_post.assert_called_once()
        call_args, call_kwargs = mock_post.call_args
        self.assertTrue(call_args[0].endswith("/api/v1/image-search/upload"))
        self.assertEqual(
            call_kwargs["data"],
            {
                "product_image_id": str(image_id),
                "product_id": str(self.active_product_1.id),
            },
        )

        detail_url = reverse(
            "product-image-detail",
            kwargs={
                "product_id": self.active_product_1.id,
                "image_id": image_id,
            },
        )
        del_api_resp = self.client.delete(detail_url)
        self.assertEqual(del_api_resp.status_code, status.HTTP_204_NO_CONTENT)
        mock_delete.assert_called_once()
        self.assertTrue(
            mock_delete.call_args[0][0].endswith(
                f"/api/v1/image-search/images/{image_id}"
            )
        )

    @patch("catalog.ai_gateway.requests.post")
    def test_upload_saves_in_postgres_with_warning_when_ai_down(
        self,
        mock_post,
    ):
        mock_post.side_effect = requests.ConnectionError("AI down")

        self.client.force_authenticate(user=self.owner)
        upload_url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.active_product_1.id},
        )
        with self.assertLogs("catalog.ai_gateway", level="WARNING"):
            resp = self.client.post(
                upload_url,
                {
                    "image": _make_image_file("fallback.jpg"),
                    "is_primary": "true",
                },
                format="multipart",
            )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(resp.data["ai_indexed"])
        self.assertTrue(bool(resp.data["ai_index_warning"]))
        self.assertTrue(
            ProductImage.objects.filter(pk=resp.data["id"]).exists()
        )

    @patch("catalog.ai_gateway.requests.delete")
    def test_archiving_product_deletes_all_its_image_vectors(
        self,
        mock_delete,
    ):
        del_resp = MagicMock()
        del_resp.status_code = 200
        mock_delete.return_value = del_resp

        img1 = ProductImage.objects.create(
            product=self.active_product_1,
            image=_make_image_file("a1.jpg"),
            is_primary=True,
        )
        img2 = ProductImage.objects.create(
            product=self.active_product_1,
            image=_make_image_file("a2.jpg"),
            is_primary=False,
        )

        self.client.force_authenticate(user=self.owner)
        archive_url = reverse(
            "product-detail",
            kwargs={"product_id": self.active_product_1.id},
        )
        resp = self.client.delete(archive_url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["availability_status"],
            Product.AvailabilityStatus.ARCHIVED,
        )

        called_urls = {call[0][0] for call in mock_delete.call_args_list}
        self.assertEqual(mock_delete.call_count, 2)
        self.assertTrue(
            any(
                u.endswith(f"/api/v1/image-search/images/{img1.id}")
                for u in called_urls
            )
        )
        self.assertTrue(
            any(
                u.endswith(f"/api/v1/image-search/images/{img2.id}")
                for u in called_urls
            )
        )

    @patch("catalog.ai_gateway.requests.post")
    def test_image_search_deduplicates_filters_hidden_and_orders_by_score(
        self,
        mock_post,
    ):
        img_p1_a = ProductImage.objects.create(
            product=self.active_product_1,
            image=_make_image_file("p1a.jpg"),
            is_primary=True,
        )
        img_p1_b = ProductImage.objects.create(
            product=self.active_product_1,
            image=_make_image_file("p1b.jpg"),
            is_primary=False,
        )
        img_p2 = ProductImage.objects.create(
            product=self.active_product_2,
            image=_make_image_file("p2.jpg"),
            is_primary=True,
        )
        img_no_primary = ProductImage.objects.create(
            product=self.no_primary_product,
            image=_make_image_file("noprim.jpg"),
            is_primary=False,
        )

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = [
            {
                "product_image_id": 9901,
                "product_id": self.draft_product.id,
                "score": 0.99,
            },
            {
                "product_image_id": 9902,
                "product_id": self.archived_product.id,
                "score": 0.98,
            },
            {
                "product_image_id": 9903,
                "product_id": self.out_of_stock_product.id,
                "score": 0.97,
            },
            {
                "product_image_id": 9904,
                "product_id": self.pending_store_product.id,
                "score": 0.96,
            },
            {
                "product_image_id": img_no_primary.id,
                "product_id": self.no_primary_product.id,
                "score": 0.955,
            },
            {
                "product_image_id": 9905,
                "product_id": self.inactive_cat_product.id,
                "score": 0.95,
            },
            {
                "product_image_id": 999999,
                "product_id": 999999,
                "score": 0.94,
            },
            {
                "product_image_id": img_p1_a.id,
                "product_id": self.active_product_1.id,
                "score": 0.72,
            },
            {
                "product_image_id": img_p2.id,
                "product_id": self.active_product_2.id,
                "score": 0.91,
            },
            {
                "product_image_id": img_p1_b.id,
                "product_id": self.active_product_1.id,
                "score": 0.85,
            },
        ]
        mock_post.return_value = mock_resp

        url = reverse("product-image-search")
        resp = self.client.post(
            url,
            {"image": _make_image_file("query.jpg")},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["count"], 2)

        results = resp.data["results"]
        self.assertEqual(
            [item["id"] for item in results],
            [self.active_product_2.id, self.active_product_1.id],
        )
        self.assertEqual(results[0]["similarity_score"], 0.91)
        self.assertEqual(results[0]["matched_image_id"], img_p2.id)
        self.assertEqual(results[1]["similarity_score"], 0.85)
        self.assertEqual(results[1]["matched_image_id"], img_p1_b.id)
        self.assertEqual(mock_post.call_args[1]["data"], {"top_k": "20"})

    @patch("catalog.ai_gateway.requests.post")
    def test_image_search_returns_503_when_ai_service_unavailable(
        self,
        mock_post,
    ):
        mock_post.side_effect = requests.ConnectionError("Connection refused")

        resp = self.client.post(
            reverse("product-image-search"),
            {"image": _make_image_file("q503.jpg")},
            format="multipart",
        )
        self.assertEqual(
            resp.status_code,
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
        self.assertEqual(resp.data["code"], "service_unavailable")
        self.assertIn("message", resp.data)
        self.assertIn("details", resp.data)

    @patch("catalog.ai_gateway.requests.post")
    def test_image_search_returns_504_on_ai_timeout(self, mock_post):
        mock_post.side_effect = requests.Timeout("Timed out")

        resp = self.client.post(
            reverse("product-image-search"),
            {"image": _make_image_file("q504.jpg")},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_504_GATEWAY_TIMEOUT)
        self.assertEqual(resp.data["code"], "timeout")
        self.assertIn("message", resp.data)
        self.assertIn("details", resp.data)

    @patch("catalog.ai_gateway.requests.post")
    def test_image_search_rejects_fake_image_before_calling_ai(
        self,
        mock_post,
    ):
        fake = SimpleUploadedFile(
            "bad.jpg",
            b"not-an-image",
            content_type="image/jpeg",
        )
        resp = self.client.post(
            reverse("product-image-search"),
            {"image": fake},
            format="multipart",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp.data["code"], "validation_error")
        mock_post.assert_not_called()