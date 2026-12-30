import io
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from catalog.models import Category, Product
from locations.models import District, Governorate
from notifications.models import Notification
from orders.models import CartItem, Order, OrderItem
from promotions.models import Offer
from stores.models import (
    Store,
    StoreBlockedUser,
    StoreEmployee,
    StorePaymentAccount,
)


class OrderModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Test Governorate",
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Test District",
        )
        cls.user = User.objects.create_user(
            email="customer@example.com",
            full_name="Test Customer",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.store = Store.objects.create(
            owner=cls.user,
            district=cls.district,
            name="Test Store",
            description="Test store description",
            address="Test address",
        )
        cls.category = Category.objects.create(
            name="Test Category",
        )
        cls.product = Product.objects.create(
            store=cls.store,
            category=cls.category,
            name="Test Product",
            description="Test product description",
            price=Decimal("10.00"),
            currency="SAR",
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )

    def create_order(self, order_number):
        return Order.objects.create(
            order_number=order_number,
            customer=self.user,
            store=self.store,
            currency="SAR",
            delivery_address={
                "address_line": "Test address",
                "district_id": self.district.id,
                "district_name": self.district.name,
                "governorate_id": self.governorate.id,
                "governorate_name": self.governorate.name,
                "additional_details": "Near the main market",
            },
        )

    def test_order_uses_json_delivery_address(self):
        order = self.create_order("ORD-0001")

        self.assertEqual(
            order.delivery_address["district_id"],
            self.district.id,
        )
        self.assertEqual(
            order.delivery_address["district_name"],
            self.district.name,
        )
        self.assertEqual(
            order.delivery_address["governorate_id"],
            self.governorate.id,
        )
        self.assertEqual(
            order.delivery_address["governorate_name"],
            self.governorate.name,
        )
        self.assertEqual(order.status, Order.Status.PENDING)

    def test_order_total_amount_cannot_be_negative(self):
        order = Order(
            order_number="ORD-0002",
            customer=self.user,
            store=self.store,
            currency="SAR",
            total_amount=Decimal("-1.00"),
            delivery_address={
                "address_line": "Test address",
                "district_id": self.district.id,
                "district_name": self.district.name,
                "governorate_id": self.governorate.id,
                "governorate_name": self.governorate.name,
                "additional_details": "Near the main market",
            },
        )

        with self.assertRaises(ValidationError):
            order.full_clean()

    def test_order_item_calculates_expected_subtotal(self):
        order = self.create_order("ORD-0003")

        item = OrderItem(
            order=order,
            product=self.product,
            product_name_snapshot=self.product.name,
            unit_price=Decimal("10.00"),
            currency="SAR",
            quantity=3,
            subtotal=Decimal("30.00"),
        )

        item.full_clean()

        self.assertEqual(
            item.unit_price * item.quantity,
            item.subtotal,
        )

    def test_order_item_rejects_invalid_subtotal(self):
        order = self.create_order("ORD-0004")

        item = OrderItem(
            order=order,
            product_name_snapshot="Historical Product",
            unit_price=Decimal("10.00"),
            currency="SAR",
            quantity=3,
            subtotal=Decimal("20.00"),
        )

        with self.assertRaises(ValidationError):
            item.full_clean()

    def test_order_item_rejects_zero_quantity(self):
        order = self.create_order("ORD-0005")

        item = OrderItem(
            order=order,
            product_name_snapshot="Historical Product",
            unit_price=Decimal("10.00"),
            currency="SAR",
            quantity=0,
            subtotal=Decimal("0.00"),
        )

        with self.assertRaises(ValidationError):
            item.full_clean()

    def test_order_item_currency_must_match_order_currency(self):
        order = self.create_order("ORD-0006")

        item = OrderItem(
            order=order,
            product=self.product,
            product_name_snapshot=self.product.name,
            unit_price=Decimal("10.00"),
            currency="YER",
            quantity=1,
            subtotal=Decimal("10.00"),
        )

        with self.assertRaises(ValidationError) as context:
            item.full_clean()

        self.assertIn("currency", context.exception.message_dict)


class CartAndOrdersAPITests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.temp_dir)
        self.override.enable()

        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.customer = User.objects.create_user(
            email="ord-cust@example.com",
            full_name="Orders Customer",
            district=self.district,
            password="StrongPassword123!",
        )
        self.owner_a = User.objects.create_user(
            email="ord-owner-a@example.com",
            full_name="Owner A",
            district=self.district,
            password="StrongPassword123!",
        )
        self.owner_b = User.objects.create_user(
            email="ord-owner-b@example.com",
            full_name="Owner B",
            district=self.district,
            password="StrongPassword123!",
        )
        self.order_staff = User.objects.create_user(
            email="ord-staff@example.com",
            full_name="Order Manager Staff",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_staff = User.objects.create_user(
            email="ord-other-staff@example.com",
            full_name="Catalog Only Staff",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store_a = Store.objects.create(
            owner=self.owner_a,
            name="مطبخ الأسر",
            username="family_kitchen",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_b = Store.objects.create(
            owner=self.owner_b,
            name="مشغل التراث",
            username="heritage_craft",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StorePaymentAccount.objects.create(
            store=self.store_a,
            provider_name="الكريمي",
            account_name="مطبخ الأسر",
            account_number="123456789",
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store_a,
            user=self.order_staff,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders", "view_notifications"],
            invited_by=self.owner_a,
        )
        StoreEmployee.objects.create(
            store=self.store_a,
            user=self.other_staff,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
            invited_by=self.owner_a,
        )
        self.category = Category.objects.create(name="مأكولات", is_active=True)
        now = timezone.now()
        self.prod_a_sar = Product.objects.create(
            store=self.store_a,
            category=self.category,
            name="معمول بالتمر",
            price=Decimal("40.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            payment_options=Product.PaymentOptions.BOTH,
            is_active=True,
        )
        self.offer_sar = Offer.objects.create(
            product=self.prod_a_sar,
            title="خصم المعمول",
            original_price=Decimal("40.00"),
            discount_price=Decimal("30.00"),
            currency=Product.Currency.SAR,
            quantity_limit=5,
            remaining_quantity=5,
            starts_at=now - timedelta(hours=1),
            ends_at=now + timedelta(days=2),
            status=Offer.Status.ACTIVE,
        )
        self.prod_a_yer = Product.objects.create(
            store=self.store_a,
            category=self.category,
            name="بنت الصحن",
            price=Decimal("3500.00"),
            currency=Product.Currency.YER,
            quantity=4,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            payment_options=Product.PaymentOptions.CASH_ON_DELIVERY,
            is_active=True,
        )
        self.prod_b_sar = Product.objects.create(
            store=self.store_b,
            category=self.category,
            name="مفرش يدوي",
            price=Decimal("120.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            payment_options=Product.PaymentOptions.CASH_ON_DELIVERY,
            is_active=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)
        super().tearDown()

    def _auth(self, user):
        tokens = issue_tokens_for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def _make_receipt_image(self):
        buf = io.BytesIO()
        Image.new("RGB", (20, 20), color="green").save(buf, format="PNG")
        return SimpleUploadedFile(
            "receipt.png",
            buf.getvalue(),
            content_type="image/png",
        )

    def _address_payload(self):
        return {
            "recipient_name": "أبرار",
            "governorate_id": self.gov.id,
            "district_id": self.district.id,
            "address_line": "شارع العدين",
        }

    def test_cart_currency_separation_sync_and_checkout_flow(self):
        cart_url = reverse("cart-detail")
        add_url = reverse("cart-item-add")
        sync_url = reverse("cart-sync")
        checkout_url = reverse("order-checkout")

        self._auth(self.customer)

        # إضافة منتجين من نفس المتجر بعملتين مختلفتين + منتج من متجر ثانٍ
        # والتحقق من مسار حسابات التحويل النشطة للعميل عند الدفع
        checkout_accounts_url = reverse(
            "store-payment-accounts-checkout",
            kwargs={"store_id": self.store_a.id},
        )
        accounts_resp = self.client.get(checkout_accounts_url)
        self.assertEqual(accounts_resp.status_code, status.HTTP_200_OK)
        accounts_items = (
            accounts_resp.data["results"]
            if isinstance(accounts_resp.data, dict)
            else accounts_resp.data
        )
        self.assertEqual(len(accounts_items), 1)
        self.assertIn("account_number", accounts_items[0])

        self.assertEqual(
            self.client.post(
                add_url,
                {"product_id": self.prod_a_sar.id, "quantity": 2},
                format="json",
            ).status_code,
            status.HTTP_201_CREATED,
        )
        self.assertEqual(
            self.client.post(
                add_url,
                {"product_id": self.prod_a_yer.id, "quantity": 1},
                format="json",
            ).status_code,
            status.HTTP_201_CREATED,
        )
        # مزامنة سلة الزائر تضيف منتج المتجر الثاني
        sync_res = self.client.post(
            sync_url,
            {"items": [{"product_id": self.prod_b_sar.id, "quantity": 1}]},
            format="json",
        )
        self.assertEqual(sync_res.status_code, status.HTTP_200_OK)
        self.assertEqual(sync_res.data["synced_count"], 1)

        # السلة تفصل المجموعات إلى 3 مجموعات (store_a SAR, store_a YER, store_b SAR) وتحتسب سعر العرض
        cart_res = self.client.get(cart_url)
        self.assertEqual(cart_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cart_res.data["total_items_count"], 4)
        self.assertEqual(len(cart_res.data["groups"]), 3)
        sar_group_a = next(
            g
            for g in cart_res.data["groups"]
            if g["store_id"] == self.store_a.id and g["currency"] == "SAR"
        )
        self.assertEqual(sar_group_a["subtotal"], "60.00")
        self.assertEqual(
            sar_group_a["payment_options_supported"],
            ["cash_on_delivery", "bank_transfer"],
        )

        # إتمام الشراء لمجموعة المتجر الأول SAR فقط بتحويل بنكي وإيصال مرفق
        import json

        checkout_res = self.client.post(
            checkout_url,
            {
                "store_id": self.store_a.id,
                "currency": "SAR",
                "payment_method": "bank_transfer",
                "payment_reference": "TXN-9988",
                "payment_receipt": self._make_receipt_image(),
                "delivery_address": json.dumps(self._address_payload()),
                "customer_note": "تسليم المساء",
            },
            format="multipart",
        )
        self.assertEqual(checkout_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(checkout_res.data["orders_count"], 1)
        order_data = checkout_res.data["orders"][0]
        self.assertEqual(order_data["total_amount"], "60.00")
        self.assertEqual(order_data["payment_method"], "bank_transfer")
        self.assertTrue(bool(order_data["payment_receipt"]))

        # المخزون والعرض خُصما، وبقيت عناصر المجموعات الأخرى في السلة
        self.prod_a_sar.refresh_from_db()
        self.offer_sar.refresh_from_db()
        self.assertEqual(self.prod_a_sar.quantity, 8)
        self.assertEqual(self.offer_sar.remaining_quantity, 3)
        self.assertEqual(CartItem.objects.filter(user=self.customer).count(), 2)

        # الموظف ذو صلاحية view_notifications استلم إشعار الطلب الجديد
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.order_staff,
                notification_type=Notification.NotificationType.ORDER_STATUS_CHANGED,
                related_object_id=order_data["id"],
            ).exists()
        )

        # إتمام باقي السلة مع cash_on_delivery ينشئ طلبين منفصلين (store_a YER + store_b SAR)
        rest_res = self.client.post(
            checkout_url,
            {
                "payment_method": "cash_on_delivery",
                "delivery_address": self._address_payload(),
            },
            format="json",
        )
        self.assertEqual(rest_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(rest_res.data["orders_count"], 2)
        self.assertEqual(CartItem.objects.filter(user=self.customer).count(), 0)

    def test_direct_order_cancel_and_merchant_status_workflow(self):
        direct_url = reverse("order-direct")
        self._auth(self.customer)

        # الطلب المباشر عند الاستلام
        direct_res = self.client.post(
            direct_url,
            {
                "product_id": self.prod_a_yer.id,
                "quantity": 2,
                "payment_method": "cash_on_delivery",
                "delivery_address": self._address_payload(),
            },
            format="json",
        )
        self.assertEqual(direct_res.status_code, status.HTTP_201_CREATED)
        order_id = direct_res.data["id"]
        self.prod_a_yer.refresh_from_db()
        self.assertEqual(self.prod_a_yer.quantity, 2)

        # إلغاء الطلب pending من العميل يرجع المخزون
        cancel_res = self.client.post(
            reverse("order-cancel", kwargs={"order_id": order_id}),
            {},
            format="json",
        )
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data["status"], "cancelled")
        self.prod_a_yer.refresh_from_db()
        self.assertEqual(self.prod_a_yer.quantity, 4)

        # طلب مباشر جديد لاختبار دورة التاجر والموظف
        direct2 = self.client.post(
            direct_url,
            {
                "product_id": self.prod_a_sar.id,
                "quantity": 2,
                "payment_method": "cash_on_delivery",
                "delivery_address": self._address_payload(),
            },
            format="json",
        )
        order2_id = direct2.data["id"]

        status_url = reverse(
            "store-order-status",
            kwargs={"store_id": self.store_a.id, "order_id": order2_id},
        )
        store_orders_url = reverse(
            "store-order-list",
            kwargs={"store_id": self.store_a.id},
        )

        # موظف بدون manage_orders يُرفض
        self._auth(self.other_staff)
        self.assertEqual(
            self.client.get(store_orders_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # موظف manage_orders يقبل -> يجهز -> جاهز -> مكتمل
        self._auth(self.order_staff)
        self.assertEqual(
            self.client.get(store_orders_url).status_code,
            status.HTTP_200_OK,
        )

        # الانتقال المباشر غير المسموح من pending -> completed يُرفض
        self.assertEqual(
            self.client.post(
                status_url,
                {"status": "completed"},
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )

        for next_status in ("accepted", "preparing", "ready", "completed"):
            step_res = self.client.post(
                status_url,
                {"status": next_status},
                format="json",
            )
            self.assertEqual(step_res.status_code, status.HTTP_200_OK)
            self.assertEqual(step_res.data["status"], next_status)

        # اختبار الرفض وإرجاع المخزون وإلزام merchant_note
        self._auth(self.customer)
        direct3 = self.client.post(
            direct_url,
            {
                "product_id": self.prod_a_sar.id,
                "quantity": 1,
                "payment_method": "cash_on_delivery",
                "delivery_address": self._address_payload(),
            },
            format="json",
        )
        order3_id = direct3.data["id"]
        self.prod_a_sar.refresh_from_db()
        qty_after_order3 = self.prod_a_sar.quantity

        self._auth(self.owner_a)
        reject_url = reverse(
            "store-order-status",
            kwargs={"store_id": self.store_a.id, "order_id": order3_id},
        )
        self.assertEqual(
            self.client.post(
                reject_url,
                {"status": "rejected"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        reject_ok = self.client.post(
            reject_url,
            {"status": "rejected", "merchant_note": "نعتذر عن عدم التوفر الآن"},
            format="json",
        )
        self.assertEqual(reject_ok.status_code, status.HTTP_200_OK)
        self.prod_a_sar.refresh_from_db()
        self.assertEqual(self.prod_a_sar.quantity, qty_after_order3 + 1)

        # العميل المحظور يُمنع من الطلب
        StoreBlockedUser.objects.create(
            store=self.store_a,
            user=self.customer,
            blocked_by=self.owner_a,
        )
        self._auth(self.customer)
        blocked_order = self.client.post(
            direct_url,
            {
                "product_id": self.prod_a_sar.id,
                "quantity": 1,
                "payment_method": "cash_on_delivery",
                "delivery_address": self._address_payload(),
            },
            format="json",
        )
        self.assertEqual(blocked_order.status_code, status.HTTP_403_FORBIDDEN)