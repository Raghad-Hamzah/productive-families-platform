import re
import time
from datetime import timedelta
from unittest.mock import MagicMock, patch

import pyotp
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from locations.models import District, Governorate
from security.models import TwoFactorAuth

from .models import PasswordResetOTP

User = get_user_model()


def _extract_otp_from_outbox():
    match = re.search(r"(\d{6})", mail.outbox[-1].body)
    assert match is not None
    return match.group(1)


class AccountPasswordFlowsAPITests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.user = User.objects.create_user(
            email="reset-user@example.com",
            full_name="Reset User",
            district=self.district,
            password="InitialStrongPassword123!",
        )

    def test_password_reset_request_does_not_leak_email_existence(self):
        url = reverse("auth-password-reset-request")

        missing_resp = self.client.post(
            url,
            {"email": "nonexistent@example.com"},
            format="json",
        )
        self.assertEqual(missing_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 0)

        existing_resp = self.client.post(
            url,
            {"email": "  RESET-USER@EXAMPLE.COM  "},
            format="json",
        )
        self.assertEqual(existing_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(existing_resp.data["detail"], missing_resp.data["detail"])
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.user.email])

    def test_password_reset_confirm_validates_attempts_expiry_and_updates_password(
        self,
    ):
        req_url = reverse("auth-password-reset-request")
        confirm_url = reverse("auth-password-reset-confirm")

        self.client.post(req_url, {"email": self.user.email}, format="json")
        otp_code = _extract_otp_from_outbox()

        # كلمة مرور ضعيفة تُرفض دون استهلاك الرمز
        weak_resp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": otp_code,
                "new_password": "123",
            },
            format="json",
        )
        self.assertEqual(weak_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # تجربة رمز خطأ تُسجل المحاولة
        wrong_otp = "000000" if otp_code != "000000" else "999999"
        wrong_resp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": wrong_otp,
                "new_password": "NewStrongPassword456!",
            },
            format="json",
        )
        self.assertEqual(wrong_resp.status_code, status.HTTP_400_BAD_REQUEST)
        otp_obj = PasswordResetOTP.objects.get(user=self.user, is_used=False)
        self.assertEqual(otp_obj.attempts_count, 1)

        # تأكيد صحيح يغير كلمة المرور ويعطّل الرمز
        ok_resp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": otp_code,
                "new_password": "NewStrongPassword456!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        otp_obj.refresh_from_db()
        self.assertTrue(otp_obj.is_used)

        login_url = reverse("auth-login")
        self.assertEqual(
            self.client.post(
                login_url,
                {
                    "email": self.user.email,
                    "password": "InitialStrongPassword123!",
                },
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(
                login_url,
                {
                    "email": self.user.email,
                    "password": "NewStrongPassword456!",
                },
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        # انتهاء صلاحية الرمز يُرفض
        self.client.post(req_url, {"email": self.user.email}, format="json")
        expired_code = _extract_otp_from_outbox()
        latest_otp = PasswordResetOTP.objects.filter(
            user=self.user,
            is_used=False,
        ).first()
        latest_otp.expires_at = timezone.now() - timedelta(minutes=1)
        latest_otp.save(update_fields=["expires_at"])

        expired_resp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": expired_code,
                "new_password": "AnotherStrongPassword789!",
            },
            format="json",
        )
        self.assertEqual(expired_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_password_reset_confirm_requires_valid_totp_when_2fa_enabled(self):
        secret = pyotp.random_base32()
        TwoFactorAuth.objects.create(
            user=self.user,
            secret=secret,
            is_enabled=True,
        )

        self.client.post(
            reverse("auth-password-reset-request"),
            {"email": self.user.email},
            format="json",
        )
        otp_code = _extract_otp_from_outbox()
        confirm_url = reverse("auth-password-reset-confirm")

        missing_totp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": otp_code,
                "new_password": "StrongWith2FAPassword999!",
            },
            format="json",
        )
        self.assertEqual(missing_totp.status_code, status.HTTP_400_BAD_REQUEST)

        valid_totp = pyotp.TOTP(secret).now()
        bad_totp = "000000" if valid_totp != "000000" else "999999"
        wrong_totp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": otp_code,
                "totp_code": bad_totp,
                "new_password": "StrongWith2FAPassword999!",
            },
            format="json",
        )
        self.assertEqual(wrong_totp.status_code, status.HTTP_400_BAD_REQUEST)

        ok_resp = self.client.post(
            confirm_url,
            {
                "email": self.user.email,
                "otp_code": otp_code,
                "totp_code": valid_totp,
                "new_password": "StrongWith2FAPassword999!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("StrongWith2FAPassword999!"))

    def test_authenticated_user_change_password(self):
        url = reverse("auth-change-password")
        self.assertEqual(
            self.client.post(url, {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.client.force_authenticate(user=self.user)
        wrong_current = self.client.post(
            url,
            {
                "current_password": "WrongPassword!",
                "new_password": "NewChangedPass123!",
            },
            format="json",
        )
        self.assertEqual(wrong_current.status_code, status.HTTP_400_BAD_REQUEST)

        ok_resp = self.client.post(
            url,
            {
                "current_password": "InitialStrongPassword123!",
                "new_password": "NewChangedPass123!",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewChangedPass123!"))

    @override_settings(GOOGLE_OAUTH_CLIENT_ID="google-client-id-123")
    @patch("accounts.services.requests.get")
    def test_google_oauth_existing_and_new_user_flow(self, mock_get):
        google_url = reverse("auth-google")

        # 1) مستخدم موجود يملك البريد -> يدخل فوراً بتوكنات JWT
        existing_resp = MagicMock()
        existing_resp.status_code = 200
        existing_resp.json.return_value = {
            "aud": "google-client-id-123",
            "iss": "https://accounts.google.com",
            "exp": str(int(time.time()) + 3600),
            "email_verified": "true",
            "email": self.user.email,
            "name": "Reset User Google",
        }
        mock_get.return_value = existing_resp

        res_existing = self.client.post(
            google_url,
            {"id_token": "valid-google-token"},
            format="json",
        )
        self.assertEqual(res_existing.status_code, status.HTTP_200_OK)
        self.assertIn("access", res_existing.data)
        self.assertIn("refresh", res_existing.data)
        self.assertEqual(res_existing.data["user"]["email"], self.user.email)

        # 2) مستخدم جديد بدون district_id -> يرجع 200 requires_district
        new_resp = MagicMock()
        new_resp.status_code = 200
        new_resp.json.return_value = {
            "aud": "google-client-id-123",
            "iss": "accounts.google.com",
            "exp": str(int(time.time()) + 3600),
            "email_verified": True,
            "email": "new-google-user@example.com",
            "name": "New Google User",
        }
        mock_get.return_value = new_resp

        res_need_dist = self.client.post(
            google_url,
            {"id_token": "new-google-token"},
            format="json",
        )
        self.assertEqual(res_need_dist.status_code, status.HTTP_200_OK)
        self.assertTrue(res_need_dist.data["requires_district"])
        self.assertEqual(
            res_need_dist.data["email"],
            "new-google-user@example.com",
        )
        self.assertEqual(res_need_dist.data["full_name"], "New Google User")

        # 3) إعادة الإرسال مع district_id -> إنشاء الحساب بدون كلمة مرور مع التوكنات
        res_created = self.client.post(
            google_url,
            {
                "id_token": "new-google-token",
                "district_id": self.district.id,
            },
            format="json",
        )
        self.assertEqual(res_created.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", res_created.data)
        created_user = User.objects.get(email="new-google-user@example.com")
        self.assertTrue(created_user.is_verified)
        self.assertFalse(created_user.has_usable_password())
        self.assertFalse(res_created.data["user"]["has_usable_password"])

        # مستخدم Google الذي لا يملك كلمة مرور يمكنه تعيين كلمة مرور جديدة عبر change-password دون current_password
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {res_created.data['access']}"
        )
        set_pw = self.client.post(
            reverse("auth-change-password"),
            {"new_password": "GoogleUserNewPass!123"},
            format="json",
        )
        self.assertEqual(set_pw.status_code, status.HTTP_200_OK)
        created_user.refresh_from_db()
        self.assertTrue(created_user.has_usable_password())
        self.assertTrue(created_user.check_password("GoogleUserNewPass!123"))

        me_after = self.client.get(reverse("auth-me"))
        self.assertTrue(me_after.data["has_usable_password"])

        # التحقق من مسار تهيئة جوجل العام AllowAny
        self.client.credentials()
        with override_settings(GOOGLE_OAUTH_CLIENT_ID=""):
            cfg_off = self.client.get(reverse("auth-google-config"))
            self.assertEqual(cfg_off.status_code, status.HTTP_200_OK)
            self.assertFalse(cfg_off.data["enabled"])
            self.assertEqual(cfg_off.data["client_id"], "")

        with override_settings(GOOGLE_OAUTH_CLIENT_ID="google-client-id-123"):
            cfg_on = self.client.get(reverse("auth-google-config"))
            self.assertEqual(cfg_on.status_code, status.HTTP_200_OK)
            self.assertTrue(cfg_on.data["enabled"])
            self.assertEqual(cfg_on.data["client_id"], "google-client-id-123")

        # 4) رفض aud غير مطابق
        wrong_aud = MagicMock()
        wrong_aud.status_code = 200
        wrong_aud.json.return_value = {
            "aud": "other-client",
            "email_verified": "true",
            "email": "bad@example.com",
        }
        mock_get.return_value = wrong_aud
        self.assertEqual(
            self.client.post(
                google_url,
                {"id_token": "wrong-aud-token"},
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )