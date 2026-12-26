from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from locations.models import District, Governorate
from security.models import SupervisorPermission, TwoFactorAuth
from stores.models import Store, StoreEmployee

from .models import User
from .tokens import issue_tokens_for_user


class UserModelTests(TestCase):
    def setUp(self):
        governorate = Governorate.objects.create(name="إب")
        self.district = District.objects.create(
            governorate=governorate,
            name="الظهار",
        )

    def test_create_user_normalizes_email_and_full_name(self):
        user = User.objects.create_user(
            email="  TEST@EXAMPLE.COM ",
            full_name="  Abrar    Al Orhani  ",
            district=self.district,
            password="StrongPassword123!",
        )

        self.assertEqual(user.email, "test@example.com")
        self.assertEqual(user.full_name, "Abrar Al Orhani")
        self.assertTrue(user.check_password("StrongPassword123!"))
        self.assertNotEqual(user.password, "StrongPassword123!")

    def test_email_must_be_unique(self):
        User.objects.create_user(
            email="abrar@example.com",
            full_name="Abrar",
            district=self.district,
            password="StrongPassword123!",
        )

        with self.assertRaises(IntegrityError):
            User.objects.create_user(
                email="ABRAR@example.com",
                full_name="Another User",
                district=self.district,
                password="AnotherPassword123!",
            )

    def test_user_is_active_by_default(self):
        user = User.objects.create_user(
            email="active@example.com",
            full_name="Active User",
            district=self.district,
            password="StrongPassword123!",
        )

        self.assertTrue(user.is_active)
        self.assertFalse(user.is_verified)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_user_requires_email(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="",
                full_name="Abrar",
                district=self.district,
                password="StrongPassword123!",
            )

    def test_user_requires_full_name(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="missing-name@example.com",
                full_name="",
                district=self.district,
                password="StrongPassword123!",
            )

    def test_user_requires_district(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="missing-district@example.com",
                full_name="Abrar",
                district=None,
                password="StrongPassword123!",
            )


