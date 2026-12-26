import re

import pyotp
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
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
        if admin_password_verified:
            AdminPanelSecurity.objects.get_or_create(
                user=user,
                defaults={
                    "admin_password_hash": make_password("TestAdminPass!999")
                },
            )
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa_verified,
            admin_password_verified=admin_password_verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_promoting_supervisor_requires_initial_admin_password_first_time_and_sets_must_change(
        self,
    ):
        self._auth_jwt(self.superuser, admin_password_verified=True)
        url = reverse("admin-supervisor-permissions")

        # يمنع تمرير كلمة سر بحقل admin_password المحظور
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

        # الترقية الأولى بدون initial_admin_password تُرفض
        missing_init = self.client.post(
            url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_stores",
            },
            format="json",
        )
        self.assertEqual(missing_init.status_code, status.HTTP_400_BAD_REQUEST)

        # الترقية الأولى مع initial_admin_password تنشئ AdminPanelSecurity مع must_change_password=True
        resp = self.client.post(
            url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_stores",
                "initial_admin_password": "InitialSupAdmin!777",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        sec = AdminPanelSecurity.objects.get(user=self.supervisor)
        self.assertTrue(sec.must_change_password)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.supervisor.email])

        # الترقية الثانية لنفس المشرف لا تتطلب إعادة إرسال initial_admin_password
        second_resp = self.client.post(
            url,
            {
                "email": self.supervisor.email,
                "permission_code": "manage_products",
            },
            format="json",
        )
        self.assertEqual(second_resp.status_code, status.HTTP_201_CREATED)

        # /api/v1/admin/users يظهر has_admin_password=True للمشرف المرقّى
        users_resp = self.client.get(
            f"{reverse('admin-user-list')}?search={self.supervisor.email}"
        )
        self.assertEqual(users_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(users_resp.data["results"][0]["has_admin_password"])

        # المشرف يدخل مباشرة بكلمة السر المبدئية دون اشتراط 2FA مسبقاً
        self._auth_jwt(self.supervisor, admin_2fa_verified=False)
        verify_resp = self.client.post(
            reverse("admin-password-verify"),
            {"admin_password": "InitialSupAdmin!777"},
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_resp.data["admin_password_verified"])
        self.assertTrue(verify_resp.data["must_change_admin_password"])
        self.assertFalse(verify_resp.data["user"]["admin_two_factor_verified"])
        self.assertTrue(verify_resp.data["user"]["admin_password_verified"])
        self.assertTrue(verify_resp.data["user"]["must_change_admin_password"])

        # تغيير كلمة المرور يصفر must_change_password ويصدر توكنات جديدة
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {verify_resp.data['access']}"
        )
        change_resp = self.client.post(
            reverse("admin-password-change"),
            {
                "current_admin_password": "InitialSupAdmin!777",
                "new_admin_password": "NewPersonalAdmin!888",
            },
            format="json",
        )
        self.assertEqual(change_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(change_resp.data["must_change_admin_password"])
        self.assertFalse(change_resp.data["user"]["must_change_admin_password"])
        self.assertTrue(change_resp.data["admin_password_verified"])

        sec.refresh_from_db()
        self.assertFalse(sec.must_change_password)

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

        status_url = reverse("admin-password-status")
        setup_url = reverse("admin-password-setup")
        verify_url = reverse("admin-password-verify")
        change_url = reverse("admin-password-change")
        reset_req_url = reverse("admin-password-reset-request")
        reset_url = reverse("admin-password-reset")

        # المستخدم العادي يُرفض بـ 403
        self._auth_jwt(self.normal_user, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(status_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # المشرف بدون 2FA مسبقاً يستطيع فحص status وإعداد كلمة سر الإدارة
        self._auth_jwt(self.supervisor, admin_2fa_verified=False)
        st1 = self.client.get(status_url)
        self.assertEqual(st1.status_code, status.HTTP_200_OK)
        self.assertFalse(st1.data["has_admin_password"])
        self.assertFalse(st1.data["admin_password_verified"])
        self.assertFalse(st1.data["must_change_admin_password"])

        # /auth/me يعكس has_admin_access=True وhas_admin_password=False
        me1 = self.client.get(reverse("auth-me"))
        self.assertTrue(me1.data["has_admin_access"])
        self.assertFalse(me1.data["has_admin_password"])
        self.assertFalse(me1.data["admin_password_verified"])
        self.assertFalse(me1.data["must_change_admin_password"])

        # رفض استخدام نفس كلمة مرور الحساب العادي
        same_as_login = self.client.post(
            setup_url,
            {"admin_password": "SupervisorLoginPassword123!"},
            format="json",
        )
        self.assertEqual(same_as_login.status_code, status.HTTP_400_BAD_REQUEST)

        # إنشاء كلمة سر الإدارة المستقلة لأول مرة بدون 2FA
        setup_resp = self.client.post(
            setup_url,
            {"admin_password": "AdminPanelIndependent!777"},
            format="json",
        )
        self.assertEqual(setup_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(setup_resp.data["has_admin_password"])
        self.assertTrue(setup_resp.data["admin_password_verified"])
        self.assertFalse(setup_resp.data["must_change_admin_password"])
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
        self.assertFalse(good_verify.data["must_change_admin_password"])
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
        self.assertTrue(change_resp.data["admin_password_verified"])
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

        # 1) استعادة كلمة سر الإدارة عندما لا يكون 2FA مفعلاً بعد (باستخدام OTP + account_password)
        self._auth_jwt(self.supervisor, admin_password_verified=False)
        mail.outbox.clear()
        req_no_2fa = self.client.post(reset_req_url, {}, format="json")
        self.assertEqual(req_no_2fa.status_code, status.HTTP_200_OK)
        self.assertFalse(req_no_2fa.data["has_two_factor_enabled"])
        otp_no_2fa = re.search(r"(\d{6})", mail.outbox[0].body).group(1)

        reset_no_2fa = self.client.post(
            reset_url,
            {
                "otp_code": otp_no_2fa,
                "account_password": "SupervisorLoginPassword123!",
                "new_admin_password": "RecoveredNo2FA!444",
            },
            format="json",
        )
        self.assertEqual(reset_no_2fa.status_code, status.HTTP_200_OK)
        self.assertTrue(reset_no_2fa.data["admin_password_verified"])

        # 2) تفعيل 2FA -> استعادة كلمة سر الإدارة تفرض TOTP + OTP البريدي
        sup_secret = pyotp.random_base32()
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret=sup_secret,
            is_enabled=True,
        )
        mail.outbox.clear()
        req_reset = self.client.post(reset_req_url, {}, format="json")
        self.assertEqual(req_reset.status_code, status.HTTP_200_OK)
        self.assertTrue(req_reset.data["has_two_factor_enabled"])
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
                {"admin_password": "RecoveredNo2FA!444"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertTrue(
            AdminPanelSecurity.objects.filter(user=self.supervisor).exists()
        )