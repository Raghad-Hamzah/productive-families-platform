from datetime import timedelta
from unittest.mock import MagicMock, patch

import pyotp
import requests
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from catalog.models import Category, Product
from coordinator.models import CoordinatorSession
from interactions.models import ProductLike, ProductReport, StoreFollow
from locations.models import District, Governorate
from stores.models import Store

from .models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
    TwoFactorChallenge,
)
from .services import (
    MAX_CHALLENGE_ATTEMPTS,
    create_two_factor_challenge,
    enable_two_factor_for_user,
    setup_two_factor_for_user,
    verify_two_factor_challenge,
)


User = get_user_model()


class SecurityTestMixin:
    def create_user(self, email):
        governorate = Governorate.objects.create(
            name=f"Governorate for {email}",
        )
        district = District.objects.create(
            governorate=governorate,
            name=f"District for {email}",
        )

        return User.objects.create_user(
            email=email,
            full_name="Test User",
            district=district,
            password="StrongPassword123!",
        )


class SupervisorPermissionTests(SecurityTestMixin, TestCase):
    def test_all_nine_permission_codes_are_defined(self):
        self.assertEqual(len(SupervisorPermission.PermissionCode.choices), 9)

    def test_same_permission_cannot_be_granted_twice_to_same_user(self):
        user = self.create_user("supervisor@example.com")
        granted_by = self.create_user("grantor@example.com")

        SupervisorPermission.objects.create(
            user=user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_USERS,
            granted_by=granted_by,
        )

        with self.assertRaises(IntegrityError):
            SupervisorPermission.objects.create(
                user=user,
                permission_code=SupervisorPermission.PermissionCode.MANAGE_USERS,
                granted_by=granted_by,
            )


class TwoFactorAuthTests(SecurityTestMixin, TestCase):
    def test_secret_may_be_empty_during_setup(self):
        user = self.create_user("setup@example.com")

        two_factor = TwoFactorAuth.objects.create(user=user)

        self.assertEqual(two_factor.secret, "")
        self.assertFalse(two_factor.is_enabled)
        self.assertEqual(two_factor.method, TwoFactorAuth.Method.TOTP)

    def test_secret_is_encrypted_in_database_and_decrypted_when_loaded(self):
        user = self.create_user("encrypted@example.com")
        plaintext_secret = "JBSWY3DPEHPK3PXP"

        two_factor = TwoFactorAuth.objects.create(
            user=user,
            secret=plaintext_secret,
        )

        with connection.cursor() as cursor:
            table_name = connection.ops.quote_name(
                TwoFactorAuth._meta.db_table
            )
            cursor.execute(
                f"SELECT secret FROM {table_name} WHERE id = %s",
                [two_factor.pk],
            )
            raw_database_value = cursor.fetchone()[0]

        self.assertNotEqual(raw_database_value, plaintext_secret)

        loaded_two_factor = TwoFactorAuth.objects.get(pk=two_factor.pk)
        self.assertEqual(loaded_two_factor.secret, plaintext_secret)

    def test_one_user_can_have_only_one_two_factor_record(self):
        user = self.create_user("unique-2fa@example.com")

        TwoFactorAuth.objects.create(user=user)

        with self.assertRaises(IntegrityError):
            TwoFactorAuth.objects.create(user=user)


class TwoFactorChallengeTests(SecurityTestMixin, TestCase):
    def test_default_purpose_is_admin_panel(self):
        user = self.create_user("challenge@example.com")

        challenge = TwoFactorChallenge.objects.create(
            user=user,
            code_hash="hashed-code",
            expires_at=timezone.now() + timedelta(minutes=5),
        )

        self.assertEqual(
            challenge.purpose,
            TwoFactorChallenge.Purpose.ADMIN_PANEL,
        )
        self.assertEqual(challenge.attempts, 0)
        self.assertIsNone(challenge.verified_at)


