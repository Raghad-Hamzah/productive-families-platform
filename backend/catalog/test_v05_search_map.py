import io
import shutil
import tempfile
from decimal import Decimal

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


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class CatalogAndMapV05Tests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()

    def setUp(self):
        self._media_dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self._media_dir, True)
        self.gov = Governorate.objects.create(name="صنعاء", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="السبعين",
            is_active=True,
        )
        self.owner_1 = User.objects.create_user(
            email="v05-owner1@example.com",
            full_name="تاجر أول",
            district=self.district,
            password="StrongPassword123!",
        )
        self.owner_2 = User.objects.create_user(
            email="v05-owner2@example.com",
            full_name="تاجر ثان",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store_1 = Store.objects.create(
            owner=self.owner_1,
            name="مخبز الأمل للمعجنات",
            username="amal_bakery",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
            show_on_map=True,
            latitude=Decimal("15.369445"),
            longitude=Decimal("44.191006"),
        )
        self.store_2 = Store.objects.create(
            owner=self.owner_2,
            name="عسل السدر الأصيل",
            username="sidr_honey",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
            show_on_map=False,
        )
        self.category = Category.objects.create(name="مأكولات", is_active=True)
        self.product_1 = Product.objects.create(
            store=self.store_1,
            category=self.category,
            name="بسبوسة بالقشطة الملكية",
            description="أكلة شعبية فاخرة محضرة بالمنزل",
            price=Decimal("2500.00"),
            currency=Product.Currency.YER,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        buf = io.BytesIO()
        Image.new("RGB", (30, 30), color="gold").save(buf, format="PNG")
        img_file = SimpleUploadedFile(
            "basbousa.png",
            buf.getvalue(),
            content_type="image/png",
        )
        ProductImage.objects.create(
            product=self.product_1,
            image=img_file,
            is_primary=True,
        )
        self.product_2 = Product.objects.create(
            store=self.store_2,
            category=self.category,
            name="عسل سدر دوعني",
            description="عسل طبيعي",
            price=Decimal("150.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        buf2 = io.BytesIO()
        Image.new("RGB", (30, 30), color="brown").save(buf2, format="PNG")
        ProductImage.objects.create(
            product=self.product_2,
            image=SimpleUploadedFile(
                "honey.png",
                buf2.getvalue(),
                content_type="image/png",
            ),
            is_primary=True,
        )

    def test_smart_arabic_search_normalization_fuzzy_and_suggestions(self):
        search_url = reverse("product-search")

        # توحيد الهمزات والتاء المربوطة: "اكله" تطابق "أكلة" و"بسبوسه" تطابق "بسبوسة"
        resp_taa = self.client.get(search_url, {"q": "بسبوسه"})
        self.assertEqual(resp_taa.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_taa.data["count"], 1)
        item = resp_taa.data["results"][0]
        self.assertEqual(item["id"], self.product_1.id)
        self.assertTrue(item["store_has_map_location"])
        self.assertTrue(item["store_show_on_map"])
        self.assertEqual(str(item["store_latitude"]), "15.369445")
        self.assertEqual(str(item["store_longitude"]), "44.191006")
        self.assertFalse(item["can_comment"])

        # تطابق إملائي تقريبي (Typo): "بسوسه" -> "بسبوسة"
        resp_fuzzy = self.client.get(search_url, {"q": "بسوسه"})
        self.assertEqual(resp_fuzzy.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(resp_fuzzy.data["count"], 1)
        self.assertEqual(resp_fuzzy.data["results"][0]["id"], self.product_1.id)

        # اقتراحات فورية للمنتجات والمتاجر
        sug_url = reverse("search-suggestions")
        sug_resp = self.client.get(sug_url, {"q": "امل"})
        self.assertEqual(sug_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sug_resp.data["stores"]), 1)
        self.assertEqual(sug_resp.data["stores"][0]["id"], self.store_1.id)

        sug_prod = self.client.get(sug_url, {"q": "بسبوسه"})
        self.assertEqual(sug_prod.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sug_prod.data["products"]), 1)
        self.assertEqual(sug_prod.data["products"][0]["id"], self.product_1.id)

    def test_map_filter_by_product_search_and_product_ids(self):
        map_url = reverse("store-map-list")

        # تصفية الخريطة باسم منتج يظهر المتجر مع matched_product
        by_search = self.client.get(map_url, {"search": "بسبوسه"})
        self.assertEqual(by_search.status_code, status.HTTP_200_OK)
        self.assertEqual(by_search.data["count"], 1)
        pin = by_search.data["results"][0]
        self.assertEqual(pin["id"], self.store_1.id)
        self.assertIsNotNone(pin["matched_product"])
        self.assertEqual(pin["matched_product"]["id"], self.product_1.id)

        # تصفية الخريطة بـ product_ids (من البحث بالصورة)
        by_ids = self.client.get(
            map_url,
            {"product_ids": f"{self.product_2.id},{self.product_1.id}"},
        )
        self.assertEqual(by_ids.status_code, status.HTTP_200_OK)
        # store_2 ليس على الخريطة (show_on_map=False)، يظهر store_1 فقط مع matched_product
        self.assertEqual(by_ids.data["count"], 1)
        self.assertEqual(by_ids.data["results"][0]["id"], self.store_1.id)
        self.assertEqual(
            by_ids.data["results"][0]["matched_products"][0]["id"],
            self.product_1.id,
        )
