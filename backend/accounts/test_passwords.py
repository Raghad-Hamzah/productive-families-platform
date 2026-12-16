import re
from datetime import timedelta

import pyotp
from django.contrib.auth import get_user_model
from django.core import mail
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