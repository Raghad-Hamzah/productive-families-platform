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

from accounts.tokens import issue_tokens_for_user
from catalog.models import Category, Product
from locations.models import District, Governorate
from orders.models import Order, OrderItem
from stores.models import Store, StoreBlockedUser, StoreEmployee

from .models import Conversation

User = get_user_model()


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class MessagingV05MediaOrdersTests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="عدن", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="كريتر",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="msg-v05-owner@example.com",
            full_name="مالك المتجر",
            district=self.district,
            password="StrongPassword123!",
        )
        self.customer = User.objects.create_user(
            email="msg-v05-cust@example.com",
            full_name="عميل الرسائل",
            district=self.district,
            password="StrongPassword123!",
        )
        self.outsider = User.objects.create_user(
            email="msg-v05-out@example.com",
            full_name="غريب",
            district=self.district,
            password="StrongPassword123!",
        )
        self.order_staff = User.objects.create_user(
            email="msg-v05-ordstaff@example.com",
            full_name="موظف طلبات",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر عدن",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.order_staff,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders"],
            invited_by=self.owner,
        )
        self.category = Category.objects.create(name="بهارات", is_active=True)
        self.product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="حوائج عدنية",
            price=Decimal("1000.00"),
            currency=Product.Currency.YER,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.conversation = Conversation.objects.create(
            customer=self.customer,
            store=self.store,
        )
        self.order = Order.objects.create(
            order_number="ORD-MSG-V05-1",
            customer=self.customer,
            store=self.store,
            currency="YER",
            total_amount=Decimal("1000.00"),
            delivery_address={
                "recipient_name": "عميل الرسائل",
                "governorate_id": self.gov.id,
                "district_id": self.district.id,
                "address_line": "كريتر",
            },
        )
        OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_name_snapshot=self.product.name,
            unit_price=Decimal("1000.00"),
            currency="YER",
            quantity=1,
            subtotal=Decimal("1000.00"),
        )

    def _auth(self, user):
        tokens = issue_tokens_for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_send_image_message_conversation_orders_and_blocked_guard(self):
        msg_url = reverse(
            "conversation-message-list-create",
            kwargs={"conversation_id": self.conversation.id},
        )
        self._auth(self.customer)

        # رفض الرسالة الفارغة بدون صورة
        empty_resp = self.client.post(msg_url, {"body": "   "}, format="json")
        self.assertEqual(empty_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # إرسال رسالة بصورة فقط (Multipart)
        buf = io.BytesIO()
        Image.new("RGB", (40, 40), color="blue").save(buf, format="PNG")
        img_file = SimpleUploadedFile(
            "chat-photo.png",
            buf.getvalue(),
            content_type="image/png",
        )
        img_resp = self.client.post(
            msg_url,
            {"image": img_file},
            format="multipart",
        )
        self.assertEqual(img_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(img_resp.data["message_type"], "image")
        self.assertIsNotNone(img_resp.data["image"])

        # التحقق من طلبات المحادثة
        orders_url = reverse(
            "conversation-orders",
            kwargs={"conversation_id": self.conversation.id},
        )
        orders_resp = self.client.get(orders_url)
        self.assertEqual(orders_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(orders_resp.data["count"], 1)
        self.assertEqual(
            orders_resp.data["results"][0]["order_number"],
            "ORD-MSG-V05-1",
        )
        self.assertEqual(
            orders_resp.data["results"][0]["product_name"],
            "حوائج عدنية",
        )

        # طرف خارجي يُرفض بـ 403
        self._auth(self.outsider)
        self.assertEqual(
            self.client.get(orders_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # موظف بصلاحية manage_orders يفتح محادثة من مسار المتجر /stores/<id>/conversations
        self._auth(self.order_staff)
        staff_conv_resp = self.client.post(
            reverse(
                "store-conversation-list",
                kwargs={"store_id": self.store.id},
            ),
            {"customer_id": self.customer.id, "order_id": self.order.id},
            format="json",
        )
        self.assertIn(
            staff_conv_resp.status_code,
            {status.HTTP_200_OK, status.HTTP_201_CREATED},
        )

        # منع المتجر من بدء محادثة مع عميل محظور
        StoreBlockedUser.objects.create(
            store=self.store,
            user=self.customer,
            blocked_by=self.owner,
        )
        self._auth(self.owner)
        store_conv_resp = self.client.post(
            reverse(
                "store-conversation-list",
                kwargs={"store_id": self.store.id},
            ),
            {"customer_id": self.customer.id},
            format="json",
        )
        self.assertEqual(store_conv_resp.status_code, status.HTTP_403_FORBIDDEN)
