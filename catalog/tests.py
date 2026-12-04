from decimal import Decimal
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import TestCase

from locations.models import District, Governorate
from stores.models import Store

from .models import Category, Product, ProductImage


User = get_user_model()


class CatalogTestMixin:
    def create_product(self):
        governorate = Governorate.objects.create(
            name="Catalog Governorate",
        )
        district = District.objects.create(
            governorate=governorate,
            name="Catalog District",
        )
        owner = User.objects.create_user(
            email="catalog-owner@example.com",
            full_name="Catalog Owner",
            district=district,
            password="StrongPassword123!",
        )
        store = Store.objects.create(
            owner=owner,
            name="Catalog Store",
            district=district,
        )
        category = Category.objects.create(
            name="Catalog Category",
        )
        product = Product.objects.create(
            store=store,
            category=category,
            name="Catalog Product",
            price=Decimal("100.00"),
            currency=Product.Currency.SAR,
            quantity=5,
        )
        return product


def image_file(name="product.png"):
    return SimpleUploadedFile(
        name=name,
        content=(
            b"\x89PNG\r\n\x1a\n"
            b"\x00\x00\x00\rIHDR"
            b"\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x06\x00\x00\x00"
            b"\x1f\x15\xc4\x89"
            b"\x00\x00\x00\x0dIDAT"
            b"\x08\xd7\x63\xf8\xcf\xc0\xf0\x1f\x00"
            b"\x05\x00\x01\xff"
            b"\x89\x99\x3d\x1d"
            b"\x00\x00\x00\x00IEND\xaeB`\x82"
        ),
        content_type="image/png",
    )


class CategoryTests(TestCase):
    def test_category_name_must_be_unique(self):
        Category.objects.create(name="Handmade")

        with self.assertRaises(IntegrityError):
            Category.objects.create(name="Handmade")


class ProductTests(CatalogTestMixin, TestCase):
    def test_product_accepts_supported_currency(self):
        product = self.create_product()

        self.assertEqual(product.currency, Product.Currency.SAR)
        self.assertEqual(product.price, Decimal("100.00"))

    def test_product_rejects_negative_price_at_database_level(self):
        product = self.create_product()

        with self.assertRaises(IntegrityError):
            Product.objects.create(
                store=product.store,
                category=product.category,
                name="Negative Price Product",
                price=Decimal("-1.00"),
                currency=Product.Currency.SAR,
                quantity=5,
            )




class ProductImageTests(CatalogTestMixin, TestCase):
    def test_only_one_primary_image_is_allowed_per_product(self):
        product = self.create_product()

        ProductImage.objects.create(
            product=product,
            image=image_file("primary-one.png"),
            is_primary=True,
        )

        with self.assertRaises(IntegrityError):
            ProductImage.objects.create(
                product=product,
                image=image_file("primary-two.png"),
                is_primary=True,
            )

    def test_non_primary_images_can_be_added_more_than_once(self):
        product = self.create_product()

        first_image = ProductImage.objects.create(
            product=product,
            image=image_file("image-one.png"),
            is_primary=False,
        )
        second_image = ProductImage.objects.create(
            product=product,
            image=image_file("image-two.png"),
            is_primary=False,
        )

        self.assertNotEqual(first_image.pk, second_image.pk)
        self.assertEqual(product.images.count(), 2)