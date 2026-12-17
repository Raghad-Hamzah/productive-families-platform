import re

import pyotp
from django.contrib.auth import get_user_model
from django.core import mail
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from locations.models import District, Governorate
from notifications.models import Notification

from .models import AdminPanelSecurity, SupervisorPermission, TwoFactorAuth

User = get_user_model()


class AdminPanelPasswordAndPromotionTests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.superuser = User.objects.create_user(
            email="adm-super@example.com",
            full_name="Super Admin",
            district=self.district,
            password="SuperAccountPassword123!",
            is_superuser=True,
        )
        self.supervisor = User.objects.create_user(
            email="adm-sup@example.com",
            full_name="Supervisor User",
            district=self.district,
            password="SupervisorLoginPassword123!",
        )
        self.normal_user = User.objects.create_user(
            email="adm-normal@example.com",
            full_name="Normal User",
            district=self.district,
            password="NormalUserPassword123!",
        )

        self.super_secret = pyotp.random_base32()
        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret=self.super_secret,
            is_enabled=True,
        )

    def _auth_jwt(
        self,
        user,
        admin_2fa_verified=False,
        admin_password_verified=False,
    ):
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa_verified,
            admin_password_verified=admin_password_verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_promoting_supervisor_rejects_passwords_and_sends_email_and_notification(
        self,
    ):
        self._auth_jwt(self.superuser, admin_2fa_verified=True)
        url = reverse("admin-supervisor-permissions")

        # مبدأ Zero-Knowledge: يمنع تمرير كلمة سر من المدير للمشرف
        rejected_resp = self.client.post(
            url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_stores",
                "admin_password": "ShouldBeRejected123!",
            },
            format="json",
        )
        self.assertEqual(rejected_resp.status_code, status.HTTP_400_BAD_REQUEST)

        resp = self.client.post(
            url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_stores",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.supervisor.email])
        self.assertIn("/api/v1/admin/2fa/setup", mail.outbox[0].body)
        self.assertIn("/api/v1/admin/password/setup", mail.outbox[0].body)

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.supervisor,
                notification_type=Notification.NotificationType.ADMIN_NOTICE,
                related_object_type="SupervisorPermission",
            ).exists()
        )

    def test_admin_password_setup_verify_change_and_reset_flow(self):
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=self.superuser,
            is_active=True,
        )
        sup_secret = pyotp.random_base32()
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret=sup_secret,
            is_enabled=True,
        )

        status_url = reverse("admin-password-status")
        setup_url = reverse("admin-password-setup")
        verify_url = reverse("admin-password-verify")
        change_url = reverse("admin-password-change")
        reset_req_url = reverse("admin-password-reset-request")
        reset_url = reverse("admin-password-reset")

        # المستخدم العادي والمشرف بدون 2FA يُرفضان بـ 403
        self._auth_jwt(self.normal_user, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(status_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_jwt(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(status_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # بعد اجتياز 2FA: status يرجع has_admin_password=False
        self._auth_jwt(self.supervisor, admin_2fa_verified=True)
        st1 = self.client.get(status_url)
        self.assertEqual(st1.status_code, status.HTTP_200_OK)
        self.assertFalse(st1.data["has_admin_password"])
        self.assertFalse(st1.data["admin_password_verified"])

        # /auth/me يعكس has_admin_access=True وhas_admin_password=False
        me1 = self.client.get(reverse("auth-me"))
        self.assertTrue(me1.data["has_admin_access"])
        self.assertFalse(me1.data["has_admin_password"])
        self.assertFalse(me1.data["admin_password_verified"])

        # رفض استخدام نفس كلمة مرور الحساب العادي
        same_as_login = self.client.post(
            setup_url,
            {"admin_password": "SupervisorLoginPassword123!"},
            format="json",
        )
        self.assertEqual(same_as_login.status_code, status.HTTP_400_BAD_REQUEST)

        # إنشاء كلمة سر الإدارة المستقلة لأول مرة
        setup_resp = self.client.post(
            setup_url,
            {"admin_password": "AdminPanelIndependent!777"},
            format="json",
        )
        self.assertEqual(setup_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(setup_resp.data["has_admin_password"])
        self.assertTrue(setup_resp.data["admin_password_verified"])
        self.assertTrue(setup_resp.data["user"]["has_admin_password"])
        self.assertTrue(setup_resp.data["user"]["admin_password_verified"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="setup_admin_password",
            ).exists()
        )

        # منع استدعاء setup مرة ثانية
        dup_setup = self.client.post(
            setup_url,
            {"admin_password": "AdminPanelAnother!888"},
            format="json",
        )
        self.assertEqual(dup_setup.status_code, status.HTTP_409_CONFLICT)

        # التحقق من كلمة سر الإدارة: رفض الخطأ ثم نجاح الصحيح
        bad_verify = self.client.post(
            verify_url,
            {"admin_password": "WrongAdminPassword!"},
            format="json",
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="verify_admin_password_failed",
            ).exists()
        )

        good_verify = self.client.post(
            verify_url,
            {"admin_password": "AdminPanelIndependent!777"},
            format="json",
        )
        self.assertEqual(good_verify.status_code, status.HTTP_200_OK)
        self.assertTrue(good_verify.data["admin_password_verified"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="verify_admin_password_success",
            ).exists()
        )

        # تغيير كلمة سر الإدارة دون التأثير على كلمة سر الدخول العادية
        change_resp = self.client.post(
            change_url,
            {
                "current_admin_password": "AdminPanelIndependent!777",
                "new_admin_password": "ChangedAdminPanel!999",
            },
            format="json",
        )
        self.assertEqual(change_resp.status_code, status.HTTP_200_OK)
        self.supervisor.refresh_from_db()
        self.assertTrue(
            self.supervisor.check_password("SupervisorLoginPassword123!")
        )
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="change_admin_password",
            ).exists()
        )

        # نسيان كلمة سر الإدارة -> طلب OTP + إدخال TOTP + OTP
        mail.outbox.clear()
        req_reset = self.client.post(reset_req_url, {}, format="json")
        self.assertEqual(req_reset.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        admin_otp = re.search(r"(\d{6})", mail.outbox[0].body).group(1)

        valid_totp = pyotp.TOTP(sup_secret).now()
        reset_resp = self.client.post(
            reset_url,
            {
                "otp_code": admin_otp,
                "totp_code": valid_totp,
                "new_admin_password": "ResetAdminPanel!555",
            },
            format="json",
        )
        self.assertEqual(reset_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(reset_resp.data["admin_password_verified"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="reset_admin_password",
            ).exists()
        )

        # التحقق بالكلمة الجديدة ينجح والقديمة يفشل
        self.assertEqual(
            self.client.post(
                verify_url,
                {"admin_password": "ResetAdminPanel!555"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(
                verify_url,
                {"admin_password": "ChangedAdminPanel!999"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertTrue(
            AdminPanelSecurity.objects.filter(user=self.supervisor).exists()
        )