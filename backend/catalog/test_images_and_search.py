import io
import shutil
import tempfile
from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from locations.models import District, Governorate
from stores.models import Store, StoreEmployee

from .models import Category, Product, ProductImage

User = get_user_model()


def _make_image_file(
    name="product.jpg",
    image_format="JPEG",
    size=(800, 600),
    color=(200, 120, 40),
):
    buffer = io.BytesIO()
    mode = "RGBA" if image_format == "PNG" else "RGB"
    img = Image.new(mode, size=size, color=color)
    img.save(buffer, format=image_format)
    buffer.seek(0)
    content_type = (
        "image/png" if image_format == "PNG" else "image/jpeg"
    )
    return SimpleUploadedFile(
        name,
        buffer.getvalue(),
        content_type=content_type,
    )


class ProductImageAPITests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=f"{self.temp_dir}/media",
            PRIVATE_MEDIA_ROOT=f"{self.temp_dir}/private_media",
        )
        self.override.enable()

        post_patcher = patch("catalog.ai_gateway.requests.post")
        delete_patcher = patch("catalog.ai_gateway.requests.delete")
        self.mock_ai_post = post_patcher.start()
        self.mock_ai_delete = delete_patcher.start()
        self.addCleanup(post_patcher.stop)
        self.addCleanup(delete_patcher.stop)

        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json.return_value = {"status": "ok"}
        self.mock_ai_post.return_value = ok_resp
        self.mock_ai_delete.return_value = ok_resp

        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="img-owner@example.com",
            full_name="Image Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_owner = User.objects.create_user(
            email="img-other@example.com",
            full_name="Other Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_products = User.objects.create_user(
            email="img-emp-prod@example.com",
            full_name="Emp Products",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_orders = User.objects.create_user(
            email="img-emp-orders@example.com",
            full_name="Emp Orders",
            district=self.district,
            password="StrongPassword123!",
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر الأسر",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreEmployee.objects.create(
            user=self.emp_products,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
            invited_by=self.owner,
        )
        StoreEmployee.objects.create(
            user=self.emp_orders,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders"],
            invited_by=self.owner,
        )

        self.category = Category.objects.create(name="عسل", is_active=True)
        self.product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="عسل سدر",
            price=Decimal("120.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.draft_product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="عسل مسودة",
            price=Decimal("90.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.DRAFT,
            is_active=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_owner_and_employee_upload_image_and_generate_thumbnail(self):
        url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.product.id},
        )

        self.client.force_authenticate(user=self.owner)
        resp1 = self.client.post(
            url,
            {
                "image": _make_image_file(
                    name="main.jpg",
                    image_format="JPEG",
                    size=(900, 600),
                ),
                "is_primary": "true",
                "alt_text": "صورة العسل الرئيسية",
                "display_order": "0",
            },
            format="multipart",
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp1.data["is_primary"])
        self.assertIsNotNone(resp1.data["thumbnail"])

        img_obj = ProductImage.objects.get(pk=resp1.data["id"])
        with Image.open(img_obj.thumbnail.path) as thumb:
            self.assertLessEqual(thumb.width, 300)
            self.assertLessEqual(thumb.height, 300)

        self.client.force_authenticate(user=self.emp_products)
        resp2 = self.client.post(
            url,
            {
                "image": _make_image_file(
                    name="side.png",
                    image_format="PNG",
                    size=(500, 500),
                ),
                "is_primary": "false",
                "display_order": "1",
            },
            format="multipart",
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(resp2.data["thumbnail"])

        self.client.force_authenticate(user=None)
        list_resp = self.client.get(url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 2)
        self.assertEqual(list_resp.data["results"][0]["id"], resp1.data["id"])

        product_resp = self.client.get(
            reverse("product-detail", kwargs={"product_id": self.product.id})
        )
        self.assertEqual(product_resp.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(product_resp.data["primary_image"])
        self.assertIsNotNone(product_resp.data["primary_thumbnail"])

    def test_primary_image_switching_and_replace_keeps_unique_constraint(self):
        url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.product.id},
        )
        self.client.force_authenticate(user=self.owner)

        resp1 = self.client.post(
            url,
            {"image": _make_image_file("p1.jpg"), "is_primary": "true"},
            format="multipart",
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)

        resp2 = self.client.post(
            url,
            {"image": _make_image_file("p2.jpg"), "is_primary": "true"},
            format="multipart",
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)

        img1 = ProductImage.objects.get(pk=resp1.data["id"])
        img2 = ProductImage.objects.get(pk=resp2.data["id"])
        self.assertFalse(img1.is_primary)
        self.assertTrue(img2.is_primary)

        detail_1 = reverse(
            "product-image-detail",
            kwargs={"product_id": self.product.id, "image_id": img1.id},
        )
        patch_resp = self.client.patch(
            detail_1,
            {"is_primary": True, "alt_text": "تم التبديل للرئيسية"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        img1.refresh_from_db()
        img2.refresh_from_db()
        self.assertTrue(img1.is_primary)
        self.assertFalse(img2.is_primary)
        self.assertEqual(img1.alt_text, "تم التبديل للرئيسية")

        replace_resp = self.client.patch(
            detail_1,
            {"image": _make_image_file("replaced.png", image_format="PNG")},
            format="multipart",
        )
        self.assertEqual(replace_resp.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(replace_resp.data["thumbnail"])

    def test_rejects_invalid_image_forbidden_fields_and_unauthorized_users(self):
        url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.product.id},
        )

        self.client.force_authenticate(user=self.other_owner)
        other_resp = self.client.post(
            url,
            {"image": _make_image_file("x.jpg")},
            format="multipart",
        )
        self.assertEqual(other_resp.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.emp_orders)
        orders_emp_resp = self.client.post(
            url,
            {"image": _make_image_file("y.jpg")},
            format="multipart",
        )
        self.assertEqual(orders_emp_resp.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.owner)
        fake_file = SimpleUploadedFile(
            "fake.jpg",
            b"not-really-an-image",
            content_type="image/jpeg",
        )
        fake_resp = self.client.post(
            url,
            {"image": fake_file},
            format="multipart",
        )
        self.assertEqual(fake_resp.status_code, status.HTTP_400_BAD_REQUEST)

        forbidden_resp = self.client.post(
            url,
            {
                "image": _make_image_file("ok.jpg"),
                "embedding_id": "123",
            },
            format="multipart",
        )
        self.assertEqual(
            forbidden_resp.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        draft_url = reverse(
            "product-image-list-create",
            kwargs={"product_id": self.draft_product.id},
        )
        self.client.force_authenticate(user=None)
        anon_draft_resp = self.client.get(draft_url)
        self.assertEqual(anon_draft_resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_owner_can_delete_product_image(self):
        img = ProductImage.objects.create(
            product=self.product,
            image=_make_image_file("del.jpg"),
            is_primary=True,
        )
        detail_url = reverse(
            "product-image-detail",
            kwargs={"product_id": self.product.id, "image_id": img.id},
        )

        self.client.force_authenticate(user=self.other_owner)
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.owner)
        resp = self.client.delete(detail_url)
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ProductImage.objects.filter(pk=img.id).exists())


class ProductSearchAPITests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=f"{self.temp_dir}/media",
            PRIVATE_MEDIA_ROOT=f"{self.temp_dir}/private_media",
        )
        self.override.enable()

        self.gov_ibb = Governorate.objects.create(name="إب", is_active=True)
        self.gov_sanaa = Governorate.objects.create(name="صنعاء", is_active=True)

        self.d_ibb_user = District.objects.create(
            governorate=self.gov_ibb,
            name="الظهار",
            is_active=True,
        )
        self.d_ibb_other = District.objects.create(
            governorate=self.gov_ibb,
            name="المشنة",
            is_active=True,
        )
        self.d_sanaa = District.objects.create(
            governorate=self.gov_sanaa,
            name="السبعين",
            is_active=True,
        )

        self.user_ibb = User.objects.create_user(
            email="search-user@example.com",
            full_name="Ibb User",
            district=self.d_ibb_user,
            password="StrongPassword123!",
        )
        self.owner = User.objects.create_user(
            email="search-owner@example.com",
            full_name="Search Owner",
            district=self.d_ibb_user,
            password="StrongPassword123!",
        )

        self.store_user_dist = Store.objects.create(
            owner=self.owner,
            name="متجر الظهار",
            district=self.d_ibb_user,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_same_gov = Store.objects.create(
            owner=self.owner,
            name="متجر المشنة",
            district=self.d_ibb_other,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_other_gov = Store.objects.create(
            owner=self.owner,
            name="متجر صنعاء",
            district=self.d_sanaa,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_pending = Store.objects.create(
            owner=self.owner,
            name="متجر قيد المراجعة",
            district=self.d_ibb_user,
            status=Store.Status.PENDING,
            is_active=True,
        )

        self.cat_food = Category.objects.create(name="مأكولات", is_active=True)
        self.cat_crafts = Category.objects.create(name="حرف", is_active=True)
        self.cat_inactive = Category.objects.create(
            name="تصنيف معطل",
            is_active=False,
        )

        self.p_user_dist = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_food,
            name="عسل جبلي الظهار",
            description="عسل طبيعي",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductImage.objects.create(
            product=self.p_user_dist,
            image=_make_image_file("u.jpg"),
            is_primary=True,
        )

        self.p_same_gov = Product.objects.create(
            store=self.store_same_gov,
            category=self.cat_food,
            name="عسل جبلي المشنة",
            description="إنتاج منزلي",
            price=Decimal("15000.00"),
            currency=Product.Currency.YER,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductImage.objects.create(
            product=self.p_same_gov,
            image=_make_image_file("sg.jpg"),
            is_primary=True,
        )

        self.p_other_gov = Product.objects.create(
            store=self.store_other_gov,
            category=self.cat_crafts,
            name="عسل جبلي صنعاء",
            description="سلة هدايا",
            price=Decimal("55.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductImage.objects.create(
            product=self.p_other_gov,
            image=_make_image_file("og.jpg"),
            is_primary=True,
        )

        self.p_no_primary = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_food,
            name="عسل بدون صورة رئيسية",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=4,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductImage.objects.create(
            product=self.p_no_primary,
            image=_make_image_file("noprim.jpg"),
            is_primary=False,
        )

        self.p_out_of_stock = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_food,
            name="عسل نافد",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=0,
            availability_status=Product.AvailabilityStatus.OUT_OF_STOCK,
            is_active=True,
        )
        self.p_draft = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_food,
            name="عسل مسودة",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=2,
            availability_status=Product.AvailabilityStatus.DRAFT,
            is_active=True,
        )
        self.p_archived = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_food,
            name="عسل مؤرشف",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=2,
            availability_status=Product.AvailabilityStatus.ARCHIVED,
            is_active=False,
        )
        self.p_pending_store = Product.objects.create(
            store=self.store_pending,
            category=self.cat_food,
            name="عسل متجر معلق",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=2,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.p_inactive_cat = Product.objects.create(
            store=self.store_user_dist,
            category=self.cat_inactive,
            name="عسل تصنيف معطل",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=2,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_search_only_returns_active_approved_products_and_supports_filters(self):
        url = reverse("product-search")
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ids = {item["id"] for item in resp.data["results"]}
        self.assertEqual(
            ids,
            {self.p_user_dist.id, self.p_same_gov.id, self.p_other_gov.id},
        )
        self.assertNotIn(self.p_no_primary.id, ids)
        self.assertNotIn(self.p_out_of_stock.id, ids)
        self.assertNotIn(self.p_draft.id, ids)
        self.assertNotIn(self.p_archived.id, ids)
        self.assertNotIn(self.p_pending_store.id, ids)
        self.assertNotIn(self.p_inactive_cat.id, ids)

        q_resp = self.client.get(url, {"q": "إنتاج منزلي"})
        self.assertEqual(
            [item["id"] for item in q_resp.data["results"]],
            [self.p_same_gov.id],
        )

        gov_resp = self.client.get(
            url,
            {"governorate_id": self.gov_sanaa.id},
        )
        self.assertEqual(
            [item["id"] for item in gov_resp.data["results"]],
            [self.p_other_gov.id],
        )

        cat_resp = self.client.get(url, {"category_id": self.cat_food.id})
        self.assertEqual(
            {item["id"] for item in cat_resp.data["results"]},
            {self.p_user_dist.id, self.p_same_gov.id},
        )

    def test_search_enforces_strict_currency_with_price_filters(self):
        url = reverse("product-search")

        missing_curr_min = self.client.get(url, {"min_price": "10"})
        self.assertEqual(
            missing_curr_min.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(missing_curr_min.data["code"], "validation_error")

        missing_curr_max = self.client.get(url, {"max_price": "100"})
        self.assertEqual(
            missing_curr_max.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        bad_range = self.client.get(
            url,
            {"currency": "SAR", "min_price": "100", "max_price": "20"},
        )
        self.assertEqual(bad_range.status_code, status.HTTP_400_BAD_REQUEST)

        sar_resp = self.client.get(
            url,
            {"currency": "SAR", "min_price": "45", "max_price": "52"},
        )
        self.assertEqual(sar_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in sar_resp.data["results"]],
            [self.p_user_dist.id],
        )

        yer_resp = self.client.get(
            url,
            {"currency": "YER", "min_price": "10000"},
        )
        self.assertEqual(yer_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in yer_resp.data["results"]],
            [self.p_same_gov.id],
        )

    def test_authenticated_user_search_orders_by_district_governorate_other(self):
        url = reverse("product-search")

        self.client.force_authenticate(user=self.user_ibb)
        auth_resp = self.client.get(url, {"search": "عسل جبلي"})
        self.assertEqual(auth_resp.status_code, status.HTTP_200_OK)
        ordered_ids = [item["id"] for item in auth_resp.data["results"]]
        self.assertEqual(
            ordered_ids,
            [self.p_user_dist.id, self.p_same_gov.id, self.p_other_gov.id],
        )

        self.client.force_authenticate(user=None)
        anon_resp = self.client.get(url, {"search": "عسل جبلي"})
        self.assertEqual(anon_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in anon_resp.data["results"]],
            [self.p_other_gov.id, self.p_same_gov.id, self.p_user_dist.id],
        )