class TwoFactorServiceTests(SecurityTestMixin, TestCase):
    def test_setup_and_enable_two_factor_flow(self):
        user = self.create_user("totp-setup@example.com")

        two_factor, uri, raw_secret = setup_two_factor_for_user(user)
        self.assertFalse(two_factor.is_enabled)
        self.assertIn("otpauth://totp/", uri)
        self.assertEqual(two_factor.secret, raw_secret)

        with self.assertRaises(ValidationError):
            enable_two_factor_for_user(user, "000000")

        user.two_factor_auth.refresh_from_db()
        self.assertFalse(user.two_factor_auth.is_enabled)

        valid_code = pyotp.TOTP(raw_secret).now()
        enabled_2fa = enable_two_factor_for_user(user, valid_code)
        self.assertTrue(enabled_2fa.is_enabled)
        self.assertIsNotNone(enabled_2fa.verified_at)

        with self.assertRaises(ValidationError):
            setup_two_factor_for_user(user)

    def test_challenge_create_verify_expiry_and_attempts(self):
        user = self.create_user("totp-challenge@example.com")

        with self.assertRaises(ValidationError):
            create_two_factor_challenge(user)

        _, _, raw_secret = setup_two_factor_for_user(user)
        enable_two_factor_for_user(user, pyotp.TOTP(raw_secret).now())

        challenge = create_two_factor_challenge(user)
        self.assertEqual(challenge.attempts, 0)
        self.assertGreater(challenge.expires_at, timezone.now())

        for attempt in range(1, MAX_CHALLENGE_ATTEMPTS + 1):
            with self.assertRaises(ValidationError):
                verify_two_factor_challenge(user, challenge.id, "000000")
            challenge.refresh_from_db()
            self.assertEqual(challenge.attempts, attempt)

        valid_code = pyotp.TOTP(raw_secret).now()
        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, challenge.id, valid_code)

        expired_challenge = create_two_factor_challenge(user)
        expired_challenge.expires_at = timezone.now() - timedelta(seconds=1)
        expired_challenge.save(update_fields=["expires_at"])
        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, expired_challenge.id, valid_code)

        fresh_challenge = create_two_factor_challenge(user)
        verified = verify_two_factor_challenge(
            user,
            fresh_challenge.id,
            valid_code,
        )
        self.assertIsNotNone(verified.verified_at)
        self.assertNotEqual(verified.code_hash, valid_code)

        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, fresh_challenge.id, valid_code)


