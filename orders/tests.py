from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase

from accounts.models import User
from catalog.models import Category, Product
from locations.models import District, Governorate
from orders.models import Order, OrderItem
from stores.models import Store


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