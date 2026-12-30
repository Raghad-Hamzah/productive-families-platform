from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from catalog.models import Category, Product
from locations.models import District, Governorate
from orders.models import Order, OrderItem
from promotions.models import Offer
from security.models import AdminPanelSecurity
from stores.models import Store, StoreEmployee

User = get_user_model()


class SecurityAndBusinessV05Tests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="ذمار", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="مدينة ذمار",
            is_active=True,
        )
        self.superuser = User.objects.create_superuser(
            email="sec-v05-admin@example.com",
            full_name="المدير العام",
            district=self.district,
            password="StrongPassword123!",
        )
        AdminPanelSecurity.objects.create(
            user=self.superuser,
            admin_password_hash=make_password("AdminSecret123!"),
            must_change_password=False,
        )
        self.owner = User.objects.create_user(
            email="sec-v05-owner@example.com",
            full_name="مالك المتجر",
            username="owner_v05",
            district=self.district,
            password="StrongPassword123!",
        )
        self.staff_user = User.objects.create_user(
            email="sec-v05-staff@example.com",
            full_name="موظف المتجر",
            username="staff_v05",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر ذمار",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreEmployee.objects.create(
            store=self.store,
            user=self.staff_user,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_orders"],
            invited_by=self.owner,
        )
        self.category = Category.objects.create(name="حرف", is_active=True)
        self.product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="تحفة خشبية",
            price=Decimal("100.00"),
            currency=Product.Currency.SAR,
            quantity=4,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.order = Order.objects.create(
            order_number="ORD-ADM-1",
            customer=self.staff_user,
            store=self.store,
            currency="SAR",
            total_amount=Decimal("100.00"),
            status=Order.Status.PENDING,
            delivery_address={
                "recipient_name": "موظف المتجر",
                "governorate_id": self.gov.id,
                "district_id": self.district.id,
                "address_line": "ذمار",
            },
        )
        OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_name_snapshot=self.product.name,
            unit_price=Decimal("100.00"),
            currency="SAR",
            quantity=1,
            subtotal=Decimal("100.00"),
        )

    def _auth(self, user, verified=False):
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=verified,
            admin_password_verified=verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_admin_orders_products_employees_and_user_status_endpoints(self):
        self._auth(self.superuser, verified=True)

        orders_resp = self.client.get(
            reverse("admin-order-list"),
            {
                "currency": "SAR",
                "date_from": timezone.localdate().isoformat(),
                "date_to": timezone.localdate().isoformat(),
            },
        )
        self.assertEqual(orders_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(orders_resp.data["count"], 1)
        self.assertEqual(orders_resp.data["results"][0]["order_number"], "ORD-ADM-1")
        self.assertEqual(orders_resp.data["summary"]["total_orders"], 1)
        self.assertEqual(orders_resp.data["summary"]["pending_count"], 1)

        prods_resp = self.client.get(
            reverse("admin-product-list"),
            {"search": "تحفة"},
        )
        self.assertEqual(prods_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(prods_resp.data["count"], 1)
        self.assertEqual(prods_resp.data["results"][0]["id"], self.product.id)
        self.assertEqual(prods_resp.data["results"][0]["comments_count"], 0)
        self.assertEqual(prods_resp.data["results"][0]["favorites_count"], 0)

        # عرض جميع العروض للإدارة بما فيها المسودة والمنتهية
        now = timezone.now()
        Offer.objects.create(
            product=self.product,
            title="عرض مسودة للإدارة",
            original_price=Decimal("100.00"),
            discount_price=Decimal("80.00"),
            currency="SAR",
            starts_at=now - timedelta(days=5),
            ends_at=now - timedelta(days=1),
            status=Offer.Status.DRAFT,
        )
        all_offers_resp = self.client.get(reverse("admin-offer-list"))
        self.assertEqual(all_offers_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(all_offers_resp.data["count"], 1)
        self.assertEqual(all_offers_resp.data["results"][0]["status"], Offer.Status.DRAFT)
        draft_filtered = self.client.get(
            reverse("admin-offer-list"),
            {"status": Offer.Status.DRAFT, "store_id": self.store.id},
        )
        self.assertEqual(draft_filtered.data["count"], 1)

        emps_resp = self.client.get(
            reverse("admin-store-employee-list"),
            {"search": "@staff_v05"},
        )
        self.assertEqual(emps_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(emps_resp.data["count"], 1)
        self.assertEqual(
            emps_resp.data["results"][0]["user_username"],
            "staff_v05",
        )

        users_resp = self.client.get(
            reverse("admin-user-list"),
            {"search": "@owner_v05"},
        )
        self.assertEqual(users_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(users_resp.data["count"], 1)
        self.assertEqual(users_resp.data["results"][0]["username"], "owner_v05")

        # تعطيل مستخدم من الإدارة وتسجيل AuditLog
        toggle_url = reverse(
            "admin-user-status-update",
            kwargs={"user_id": self.staff_user.id},
        )
        toggle_resp = self.client.patch(
            toggle_url,
            {"is_active": False},
            format="json",
        )
        self.assertEqual(toggle_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(toggle_resp.data["is_active"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.superuser,
                action="user_updated",
                target_type="User",
                target_id=self.staff_user.id,
            ).exists()
        )

    def test_accepted_terms_validation_offer_zero_price_and_campaign_labels(self):
        # رفض إنشاء متجر عند عدم الموافقة الصريحة على الشروط
        self._auth(self.owner)
        store_resp = self.client.post(
            reverse("store-list-create"),
            {
                "name": "متجر بدون موافقة",
                "district_id": self.district.id,
                "accepted_terms": False,
            },
            format="json",
        )
        self.assertEqual(store_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # رفض عرض بسعر خصم 0
        now = timezone.now()
        offer_resp = self.client.post(
            reverse("offer-my-list-create"),
            {
                "product_id": self.product.id,
                "title": "عرض غير صالح",
                "original_price": "100.00",
                "discount_price": "0.00",
                "currency": "SAR",
                "starts_at": (now - timedelta(hours=1)).isoformat(),
                "ends_at": (now + timedelta(days=2)).isoformat(),
                "status": Offer.Status.ACTIVE,
            },
            format="json",
        )
        self.assertEqual(offer_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # التحقق من تعريب تسمية الحملة في AuditLog إلى حملة مناسبات خاصة ومواسم
        self._auth(self.superuser, verified=True)
        AuditLog.objects.create(
            actor=self.superuser,
            action="create_seasonal_campaign",
            target_type="SeasonalCampaign",
            target_id=1,
            metadata={"name": "حملة تجريبية"},
        )
        audit_resp = self.client.get(
            reverse("admin-audit-logs"),
            {"action": "create_seasonal_campaign"},
        )
        self.assertEqual(audit_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            audit_resp.data["results"][0]["action_label"],
            "إنشاء حملة مناسبات خاصة ومواسم",
        )
        self.assertEqual(
            audit_resp.data["results"][0]["target_label"],
            "حملة مناسبات خاصة ومواسم",
        )
