from datetime import timedelta

import pyotp
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection
from django.test import TestCase
from django.utils import timezone

from locations.models import District, Governorate

from .models import (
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

        # بعد استنفاد المحاولات يُرفض حتى الرمز الصحيح
        valid_code = pyotp.TOTP(raw_secret).now()
        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, challenge.id, valid_code)

        # التحدي المنتهي يُرفض
        expired_challenge = create_two_factor_challenge(user)
        expired_challenge.expires_at = timezone.now() - timedelta(seconds=1)
        expired_challenge.save(update_fields=["expires_at"])
        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, expired_challenge.id, valid_code)

        # التحدي الصحيح ينجح ولا يُعاد استخدامه
        fresh_challenge = create_two_factor_challenge(user)
        verified = verify_two_factor_challenge(user, fresh_challenge.id, valid_code)
        self.assertIsNotNone(verified.verified_at)
        self.assertNotEqual(verified.code_hash, valid_code)

        with self.assertRaises(ValidationError):
            verify_two_factor_challenge(user, fresh_challenge.id, valid_code)