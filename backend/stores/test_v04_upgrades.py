
import shutil
import tempfile
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from catalog.models import Category, Product
from interactions.models import ProductLike, StoreFollow
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)

from .models import (
    Store,
    StoreBlockedUser,
    StoreEmployee,
    StorePaymentAccount,
    VerificationDocument,
)

User = get_user_model()


class StoreV04UpgradesAPITests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=f"{self.temp_dir}/media",
            PRIVATE_MEDIA_ROOT=f"{self.temp_dir}/private_media",
        )
        self.override.enable()

        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="v04-owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            email="v04-other@example.com",
            full_name="Other User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_allowed = User.objects.create_user(
            email="v04-emp-ok@example.com",
            full_name="Allowed Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.emp_analytics = User.objects.create_user(
            email="v04-emp-no@example.com",
            full_name="Analytics Employee",
            district=self.district,
            password="StrongPassword123!",
        )
        self.follower_user = User.objects.create_user(
            email="v04-follower@example.com",
            full_name="Follower User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="v04-supervisor@example.com",
            full_name="Doc Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="v04-super@example.com",
            full_name="Super User",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="مطبخ الخير",
            username="khair_kitchen",
            district=self.district,
            latitude=Decimal("13.966700"),
            longitude=Decimal("44.183300"),
            show_on_map=True,
            status=Store.Status.APPROVED,
            is_active=True,
        )

        StoreEmployee.objects.create(
            user=self.emp_allowed,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["reply_to_conversations"],
            invited_by=self.owner,
        )
        StoreEmployee.objects.create(
            user=self.emp_analytics,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["view_analytics"],
            invited_by=self.owner,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def _auth_jwt(self, user, admin_2fa_verified=False):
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
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_store_username_validation_share_path_and_lookup(self):
        self.client.force_authenticate(user=self.owner)
        create_url = reverse("store-list-create")

        for bad_username in ("12345", "map", "my", "admin", ".bad", "a..b", "ab"):
            resp = self.client.post(
                create_url,
                {
                    "name": "متجر اختبار",
                    "username": bad_username,
                    "district_id": self.district.id,
                },
                format="json",
            )
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        phone_resp = self.client.post(
            create_url,
            {
                "name": "متجر بهاتف",
                "district_id": self.district.id,
                "whatsapp": "777000111",
            },
            format="json",
        )
        self.assertEqual(phone_resp.status_code, status.HTTP_400_BAD_REQUEST)

        dup_resp = self.client.post(
            create_url,
            {
                "name": "متجر مكرر",
                "username": "@KHAIR_KITCHEN",
                "district_id": self.district.id,
            },
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_409_CONFLICT)

        plain_resp = self.client.post(
            create_url,
            {
                "name": "متجر بلا معرف",
                "district_id": self.district.id,
            },
            format="json",
        )
        self.assertEqual(plain_resp.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(plain_resp.data["username"])
        self.assertEqual(
            plain_resp.data["share_path"],
            f"/stores/{plain_resp.data['id']}",
        )
        self.assertFalse(plain_resp.data["is_verified_store"])

        self.client.force_authenticate(user=None)
        for lookup in (
            str(self.store.id),
            "khair_kitchen",
            "@khair_kitchen",
        ):
            detail_resp = self.client.get(
                reverse("store-detail", kwargs={"store_id": lookup})
            )
            self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(detail_resp.data["id"], self.store.id)
            self.assertEqual(
                detail_resp.data["share_path"],
                "/stores/@khair_kitchen",
            )
            self.assertEqual(detail_resp.data["governorate_name"], "إب")
            self.assertEqual(detail_resp.data["district_name"], "الظهار")

    def test_store_map_coordinates_validation_and_public_map_endpoint(self):
        self.client.force_authenticate(user=self.owner)
        create_url = reverse("store-list-create")

        partial_coords = self.client.post(
            create_url,
            {
                "name": "متجر ناقص",
                "district_id": self.district.id,
                "latitude": "13.9",
            },
            format="json",
        )
        self.assertEqual(
            partial_coords.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        show_without_coords = self.client.post(
            create_url,
            {
                "name": "متجر بدون إحداثيات",
                "district_id": self.district.id,
                "show_on_map": True,
            },
            format="json",
        )
        self.assertEqual(
            show_without_coords.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        hidden_store = Store.objects.create(
            owner=self.owner,
            name="متجر مخفي عن الخريطة",
            district=self.district,
            latitude=Decimal("13.950000"),
            longitude=Decimal("44.170000"),
            show_on_map=False,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        pending_map_store = Store.objects.create(
            owner=self.owner,
            name="متجر معلق على الخريطة",
            district=self.district,
            latitude=Decimal("13.940000"),
            longitude=Decimal("44.160000"),
            show_on_map=True,
            status=Store.Status.PENDING,
            is_active=True,
        )

        self.client.force_authenticate(user=None)
        map_resp = self.client.get(reverse("store-map-list"))
        self.assertEqual(map_resp.status_code, status.HTTP_200_OK)
        returned_ids = [item["id"] for item in map_resp.data["results"]]
        self.assertEqual(returned_ids, [self.store.id])
        self.assertNotIn(hidden_store.id, returned_ids)
        self.assertNotIn(pending_map_store.id, returned_ids)
        self.assertEqual(
            set(map_resp.data["results"][0].keys()),
            {
                "id",
                "name",
                "username",
                "logo",
                "description",
                "governorate_id",
                "governorate_name",
                "district_id",
                "district_name",
                "latitude",
                "longitude",
                "share_path",
                "is_verified_store",
                "followers_count",
                "likes_count",
                "matched_product",
                "matched_products",
            },
        )
        map_res = map_resp.data["results"][0]
        self.assertEqual(map_res["governorate_id"], self.district.governorate_id)
        self.assertEqual(map_res["district_id"], self.district.id)
        self.assertEqual(map_res["followers_count"], 0)
        self.assertEqual(map_res["likes_count"], 0)
        self.assertEqual(
            self.client.get(
                f"{reverse('store-map-list')}?search=@{self.store.username}"
            ).data["count"],
            1,
        )

    def test_payment_accounts_owner_management_and_public_hiding(self):
        accounts_url = reverse(
            "store-payment-accounts",
            kwargs={"store_id": self.store.id},
        )

        # الزائر غير المسجل مرفوض (401)، وغير المالك ممنوع من الإضافة/التعديل/الحذف (403)
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(accounts_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.other_user)
        self.assertEqual(
            self.client.post(
                accounts_url,
                {
                    "provider_name": "محاولة",
                    "account_name": "اختبار",
                    "account_number": "999",
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.owner)
        add_resp = self.client.post(
            accounts_url,
            {
                "provider_name": "الكريمي",
                "account_name": "أبرار مطيع",
                "account_number": "3001234567",
            },
            format="json",
        )
        self.assertEqual(add_resp.status_code, status.HTTP_201_CREATED)
        acc_id = add_resp.data["id"]

        inactive_resp = self.client.post(
            accounts_url,
            {
                "provider_name": "حساب موقوف",
                "account_name": "أبرار مطيع",
                "account_number": "999000111",
                "is_active": False,
            },
            format="json",
        )
        self.assertEqual(inactive_resp.status_code, status.HTTP_201_CREATED)
        inactive_id = inactive_resp.data["id"]

        # العميل المسجل يقرأ الحسابات الفعالة فقط لمتجر معتمد ونشط لأغراض الدفع
        self.client.force_authenticate(user=self.other_user)
        cust_get = self.client.get(accounts_url)
        self.assertEqual(cust_get.status_code, status.HTTP_200_OK)
        self.assertEqual(cust_get.data["count"], 1)
        self.assertEqual(cust_get.data["results"][0]["id"], acc_id)

        # والمالك يرى كل الحسابات (الفعالة وغير الفعالة)
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(accounts_url).data["count"], 2)

        # تفاصيل المتجر العامة لا تسرب أرقام الحسابات أبداً
        self.client.force_authenticate(user=None)
        public_detail = self.client.get(
            reverse("store-detail", kwargs={"store_id": self.store.id})
        )
        self.assertEqual(public_detail.status_code, status.HTTP_200_OK)
        self.assertTrue(public_detail.data["has_bank_transfer"])
        self.assertEqual(
            public_detail.data["accepted_payment_methods"],
            ["cash_on_delivery", "bank_transfer"],
        )
        self.assertNotIn("payment_accounts", public_detail.data)
        self.assertNotIn("3001234567", str(public_detail.data))

        self.client.force_authenticate(user=self.owner)
        self.client.delete(
            reverse(
                "store-payment-account-detail",
                kwargs={
                    "store_id": self.store.id,
                    "account_id": inactive_id,
                },
            )
        )
        del_resp = self.client.delete(
            reverse(
                "store-payment-account-detail",
                kwargs={"store_id": self.store.id, "account_id": acc_id},
            )
        )
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(StorePaymentAccount.objects.filter(pk=acc_id).exists())

        public_after = self.client.get(
            reverse("store-detail", kwargs={"store_id": self.store.id})
        )
        self.assertFalse(public_after.data["has_bank_transfer"])
        self.assertEqual(
            public_after.data["accepted_payment_methods"],
            ["cash_on_delivery"],
        )

    def test_optional_verification_documents_limit_delete_and_verified_badge(self):
        docs_url = reverse(
            "store-verification-documents",
            kwargs={"store_id": self.store.id},
        )
        self.client.force_authenticate(user=self.owner)

        empty_resp = self.client.post(
            docs_url,
            {"document_type": "text_note"},
            format="json",
        )
        self.assertEqual(empty_resp.status_code, status.HTTP_400_BAD_REQUEST)

        social_resp = self.client.post(
            docs_url,
            {
                "document_type": "social_link",
                "external_url": "https://instagram.com/khair_kitchen",
            },
            format="json",
        )
        self.assertEqual(social_resp.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(social_resp.data["file"])

        file_missing_resp = self.client.get(
            reverse(
                "verification-document-file",
                kwargs={"document_id": social_resp.data["id"]},
            )
        )
        self.assertEqual(file_missing_resp.status_code, status.HTTP_404_NOT_FOUND)

        for idx in range(4):
            note_resp = self.client.post(
                docs_url,
                {
                    "document_type": "text_note",
                    "note": f"تفصيل توثيق {idx}",
                },
                format="json",
            )
            self.assertEqual(note_resp.status_code, status.HTTP_201_CREATED)

        limit_resp = self.client.post(
            docs_url,
            {"document_type": "text_note", "note": "السادس"},
            format="json",
        )
        self.assertEqual(limit_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # اعتماد وثيقة يمنح المتجر شارة التوثيق ويمنع حذفها
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=(
                SupervisorPermission.PermissionCode.MANAGE_VERIFICATION_DOCUMENTS
            ),
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self.client.force_authenticate(user=None)
        self._auth_jwt(self.supervisor, admin_2fa_verified=True)
        approve_resp = self.client.post(
            reverse(
                "admin-verification-document-review",
                kwargs={"document_id": social_resp.data["id"]},
            ),
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)

        self.client.credentials()
        store_detail = self.client.get(
            reverse("store-detail", kwargs={"store_id": self.store.id})
        )
        self.assertTrue(store_detail.data["is_verified_store"])

        self.client.force_authenticate(user=self.owner)
        approved_del_resp = self.client.delete(
            reverse(
                "store-verification-document-detail",
                kwargs={
                    "store_id": self.store.id,
                    "document_id": social_resp.data["id"],
                },
            )
        )
        self.assertEqual(approved_del_resp.status_code, status.HTTP_409_CONFLICT)

        pending_doc = VerificationDocument.objects.filter(
            store=self.store,
            status=VerificationDocument.Status.PENDING,
        ).first()
        pending_del_resp = self.client.delete(
            reverse(
                "store-verification-document-detail",
                kwargs={
                    "store_id": self.store.id,
                    "document_id": pending_doc.id,
                },
            )
        )
        self.assertEqual(
            pending_del_resp.status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_store_blocks_follower_removal_and_employee_leave(self):
        StoreFollow.objects.create(user=self.follower_user, store=self.store)
        StoreFollow.objects.create(user=self.other_user, store=self.store)

        blocks_url = reverse(
            "store-blocks",
            kwargs={"store_id": self.store.id},
        )

        # موظف بصلاحية view_analytics فقط يُرفض
        self.client.force_authenticate(user=self.emp_analytics)
        self.assertEqual(
            self.client.post(
                blocks_url,
                {"user_id": self.follower_user.id},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # موظف بصلاحية reply_to_conversations يحظر المتابع -> تزول متابعته تلقائياً
        self.client.force_authenticate(user=self.emp_allowed)
        block_resp = self.client.post(
            blocks_url,
            {"user_id": self.follower_user.id, "reason": "إساءة متكررة"},
            format="json",
        )
        self.assertEqual(block_resp.status_code, status.HTTP_201_CREATED)
        self.assertFalse(
            StoreFollow.objects.filter(
                store=self.store,
                user=self.follower_user,
            ).exists()
        )
        self.assertTrue(
            StoreBlockedUser.objects.filter(
                store=self.store,
                user=self.follower_user,
            ).exists()
        )

        # منع تكرار الحظر ومنع حظر المالك
        self.assertEqual(
            self.client.post(
                blocks_url,
                {"user_id": self.follower_user.id},
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )
        self.assertEqual(
            self.client.post(
                blocks_url,
                {"user_id": self.owner.id},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # إزالة متابع دون حظر
        remove_follower_url = reverse(
            "store-follower-remove",
            kwargs={"store_id": self.store.id, "user_id": self.other_user.id},
        )
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(
            self.client.delete(remove_follower_url).status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.assertFalse(
            StoreFollow.objects.filter(
                store=self.store,
                user=self.other_user,
            ).exists()
        )
        self.assertFalse(
            StoreBlockedUser.objects.filter(
                store=self.store,
                user=self.other_user,
            ).exists()
        )

        # فك الحظر
        self.assertEqual(
            self.client.delete(
                reverse(
                    "store-block-delete",
                    kwargs={
                        "store_id": self.store.id,
                        "user_id": self.follower_user.id,
                    },
                )
            ).status_code,
            status.HTTP_204_NO_CONTENT,
        )

        # استقالة/خروج الموظف النشط لنفسه
        leave_url = reverse(
            "store-employee-leave",
            kwargs={"store_id": self.store.id},
        )
        self.client.force_authenticate(user=self.emp_allowed)
        leave_resp = self.client.post(leave_url, {}, format="json")
        self.assertEqual(leave_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            leave_resp.data["employment_status"],
            StoreEmployee.EmploymentStatus.ENDED,
        )
        self.assertEqual(
            self.client.post(leave_url, {}, format="json").status_code,
            status.HTTP_409_CONFLICT,
        )

    def test_store_followers_list_permissions_and_fields(self):
        StoreFollow.objects.create(
            store=self.store,
            user=self.follower_user,
        )
        followers_url = reverse(
            "store-followers",
            kwargs={"store_id": self.store.id},
        )

        self.client.force_authenticate(user=self.other_user)
        self.assertEqual(
            self.client.get(followers_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.emp_analytics)
        self.assertEqual(
            self.client.get(followers_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.emp_allowed)
        emp_resp = self.client.get(followers_url)
        self.assertEqual(emp_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(emp_resp.data["count"], 1)
        self.assertEqual(
            emp_resp.data["results"][0]["user_id"],
            self.follower_user.id,
        )
        self.assertEqual(
            emp_resp.data["results"][0]["user_email"],
            self.follower_user.email,
        )
        self.assertEqual(
            emp_resp.data["results"][0]["user_name"],
            self.follower_user.full_name,
        )

        self.client.force_authenticate(user=self.owner)
        owner_resp = self.client.get(followers_url)
        self.assertEqual(owner_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(owner_resp.data["count"], 1)

    def test_store_list_my_detail_and_map_include_social_counts(self):
        cat = Category.objects.create(name="حرف يدوية", is_active=True)
        product = Product.objects.create(
            store=self.store,
            category=cat,
            name="سلة خزف",
            price=Decimal("40.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        StoreFollow.objects.create(store=self.store, user=self.follower_user)
        StoreFollow.objects.create(store=self.store, user=self.other_user)
        ProductLike.objects.create(product=product, user=self.follower_user)
        ProductLike.objects.create(product=product, user=self.other_user)
        ProductLike.objects.create(product=product, user=self.emp_allowed)

        # Public StoreListCreateView
        self.client.force_authenticate(user=None)
        list_res = self.client.get(reverse("store-list-create"))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        list_row = next(
            row for row in list_res.data["results"] if row["id"] == self.store.id
        )
        self.assertEqual(list_row["followers_count"], 2)
        self.assertEqual(list_row["likes_count"], 3)

        # Public StoreDetailView
        detail_res = self.client.get(
            reverse("store-detail", kwargs={"store_id": self.store.id})
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data["followers_count"], 2)
        self.assertEqual(detail_res.data["likes_count"], 3)

        # Authenticated MyStoresListView
        self.client.force_authenticate(user=self.owner)
        my_res = self.client.get(reverse("store-my-list"))
        self.assertEqual(my_res.status_code, status.HTTP_200_OK)
        my_row = next(
            row for row in my_res.data["results"] if row["id"] == self.store.id
        )
        self.assertEqual(my_row["followers_count"], 2)
        self.assertEqual(my_row["likes_count"], 3)

        # Public StoreMapListView (with show_on_map + coordinates enabled)
        self.store.latitude = Decimal("13.966700")
        self.store.longitude = Decimal("44.183300")
        self.store.show_on_map = True
        self.store.save(
            update_fields=["latitude", "longitude", "show_on_map", "updated_at"]
        )
        self.client.force_authenticate(user=None)
        map_res = self.client.get(reverse("store-map-list"))
        self.assertEqual(map_res.status_code, status.HTTP_200_OK)
        map_row = next(
            row for row in map_res.data["results"] if row["id"] == self.store.id
        )
        self.assertEqual(map_row["followers_count"], 2)
        self.assertEqual(map_row["likes_count"], 3)
        self.assertEqual(map_row["governorate_id"], self.district.governorate_id)
        self.assertEqual(map_row["district_id"], self.district.id)

    def test_employee_candidates_invite_by_identifier_and_store_activity_logs(
        self,
    ):
        from .models import StoreActivityLog

        candidate = User.objects.create_user(
            email="candidate@example.com",
            username="ali_helper",
            full_name="علي المساعد",
            district=self.district,
            password="StrongPassword123!",
        )
        dup_a = User.objects.create_user(
            email="same1@example.com",
            username="dup_user_one",
            full_name="سارة محمد",
            district=self.district,
            password="StrongPassword123!",
        )
        dup_b = User.objects.create_user(
            email="same2@example.com",
            username="dup_user_two",
            full_name="سارة محمد",
            district=self.district,
            password="StrongPassword123!",
        )

        candidates_url = reverse(
            "store-employee-candidates", kwargs={"store_id": self.store.id}
        )
        logs_url = reverse(
            "store-activity-logs", kwargs={"store_id": self.store.id}
        )
        employees_url = reverse(
            "store-employees", kwargs={"store_id": self.store.id}
        )

        # Non-owner forbidden
        self.client.force_authenticate(user=self.emp_allowed)
        self.assertEqual(
            self.client.get(candidates_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(logs_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Owner searches candidates excluding owner & active employees
        self.client.force_authenticate(user=self.owner)
        cand_res = self.client.get(f"{candidates_url}?q=@ali_helper")
        self.assertEqual(cand_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cand_res.data["count"], 1)
        self.assertEqual(cand_res.data["results"][0]["id"], candidate.id)
        self.assertEqual(
            cand_res.data["results"][0]["username"],
            "ali_helper",
        )

        # Duplicate full_name raises unambiguous validation error
        ambig_res = self.client.post(
            employees_url,
            {"identifier": "سارة محمد", "permissions": ["manage_products"]},
            format="json",
        )
        self.assertEqual(ambig_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("identifier", ambig_res.data["details"])

        # Invite via @username in identifier succeeds & includes user_username
        inv_res = self.client.post(
            employees_url,
            {"identifier": "@ali_helper", "permissions": ["manage_products"]},
            format="json",
        )
        self.assertEqual(inv_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(inv_res.data["user_id"], candidate.id)
        self.assertEqual(inv_res.data["user_username"], "ali_helper")

        # Invite via direct `username` field (without email/identifier) succeeds
        inv_username_res = self.client.post(
            employees_url,
            {"username": "@dup_user_one", "permissions": ["view_analytics"]},
            format="json",
        )
        self.assertEqual(inv_username_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(inv_username_res.data["user_id"], dup_a.id)

        # Invite via direct `user_id` field succeeds
        direct_id_user = User.objects.create_user(
            email="direct-id@example.com",
            username="direct_id_user",
            full_name="مستخدم بالمعرف",
            district=self.district,
            password="StrongPassword123!",
        )
        inv_id_res = self.client.post(
            employees_url,
            {"user_id": direct_id_user.id, "permissions": []},
            format="json",
        )
        self.assertEqual(inv_id_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(inv_id_res.data["user_id"], direct_id_user.id)

        # Update store & block user generate Arabic StoreActivityLog entries
        self.client.patch(
            reverse("store-detail", kwargs={"store_id": self.store.id}),
            {"description": "وصف متجر محدث"},
            format="json",
        )
        self.client.force_authenticate(user=self.emp_allowed)
        self.client.post(
            reverse("store-blocks", kwargs={"store_id": self.store.id}),
            {"user_id": dup_b.id},
            format="json",
        )

        self.client.force_authenticate(user=self.owner)
        logs_res = self.client.get(logs_url)
        self.assertEqual(logs_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(logs_res.data["count"], 5)

        emp_logs_res = self.client.get(f"{logs_url}?user_id={self.emp_allowed.id}")
        self.assertEqual(emp_logs_res.status_code, status.HTTP_200_OK)
        self.assertEqual(emp_logs_res.data["count"], 1)
        log_row = emp_logs_res.data["results"][0]
        self.assertEqual(log_row["action"], "block_user")
        self.assertEqual(log_row["action_label"], "حظر مستخدم عن المتجر")
        self.assertEqual(log_row["target_label"], "مستخدم محظور")
        self.assertEqual(log_row["actor_email"], self.emp_allowed.email)
        self.assertIn("حظر مستخدم عن المتجر", log_row["details_text"])
        self.assertIn(dup_b.email, log_row["details_text"])
        self.assertTrue(
            StoreActivityLog.objects.filter(
                store=self.store,
                action="invite_employee",
            ).exists()
        )