from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)
from stores.models import Store, StoreEmployee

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


class CategoryAPITests(APITestCase):
    def setUp(self):
        self.governorate = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.governorate,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="cat-owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store_employee_user = User.objects.create_user(
            email="cat-emp@example.com",
            full_name="Store Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="cat-supervisor@example.com",
            full_name="Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="cat-super@example.com",
            full_name="Super Admin",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر الاختبار",
            district=self.district,
            status=Store.Status.APPROVED,
        )
        StoreEmployee.objects.create(
            user=self.store_employee_user,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
            invited_by=self.owner,
        )

        self.active_category = Category.objects.create(
            name="المأكولات المنزلية",
            description="أطعمة منزلية",
            is_active=True,
        )
        self.inactive_category = Category.objects.create(
            name="تصنيف معطّل",
            is_active=False,
        )

    def _auth_as(self, user, admin_2fa_verified=False):
        if admin_2fa_verified:
            AdminPanelSecurity.objects.get_or_create(
                user=user,
                defaults={
                    "admin_password_hash": make_password("TestAdminPass!999")
                },
            )
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa_verified,
            admin_password_verified=admin_2fa_verified,
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def test_public_and_admin_category_listing(self):
        url = reverse("category-list-create")

        # الزائر يرى الفعالة فقط
        guest_resp = self.client.get(url)
        self.assertEqual(guest_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(guest_resp.data["count"], 1)
        self.assertEqual(
            guest_resp.data["results"][0]["id"],
            self.active_category.id,
        )

        # موظف المتجر حتى لو لديه manage_products لا يرى غير الفعالة
        self._auth_as(self.store_employee_user)
        emp_resp = self.client.get(url)
        self.assertEqual(emp_resp.data["count"], 1)

        # المشرف بصلاحية manage_products + 2FA يرى الكل ويمكنه التصفية
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_PRODUCTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        admin_resp = self.client.get(url)
        self.assertEqual(admin_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_resp.data["count"], 2)

        inactive_only = self.client.get(url, {"is_active": "false"})
        self.assertEqual(inactive_only.data["count"], 1)
        self.assertEqual(
            inactive_only.data["results"][0]["id"],
            self.inactive_category.id,
        )

    def test_create_and_update_category_require_admin_manage_products_and_2fa(self):
        list_url = reverse("category-list-create")
        detail_url = reverse(
            "category-detail",
            kwargs={"category_id": self.active_category.id},
        )

        # غير المسجل -> 401
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "جديد"},
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # مالك المتجر وموظف المتجر ممنوعان -> 403
        self._auth_as(self.owner)
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "جديد"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self._auth_as(self.store_employee_user)
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "جديد"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"name": "معدل"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # مشرف بصلاحية manage_products ولكن بدون 2FA -> 403
        perm = SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_PRODUCTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "جديد"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # مشرف مع 2FA لكن بدون manage_products -> 403
        perm.is_active = False
        perm.save()
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "جديد"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # تفعيل الصلاحية: إنشاء التصنيف ينجح ويسجل AuditLog
        perm.is_active = True
        perm.save()

        # رفض store_id الممنوع
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "الحرف اليدوية", "store_id": self.store.id},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        create_resp = self.client.post(
            list_url,
            {"name": "  الحرف   اليدوية  ", "description": "منتجات يدوية"},
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["name"], "الحرف اليدوية")
        created_id = create_resp.data["id"]
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="create_category",
                target_type="Category",
                target_id=created_id,
            ).exists()
        )

        # تكرار الاسم -> 409 conflict
        self.assertEqual(
            self.client.post(
                list_url,
                {"name": "الحرف اليدوية"},
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )

        # تعديل التصنيف -> 200 + AuditLog
        patch_resp = self.client.patch(
            reverse("category-detail", kwargs={"category_id": created_id}),
            {"description": "وصف محدث", "is_active": False},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_resp.data["is_active"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="update_category",
                target_type="Category",
                target_id=created_id,
            ).exists()
        )