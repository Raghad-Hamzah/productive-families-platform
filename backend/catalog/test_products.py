
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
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
from stores.models import Store, StoreEmployee, StorePaymentAccount

from .models import Category, Product

User = get_user_model()


class ProductAPITests(APITestCase):
    def setUp(self):
        self.governorate = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.governorate,
            name="الظهار",
            is_active=True,
        )
        self.owner_a = User.objects.create_user(
            email="owner-a@example.com",
            full_name="Owner A",
            district=self.district,
            password="StrongPassword123!",
        )
        self.owner_b = User.objects.create_user(
            email="owner-b@example.com",
            full_name="Owner B",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_products = User.objects.create_user(
            email="emp-products@example.com",
            full_name="Products Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_orders_only = User.objects.create_user(
            email="emp-orders@example.com",
            full_name="Orders Only Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_pending = User.objects.create_user(
            email="emp-pending@example.com",
            full_name="Pending Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.customer = User.objects.create_user(
            email="customer@example.com",
            full_name="Customer",
            district=self.district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="prod-supervisor@example.com",
            full_name="Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="prod-super@example.com",
            full_name="Super Admin",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )

        self.store_a = Store.objects.create(
            owner=self.owner_a,
            name="متجر السعادة",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_b = Store.objects.create(
            owner=self.owner_b,
            name="متجر النور",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.pending_store = Store.objects.create(
            owner=self.owner_a,
            name="متجر معلق",
            district=self.district,
            status=Store.Status.PENDING,
            is_active=True,
        )

        StoreEmployee.objects.create(
            user=self.emp_products,
            store=self.store_a,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
            invited_by=self.owner_a,
        )
        StoreEmployee.objects.create(
            user=self.emp_orders_only,
            store=self.store_a,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders"],
            invited_by=self.owner_a,
        )
        StoreEmployee.objects.create(
            user=self.emp_pending,
            store=self.store_a,
            employment_status=StoreEmployee.EmploymentStatus.PENDING,
            permissions=["manage_products"],
            invited_by=self.owner_a,
        )

        self.active_cat = Category.objects.create(
            name="المخبوزات",
            is_active=True,
        )
        self.other_cat = Category.objects.create(
            name="الحرف",
            is_active=True,
        )
        self.inactive_cat = Category.objects.create(
            name="تصنيف معطل",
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

    def test_public_product_list_excludes_hidden_and_supports_filters(self):
        p_sar = Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="كعك التمر",
            price=Decimal("45.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        p_yer_oos = Product.objects.create(
            store=self.store_b,
            category=self.other_cat,
            name="سلة خيزران",
            price=Decimal("3500.00"),
            currency=Product.Currency.YER,
            quantity=0,
            availability_status=Product.AvailabilityStatus.OUT_OF_STOCK,
            is_active=True,
        )
        # منتجات يجب استبعادها من العرض العام
        Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="مسودة",
            price=Decimal("10.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.DRAFT,
        )
        Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="مؤرشف",
            price=Decimal("10.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ARCHIVED,
        )
        Product.objects.create(
            store=self.pending_store,
            category=self.active_cat,
            name="لمتجر غير معتمد",
            price=Decimal("10.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        Product.objects.create(
            store=self.store_a,
            category=self.inactive_cat,
            name="لتصنيف معطل",
            price=Decimal("10.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )

        url = reverse("product-list-create")
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["count"], 2)
        self.assertEqual(
            {item["id"] for item in resp.data["results"]},
            {p_sar.id, p_yer_oos.id},
        )

        self.assertEqual(
            self.client.get(url, {"currency": "YER"}).data["results"][0]["id"],
            p_yer_oos.id,
        )
        self.assertEqual(
            self.client.get(url, {"store_id": self.store_a.id}).data["count"],
            1,
        )
        self.assertEqual(
            self.client.get(url, {"category_id": self.other_cat.id}).data["count"],
            1,
        )
        self.assertEqual(
            self.client.get(url, {"availability_status": "active"}).data["count"],
            1,
        )
        self.assertEqual(
            self.client.get(url, {"currency": "USD"}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_owner_and_manage_products_employee_create_and_update_product(self):
        list_url = reverse("product-list-create")

        # الموظف المخول ينشئ منتجاً لمتجر A
        self._auth_as(self.emp_products)
        create_resp = self.client.post(
            list_url,
            {
                "store_id": self.store_a.id,
                "category_id": self.active_cat.id,
                "name": "  خبز   منزلي  ",
                "price": "25.50",
                "currency": "SAR",
                "quantity": 12,
                "availability_status": "active",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["name"], "خبز منزلي")
        self.assertEqual(create_resp.data["price"], "25.50")
        self.assertEqual(create_resp.data["store_id"], self.store_a.id)
        product_id = create_resp.data["id"]

        # يظهر للمالك والموظف المخول في /products/my
        my_resp = self.client.get(reverse("product-my-list"))
        self.assertEqual(my_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(my_resp.data["count"], 1)

        # التحقق من رفض السعر السالب والعملة غير المعتمدة والتصنيف المعطل والحقول الممنوعة
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_a.id,
                    "category_id": self.active_cat.id,
                    "name": "سعر سالب",
                    "price": "-1.00",
                    "currency": "SAR",
                    "quantity": 5,
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_a.id,
                    "category_id": self.active_cat.id,
                    "name": "عملة مرفوضة",
                    "price": "10.00",
                    "currency": "USD",
                    "quantity": 5,
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_a.id,
                    "category_id": self.inactive_cat.id,
                    "name": "تصنيف معطل",
                    "price": "10.00",
                    "currency": "YER",
                    "quantity": 5,
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_a.id,
                    "category_id": self.active_cat.id,
                    "name": "حقل ممنوع",
                    "price": "10.00",
                    "currency": "SAR",
                    "quantity": 5,
                    "likes_count": 99,
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # المالك يعدّل المنتج
        self._auth_as(self.owner_a)
        patch_resp = self.client.patch(
            reverse("product-detail", kwargs={"product_id": product_id}),
            {"price": "30.00", "quantity": 8},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["price"], "30.00")
        self.assertEqual(patch_resp.data["quantity"], 8)

    def test_wrong_permission_pending_employee_and_other_store_rejected(self):
        product_a = Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="منتج متجر A",
            price=Decimal("20.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.DRAFT,
        )
        product_b = Product.objects.create(
            store=self.store_b,
            category=self.active_cat,
            name="منتج متجر B",
            price=Decimal("50.00"),
            currency=Product.Currency.SAR,
            quantity=4,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )

        list_url = reverse("product-list-create")
        detail_a = reverse("product-detail", kwargs={"product_id": product_a.id})
        detail_b = reverse("product-detail", kwargs={"product_id": product_b.id})

        # غير المسجل -> 401 للإنشاء و404 للمنتج المسودة
        self.assertEqual(
            self.client.post(list_url, {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(detail_a).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # موظف بصلاحية manage_orders فقط يُرفض بـ 403
        self._auth_as(self.emp_orders_only)
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_a.id,
                    "category_id": self.active_cat.id,
                    "name": "مرفوض",
                    "price": "10.00",
                    "currency": "SAR",
                    "quantity": 1,
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(detail_a, {"name": "تعديل"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(detail_a).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(detail_a).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # موظف بحالة pending يُرفض بـ 403
        self._auth_as(self.emp_pending)
        self.assertEqual(
            self.client.patch(detail_a, {"name": "تعديل"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # موظف متجر A بصلاحية manage_products يُرفض على متجر B بـ 403
        self._auth_as(self.emp_products)
        self.assertEqual(
            self.client.post(
                list_url,
                {
                    "store_id": self.store_b.id,
                    "category_id": self.active_cat.id,
                    "name": "على متجر آخر",
                    "price": "10.00",
                    "currency": "SAR",
                    "quantity": 1,
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(detail_b, {"name": "تعديل B"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_archive_product_and_admin_moderation_audit(self):
        product = Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="منتج للأرشفة",
            price=Decimal("40.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        product2 = Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="منتج للمراجعة الإدارية",
            price=Decimal("60.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

        # المالك يؤرشف المنتج -> يختفي من القائمة العامة
        self._auth_as(self.owner_a)
        del_resp = self.client.delete(
            reverse("product-detail", kwargs={"product_id": product.id})
        )
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            del_resp.data["availability_status"],
            Product.AvailabilityStatus.ARCHIVED,
        )
        self.assertFalse(del_resp.data["is_active"])

        self.client.credentials()
        self.assertEqual(
            self.client.get(
                reverse("product-detail", kwargs={"product_id": product.id})
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # المشرف بدون 2FA مرفوض، ومع manage_products + 2FA يعطّل المنتج ويسجل AuditLog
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

        detail2_url = reverse(
            "product-detail",
            kwargs={"product_id": product2.id},
        )
        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.patch(
                detail2_url,
                {"is_active": False},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.supervisor, admin_2fa_verified=True)
        # المشرف لا يغير السعر أو الاسم نيابة عن التاجر
        self.assertEqual(
            self.client.patch(
                detail2_url,
                {"price": "1.00"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        mod_resp = self.client.patch(
            detail2_url,
            {
                "is_active": False,
                "availability_status": "archived",
                "reason": "محتوى مخالف",
            },
            format="json",
        )
        self.assertEqual(mod_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(mod_resp.data["is_active"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="moderate_product",
                target_type="Product",
                target_id=product2.id,
            ).exists()
        )

    def test_product_payment_options_requires_active_store_payment_account(self):
        self._auth_as(self.owner_a)
        list_create_url = reverse("product-list-create")

        # Default payment_options is cash_on_delivery
        default_res = self.client.post(
            list_create_url,
            {
                "store_id": self.store_a.id,
                "category_id": self.active_cat.id,
                "name": "كعك نقدي",
                "price": "25.00",
                "currency": "SAR",
                "quantity": 5,
            },
            format="json",
        )
        self.assertEqual(default_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            default_res.data["payment_options"],
            Product.PaymentOptions.CASH_ON_DELIVERY,
        )
        prod_id = default_res.data["id"]

        # Selecting bank_transfer or both without active StorePaymentAccount fails
        no_acct_res = self.client.post(
            list_create_url,
            {
                "store_id": self.store_a.id,
                "category_id": self.active_cat.id,
                "name": "كعك تحويل",
                "price": "30.00",
                "currency": "SAR",
                "quantity": 5,
                "payment_options": Product.PaymentOptions.BANK_TRANSFER,
            },
            format="json",
        )
        self.assertEqual(no_acct_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Inactive payment account still rejected
        account = StorePaymentAccount.objects.create(
            store=self.store_a,
            provider_name="الكريمي",
            account_name="أبرار",
            account_number="123456",
            is_active=False,
        )
        self.assertEqual(
            self.client.patch(
                reverse("product-detail", kwargs={"product_id": prod_id}),
                {"payment_options": Product.PaymentOptions.BOTH},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Activating account enables bank_transfer and both
        account.is_active = True
        account.save(update_fields=["is_active"])
        both_res = self.client.patch(
            reverse("product-detail", kwargs={"product_id": prod_id}),
            {"payment_options": Product.PaymentOptions.BOTH},
            format="json",
        )
        self.assertEqual(both_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            both_res.data["payment_options"],
            Product.PaymentOptions.BOTH,
        )

        from stores.models import StoreActivityLog

        self.assertTrue(
            StoreActivityLog.objects.filter(
                store=self.store_a,
                action="create_product",
                target_id=prod_id,
            ).exists()
        )
        self.assertTrue(
            StoreActivityLog.objects.filter(
                store=self.store_a,
                action="update_product",
                target_id=prod_id,
            ).exists()
        )

    def test_product_views_count_likes_count_and_is_liked(self):
        from interactions.models import ProductLike

        product = Product.objects.create(
            store=self.store_a,
            category=self.active_cat,
            name="بخور عدني",
            price=Decimal("60.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductLike.objects.create(product=product, user=self.customer)

        detail_url = reverse(
            "product-detail",
            kwargs={"product_id": product.id},
        )
        list_url = reverse("product-list-create")

        # الزائر يرى likes_count=1 و is_liked=False، وتفاصيل المنتج تزيد views_count ذرياً
        self.client.credentials()
        list_guest = self.client.get(list_url)
        self.assertEqual(list_guest.status_code, status.HTTP_200_OK)
        row_guest = next(
            r for r in list_guest.data["results"] if r["id"] == product.id
        )
        self.assertEqual(row_guest["likes_count"], 1)
        self.assertFalse(row_guest["is_liked"])
        self.assertEqual(row_guest["views_count"], 0)

        det1 = self.client.get(detail_url)
        self.assertEqual(det1.status_code, status.HTTP_200_OK)
        self.assertEqual(det1.data["likes_count"], 1)
        self.assertFalse(det1.data["is_liked"])
        self.assertEqual(det1.data["views_count"], 1)

        # المستخدم الذي أعجب بالمنتج يرى is_liked=True ويزداد views_count إلى 2
        self._auth_as(self.customer)
        det2 = self.client.get(detail_url)
        self.assertEqual(det2.status_code, status.HTTP_200_OK)
        self.assertEqual(det2.data["likes_count"], 1)
        self.assertTrue(det2.data["is_liked"])
        self.assertEqual(det2.data["views_count"], 2)

        list_user = self.client.get(list_url)
        row_user = next(
            r for r in list_user.data["results"] if r["id"] == product.id
        )
        self.assertEqual(row_user["likes_count"], 1)
        self.assertTrue(row_user["is_liked"])
        self.assertEqual(row_user["views_count"], 2)