class AdminSecurityAPITests(APITestCase):
    def setUp(self):
        self.governorate = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.governorate,
            name="الظهار",
            is_active=True,
        )
        self.customer = User.objects.create_user(
            email="customer@example.com",
            full_name="Regular Customer",
            district=self.district,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="supervisor@example.com",
            full_name="Admin Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="super@example.com",
            full_name="Main Superuser",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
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

    def test_regular_customer_cannot_access_2fa_or_permissions_endpoints(self):
        self.assertEqual(
            self.client.post(reverse("admin-2fa-setup")).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self._auth_as(self.customer)
        self.assertEqual(
            self.client.post(reverse("admin-2fa-setup")).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                reverse("admin-2fa-enable"),
                {"code": "123456"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse("admin-2fa-challenge")).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse("admin-supervisor-permissions")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_full_2fa_lifecycle_secret_protection_and_revocation(self):
        perm = SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=self.superuser,
            is_active=True,
        )
        self._auth_as(self.supervisor, admin_2fa_verified=False)

        # قبل تفعيل 2FA: المسار الإداري مرفوض
        self.assertEqual(
            self.client.get(reverse("admin-store-list")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 1) إعداد TOTP لأول مرة
        setup_resp = self.client.post(reverse("admin-2fa-setup"))
        self.assertEqual(setup_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(setup_resp.data["is_enabled"])
        secret = setup_resp.data["manual_secret"]
        self.assertIn("otpauth://totp/", setup_resp.data["provisioning_uri"])

        # 2) رمز خاطئ عند التفعيل يفشل ويسجل AuditLog بدون كشف الرمز
        bad_enable = self.client.post(
            reverse("admin-2fa-enable"),
            {"code": "000000"},
            format="json",
        )
        self.assertEqual(bad_enable.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="enable_2fa_failed",
            ).exists()
        )

        # 3) التفعيل برمز صحيح يصدر توكن إدارياً مُتحقَّقاً
        valid_code = pyotp.TOTP(secret).now()
        enable_resp = self.client.post(
            reverse("admin-2fa-enable"),
            {"code": valid_code},
            format="json",
        )
        self.assertEqual(enable_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(enable_resp.data["is_enabled"])
        self.assertTrue(enable_resp.data["admin_two_factor_verified"])
        self.assertTrue(enable_resp.data["user"]["admin_two_factor_verified"])

        # لا يُكشف السر مجدداً بعد التفعيل
        second_setup = self.client.post(reverse("admin-2fa-setup"))
        self.assertEqual(second_setup.status_code, status.HTTP_409_CONFLICT)
        self.assertNotIn("manual_secret", second_setup.data)

        # 4) محاكاة دخول جديد بتوكن غير مُتحقَّق 2FA -> تحدي ثم تحقق
        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(reverse("admin-store-list")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        challenge_resp = self.client.post(
            reverse("admin-2fa-challenge"),
            {"purpose": "admin_panel"},
            format="json",
        )
        self.assertEqual(challenge_resp.status_code, status.HTTP_201_CREATED)
        challenge_id = challenge_resp.data["challenge_id"]

        bad_verify = self.client.post(
            reverse("admin-2fa-verify"),
            {"challenge_id": challenge_id, "code": "000000"},
            format="json",
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="verify_2fa_failed",
                target_id=challenge_id,
            ).exists()
        )

        verify_resp = self.client.post(
            reverse("admin-2fa-verify"),
            {"challenge_id": challenge_id, "code": pyotp.TOTP(secret).now()},
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_resp.data["admin_two_factor_verified"])
        self.assertTrue(verify_resp.data["user"]["admin_two_factor_verified"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="verify_2fa_success",
                target_id=challenge_id,
            ).exists()
        )

        # لا يمكن إعادة استخدام التحدي نفسه
        self.assertEqual(
            self.client.post(
                reverse("admin-2fa-verify"),
                {"challenge_id": challenge_id, "code": pyotp.TOTP(secret).now()},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # التوكن الموثق بكلمة سر الإدارة يفتح المسار الإداري فوراً
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(reverse("admin-store-list")).status_code,
            status.HTTP_200_OK,
        )

        # سحب الصلاحية من المشرف يوقفه فوراً حتى مع توكن 2FA ساري المفعول
        perm.is_active = False
        perm.save(update_fields=["is_active"])
        self.assertEqual(
            self.client.get(reverse("admin-store-list")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_supervisor_permissions_require_superuser_with_2fa_and_log_audit(self):
        list_create_url = reverse("admin-supervisor-permissions")

        # المدير الرئيسي بدون 2FA مرفوض
        self._auth_as(self.superuser, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(list_create_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # مشرف يملك صلاحيات + 2FA لكنه ليس superuser مرفوض من إدارة الصلاحيات
        existing_perm = SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_USERS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(list_create_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                list_create_url,
                {
                    "email": self.customer.email,
                    "permission_code": "manage_reports",
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                reverse(
                    "admin-supervisor-permission-detail",
                    kwargs={"permission_id": existing_perm.id},
                ),
                {"is_active": False},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # المدير الرئيسي مع 2FA يدير الصلاحيات ويسجل AuditLog
        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self._auth_as(self.superuser, admin_2fa_verified=True)

        # لا تُمنح صلاحية لـ superuser
        self.assertEqual(
            self.client.post(
                list_create_url,
                {
                    "user_id": self.superuser.id,
                    "permission_code": "manage_stores",
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        grant_resp = self.client.post(
            list_create_url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_reports",
                "initial_admin_password": "InitialSupPassword!123",
            },
            format="json",
        )
        self.assertEqual(grant_resp.status_code, status.HTTP_201_CREATED)
        perm_id = grant_resp.data["id"]
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.superuser,
                action="enable_supervisor_permission",
                target_type="SupervisorPermission",
                target_id=perm_id,
            ).exists()
        )

        # تكرار الصلاحية يرجع 409
        self.assertEqual(
            self.client.post(
                list_create_url,
                {
                    "user_id": self.supervisor.id,
                    "permission_code": "manage_reports",
                },
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )

        # تعطيل الصلاحية عبر PATCH يسجل AuditLog
        patch_resp = self.client.patch(
            reverse(
                "admin-supervisor-permission-detail",
                kwargs={"permission_id": perm_id},
            ),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_resp.data["is_active"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.superuser,
                action="disable_supervisor_permission",
                target_type="SupervisorPermission",
                target_id=perm_id,
            ).exists()
        )

    @patch("stores.analytics.requests.post")
    def test_admin_platform_analytics_and_users_list_endpoints(self, mock_post):
        analytics_url = reverse("admin-analytics")
        users_url = reverse("admin-user-list")

        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.VIEW_PLATFORM_ANALYTICS,
            granted_by=self.superuser,
            is_active=True,
        )

        # Unauthenticated rejected (401)
        self.assertEqual(
            self.client.get(analytics_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get(users_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Without 2FA verified -> 403
        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(analytics_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Supervisor with 2FA can access analytics but NOT /admin/users
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(users_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Create real platform data
        cat = Category.objects.create(name="حلويات", is_active=True)
        approved_store = Store.objects.create(
            owner=self.customer,
            name="مخبز الأصالة",
            username="asala_bakery",
            district=self.customer.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        Store.objects.create(
            owner=self.supervisor,
            name="متجر معلق",
            district=self.supervisor.district,
            status=Store.Status.PENDING,
            is_active=True,
        )
        prod = Product.objects.create(
            store=approved_store,
            category=cat,
            name="كنافة",
            price="50.00",
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        ProductLike.objects.create(product=prod, user=self.supervisor)
        StoreFollow.objects.create(store=approved_store, user=self.supervisor)
        ProductReport.objects.create(
            product=prod,
            reported_by=self.supervisor,
            reason=ProductReport.Reason.OTHER,
            status=ProductReport.Status.PENDING,
        )
        ProductReport.objects.create(
            product=prod,
            reported_by=self.customer,
            reason=ProductReport.Reason.OTHER,
            status=ProductReport.Status.RESOLVED,
        )
        CoordinatorSession.objects.create(
            user=self.customer,
            title="تنسيق عيد",
            context={},
        )

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "summary": "ملخص المنصة الذكي.",
            "recommendations": [
                {
                    "recommendation": "تفعيل حملات إضافية",
                    "reason": "نمو التفاعل",
                    "priority": "medium",
                    "based_on": ["total_likes"],
                }
            ],
        }
        mock_post.return_value = mock_resp

        analytics_res = self.client.get(analytics_url)
        self.assertEqual(analytics_res.status_code, status.HTTP_200_OK)
        m = analytics_res.data["metrics"]
        self.assertEqual(m["total_stores"], 2)
        self.assertEqual(m["approved_stores"], 1)
        self.assertEqual(m["pending_stores"], 1)
        self.assertEqual(m["rejected_stores"], 0)
        self.assertEqual(m["active_products"], 1)
        self.assertEqual(m["total_likes"], 1)
        self.assertEqual(m["total_follows"], 1)
        self.assertEqual(m["total_users"], User.objects.count())
        self.assertEqual(m["open_reports"], 1)
        self.assertEqual(m["total_coordinator_sessions"], 1)
        self.assertEqual(
            set(m["users_stats"].keys()),
            {"total", "active", "owners", "customers", "supervisors"},
        )
        self.assertEqual(m["users_stats"]["total"], User.objects.count())
        self.assertEqual(m["users_stats"]["owners"], 2)
        self.assertEqual(
            m["stores_stats"],
            {
                "total": 2,
                "approved": 1,
                "pending": 1,
                "rejected": 0,
                "suspended": 0,
                "verified": 0,
            },
        )
        self.assertEqual(
            set(m["products_stats"].keys()),
            {"active", "inactive", "active_offers", "active_campaigns"},
        )
        self.assertEqual(m["products_stats"]["active"], 1)
        self.assertEqual(
            m["engagement_stats"],
            {
                "total_follows": 1,
                "total_likes": 1,
                "total_orders": 0,
                "completed_orders": 0,
                "total_coordinator_sessions": 1,
                "open_reports": 1,
            },
        )
        self.assertEqual(len(m["stores_by_governorate"]), 1)
        self.assertEqual(len(m["products_by_category"]), 1)
        self.assertEqual(m["top_stores"][0]["store_id"], approved_store.id)
        sent_ai = mock_post.call_args.kwargs["json"]
        self.assertEqual(sent_ai["total_products"], 1)
        self.assertEqual(sent_ai["coordinator_sessions_count"], 1)
        self.assertEqual(len(sent_ai["top_governorates"]), 1)
        self.assertEqual(len(sent_ai["top_categories"]), 1)
        self.assertEqual(
            analytics_res.data["insights"]["summary"],
            "ملخص المنصة الذكي.",
        )

        # Verify /api/v1/admin/analytics/metrics returns the 4 clean analytics bundles
        metrics_res = self.client.get(reverse("admin-analytics-metrics"))
        self.assertEqual(metrics_res.status_code, status.HTTP_200_OK)
        for bundle_key in (
            "overview",
            "users_analytics",
            "stores_analytics",
            "products_offers_analytics",
            "insights",
        ):
            self.assertIn(bundle_key, metrics_res.data)
        self.assertEqual(len(metrics_res.data["overview"]["monthly_growth"]), 6)
        self.assertEqual(len(metrics_res.data["overview"]["activity_heatmap"]), 7)
        self.assertEqual(
            set(metrics_res.data["users_analytics"]["account_types"].keys()),
            {"customers", "store_owners", "store_employees", "supervisors"},
        )
        self.assertEqual(
            metrics_res.data["stores_analytics"]["verified_vs_unverified"]["verified"],
            0,
        )
        self.assertEqual(
            metrics_res.data["products_offers_analytics"]["products_by_status"]["active"],
            1,
        )
        self.assertNotIn("total_order_value_sar", str(metrics_res.data))
        self.assertNotIn("total_order_value_yer", str(metrics_res.data))

        # Fallback works when analytics-service fails
        mock_post.side_effect = requests.ConnectionError("down")
        fallback_analytics = self.client.get(analytics_url)
        self.assertEqual(fallback_analytics.status_code, status.HTTP_200_OK)
        self.assertTrue(fallback_analytics.data["insights"]["summary"])
        self.assertGreater(
            len(fallback_analytics.data["insights"]["recommendations"]),
            0,
        )

        # Superuser with admin security can search /api/v1/admin/users
        self._auth_as(self.superuser, admin_2fa_verified=True)
        users_res = self.client.get(f"{users_url}?search={self.supervisor.email}")
        self.assertEqual(users_res.status_code, status.HTTP_200_OK)
        self.assertEqual(users_res.data["count"], 1)
        row = users_res.data["results"][0]
        self.assertEqual(row["id"], self.supervisor.id)
        self.assertEqual(row["email"], self.supervisor.email)
        self.assertIsNone(row["phone"])
        self.assertTrue(row["has_admin_password"])
        self.assertEqual(row["district_name"], self.supervisor.district.name)
        self.assertEqual(row["active_permissions"], ["view_platform_analytics"])

        cust_res = self.client.get(f"{users_url}?search={self.customer.email}")
        self.assertEqual(cust_res.status_code, status.HTTP_200_OK)
        self.assertFalse(cust_res.data["results"][0]["has_admin_password"])