class AccountsAPITests(APITestCase):
    def setUp(self):
        self.ibb = Governorate.objects.create(name="إب", is_active=True)
        self.sanaa = Governorate.objects.create(name="صنعاء", is_active=True)
        self.inactive_gov = Governorate.objects.create(
            name="تعز",
            is_active=False,
        )

        self.district_ibb = District.objects.create(
            governorate=self.ibb,
            name="الظهار",
            is_active=True,
        )
        self.district_sanaa = District.objects.create(
            governorate=self.sanaa,
            name="السبعين",
            is_active=True,
        )
        self.inactive_district = District.objects.create(
            governorate=self.ibb,
            name="يريم",
            is_active=False,
        )
        self.district_in_inactive_gov = District.objects.create(
            governorate=self.inactive_gov,
            name="القاهرة",
            is_active=True,
        )

    def test_register_creates_user_and_returns_tokens_and_session(self):
        url = reverse("auth-register")
        response = self.client.post(
            url,
            {
                "email": "  NEWUSER@EXAMPLE.COM  ",
                "full_name": "  أبرار   مطيع  ",
                "password": "StrongPassword123!",
                "district_id": self.district_ibb.id,
                "governorate_id": self.ibb.id,
            },
            format="json",
        )

        self.assertEqual(url, "/api/v1/auth/register")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        user_data = response.data["user"]
        self.assertEqual(user_data["email"], "newuser@example.com")
        self.assertEqual(user_data["full_name"], "أبرار مطيع")
        self.assertEqual(user_data["district_id"], self.district_ibb.id)
        self.assertEqual(user_data["governorate_id"], self.ibb.id)
        self.assertFalse(user_data["is_verified"])
        self.assertFalse(user_data["is_superuser"])
        self.assertEqual(user_data["owned_store_ids"], [])
        self.assertEqual(user_data["employee_stores"], [])
        self.assertEqual(user_data["admin_permissions"], [])
        self.assertFalse(user_data["has_two_factor_enabled"])
        self.assertFalse(user_data["admin_two_factor_verified"])
        self.assertNotIn("password", user_data)

    def test_register_duplicate_email_returns_409_conflict(self):
        User.objects.create_user(
            email="abrar@example.com",
            full_name="Abrar",
            district=self.district_ibb,
            password="StrongPassword123!",
        )

        response = self.client.post(
            reverse("auth-register"),
            {
                "email": "ABRAR@example.com",
                "full_name": "Another User",
                "password": "StrongPassword123!",
                "district_id": self.district_ibb.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "conflict")
        self.assertIn("details", response.data)

    def test_register_rejects_forbidden_role_or_is_merchant(self):
        response = self.client.post(
            reverse("auth-register"),
            {
                "email": "role-test@example.com",
                "full_name": "Role Test",
                "password": "StrongPassword123!",
                "district_id": self.district_ibb.id,
                "role": "merchant",
                "is_merchant": True,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "validation_error")

    def test_register_rejects_inactive_or_mismatched_district(self):
        inactive_resp = self.client.post(
            reverse("auth-register"),
            {
                "email": "inactive-dist@example.com",
                "full_name": "User",
                "password": "StrongPassword123!",
                "district_id": self.inactive_district.id,
            },
            format="json",
        )
        self.assertEqual(inactive_resp.status_code, status.HTTP_400_BAD_REQUEST)

        inactive_gov_resp = self.client.post(
            reverse("auth-register"),
            {
                "email": "inactive-gov@example.com",
                "full_name": "User",
                "password": "StrongPassword123!",
                "district_id": self.district_in_inactive_gov.id,
            },
            format="json",
        )
        self.assertEqual(
            inactive_gov_resp.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        mismatch_resp = self.client.post(
            reverse("auth-register"),
            {
                "email": "mismatch@example.com",
                "full_name": "User",
                "password": "StrongPassword123!",
                "district_id": self.district_sanaa.id,
                "governorate_id": self.ibb.id,
            },
            format="json",
        )
        self.assertEqual(mismatch_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_succeeds_and_updates_last_login(self):
        user = User.objects.create_user(
            email="login@example.com",
            full_name="Login User",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        self.assertIsNone(user.last_login)

        response = self.client.post(
            reverse("auth-login"),
            {
                "email": "  LOGIN@EXAMPLE.COM ",
                "password": "StrongPassword123!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"]["id"], user.id)
        user.refresh_from_db()
        self.assertIsNotNone(user.last_login)

    def test_login_rejects_inactive_user_and_wrong_password(self):
        User.objects.create_user(
            email="disabled@example.com",
            full_name="Disabled User",
            district=self.district_ibb,
            password="StrongPassword123!",
            is_active=False,
        )

        disabled_resp = self.client.post(
            reverse("auth-login"),
            {
                "email": "disabled@example.com",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(
            disabled_resp.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(disabled_resp.data["code"], "authentication_required")

        wrong_pass_resp = self.client.post(
            reverse("auth-login"),
            {
                "email": "disabled@example.com",
                "password": "WrongPassword!",
            },
            format="json",
        )
        self.assertEqual(
            wrong_pass_resp.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_me_requires_authentication(self):
        response = self.client.get(reverse("auth-me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.data["code"], "authentication_required")

    def test_me_returns_computed_stores_permissions_and_2fa_status(self):
        grantor = User.objects.create_user(
            email="admin@example.com",
            full_name="Main Admin",
            district=self.district_ibb,
            password="StrongPassword123!",
            is_superuser=True,
        )
        other_owner = User.objects.create_user(
            email="other-owner@example.com",
            full_name="Other Owner",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        user = User.objects.create_user(
            email="multi@example.com",
            full_name="Multi Role User",
            district=self.district_ibb,
            password="StrongPassword123!",
        )

        owned_store = Store.objects.create(
            owner=user,
            name="متجري",
            district=self.district_ibb,
            status=Store.Status.APPROVED,
        )
        active_employer_store = Store.objects.create(
            owner=other_owner,
            name="متجر العمل الفعال",
            district=self.district_sanaa,
            status=Store.Status.APPROVED,
        )
        pending_employer_store = Store.objects.create(
            owner=other_owner,
            name="متجر دعوة معلقة",
            district=self.district_sanaa,
            status=Store.Status.APPROVED,
        )

        StoreEmployee.objects.create(
            user=user,
            store=active_employer_store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products", "manage_orders"],
            invited_by=other_owner,
        )
        StoreEmployee.objects.create(
            user=user,
            store=pending_employer_store,
            employment_status=StoreEmployee.EmploymentStatus.PENDING,
            permissions=["manage_products"],
            invited_by=other_owner,
        )

        active_perm = SupervisorPermission.objects.create(
            user=user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=grantor,
            is_active=True,
        )
        SupervisorPermission.objects.create(
            user=user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_REPORTS,
            granted_by=grantor,
            is_active=False,
        )
        TwoFactorAuth.objects.create(
            user=user,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        verified_tokens = issue_tokens_for_user(user, admin_2fa_verified=True)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {verified_tokens['access']}"
        )
        response = self.client.get(reverse("auth-me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["owned_store_ids"], [owned_store.id])
        self.assertEqual(len(response.data["employee_stores"]), 1)
        self.assertEqual(
            response.data["employee_stores"][0]["store_id"],
            active_employer_store.id,
        )
        self.assertEqual(response.data["admin_permissions"], ["manage_stores"])
        self.assertTrue(response.data["has_two_factor_enabled"])
        self.assertTrue(response.data["admin_two_factor_verified"])

        # إلغاء الصلاحية يبطل حالة التحقق الإداري فوراً
        active_perm.is_active = False
        active_perm.save()
        revoked_response = self.client.get(reverse("auth-me"))
        self.assertEqual(revoked_response.data["admin_permissions"], [])
        self.assertFalse(revoked_response.data["admin_two_factor_verified"])

    def test_me_patch_updates_allowed_fields_and_rejects_forbidden(self):
        user = User.objects.create_user(
            email="profile@example.com",
            full_name="Old Name",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        tokens = issue_tokens_for_user(user)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

        patch_resp = self.client.patch(
            reverse("auth-me"),
            {
                "full_name": "  New   Name  ",
                "username": "@Abrar_Motea",
                "district_id": self.district_sanaa.id,
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["full_name"], "New Name")
        self.assertEqual(patch_resp.data["username"], "abrar_motea")
        self.assertEqual(patch_resp.data["district_id"], self.district_sanaa.id)
        self.assertEqual(patch_resp.data["governorate_id"], self.sanaa.id)

        other_user = User.objects.create_user(
            email="other-handle@example.com",
            full_name="Other User",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        other_tokens = issue_tokens_for_user(other_user)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {other_tokens['access']}"
        )
        dup_username = self.client.patch(
            reverse("auth-me"),
            {"username": "abrar_motea"},
            format="json",
        )
        self.assertEqual(dup_username.status_code, status.HTTP_409_CONFLICT)

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

        forbidden_resp = self.client.patch(
            reverse("auth-me"),
            {
                "email": "hacked@example.com",
                "is_superuser": True,
            },
            format="json",
        )
        self.assertEqual(forbidden_resp.status_code, status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        self.assertEqual(user.email, "profile@example.com")
        self.assertFalse(user.is_superuser)

    def test_refresh_token_returns_new_access_token(self):
        user = User.objects.create_user(
            email="refresh@example.com",
            full_name="Refresh User",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        tokens = issue_tokens_for_user(user)

        response = self.client.post(
            reverse("auth-refresh"),
            {"refresh": tokens["refresh"]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)