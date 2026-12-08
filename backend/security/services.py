import hashlib
import secrets
from datetime import timedelta

import pyotp
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from .models import TwoFactorAuth, TwoFactorChallenge

TOTP_ISSUER_NAME = "Productive Families Platform"
CHALLENGE_TTL_MINUTES = 5
MAX_CHALLENGE_ATTEMPTS = 5


def generate_totp_secret():
    return pyotp.random_base32()


def build_totp_provisioning_uri(user, secret):
    return pyotp.TOTP(secret).provisioning_uri(
        name=user.email,
        issuer_name=TOTP_ISSUER_NAME,
    )


def hash_challenge_code(raw_value):
    return hashlib.sha256(str(raw_value).encode("utf-8")).hexdigest()


def verify_totp_code(secret, code):
    if not secret or not code:
        return False
    cleaned_code = str(code).strip()
    if not cleaned_code.isdigit() or len(cleaned_code) != 6:
        return False
    return pyotp.TOTP(secret).verify(cleaned_code, valid_window=1)


@transaction.atomic
def setup_two_factor_for_user(user):
    two_factor = (
        TwoFactorAuth.objects.select_for_update().filter(user=user).first()
    )

    if two_factor is not None and two_factor.is_enabled:
        raise ValidationError("المصادقة الثنائية مفعّلة مسبقاً لهذا الحساب.")

    raw_secret = generate_totp_secret()
    if two_factor is None:
        two_factor = TwoFactorAuth.objects.create(
            user=user,
            method=TwoFactorAuth.Method.TOTP,
            secret=raw_secret,
            is_enabled=False,
        )
    else:
        two_factor.method = TwoFactorAuth.Method.TOTP
        two_factor.secret = raw_secret
        two_factor.is_enabled = False
        two_factor.verified_at = None
        two_factor.save()

    provisioning_uri = build_totp_provisioning_uri(user, raw_secret)
    return two_factor, provisioning_uri, raw_secret


@transaction.atomic
def enable_two_factor_for_user(user, code):
    two_factor = (
        TwoFactorAuth.objects.select_for_update().filter(user=user).first()
    )

    if two_factor is None or not two_factor.secret:
        raise ValidationError("يجب بدء إعداد المصادقة الثنائية أولاً.")

    if two_factor.is_enabled:
        raise ValidationError("المصادقة الثنائية مفعّلة مسبقاً.")

    if not verify_totp_code(two_factor.secret, code):
        raise ValidationError("رمز التحقق الثنائي غير صحيح.")

    two_factor.is_enabled = True
    two_factor.verified_at = timezone.now()
    two_factor.save(update_fields=["is_enabled", "verified_at", "updated_at"])
    return two_factor


def create_two_factor_challenge(
    user,
    purpose=TwoFactorChallenge.Purpose.ADMIN_PANEL,
):
    if not TwoFactorAuth.objects.filter(user=user, is_enabled=True).exists():
        raise ValidationError("يجب تفعيل المصادقة الثنائية للحساب أولاً.")

    now = timezone.now()
    nonce = secrets.token_hex(16)
    return TwoFactorChallenge.objects.create(
        user=user,
        purpose=purpose,
        code_hash=hash_challenge_code(nonce),
        expires_at=now + timedelta(minutes=CHALLENGE_TTL_MINUTES),
        attempts=0,
    )


def verify_two_factor_challenge(user, challenge_id, code):
    error_message = None

    with transaction.atomic():
        challenge = (
            TwoFactorChallenge.objects.select_for_update()
            .filter(pk=challenge_id, user=user)
            .first()
        )
        if challenge is None:
            raise ValidationError("طلب التحقق غير موجود.")

        if challenge.verified_at is not None:
            raise ValidationError("تم استخدام طلب التحقق هذا مسبقاً.")

        now = timezone.now()
        if challenge.expires_at <= now:
            raise ValidationError(
                "انتهت صلاحية طلب التحقق. يرجى إنشاء طلب جديد."
            )

        if challenge.attempts >= MAX_CHALLENGE_ATTEMPTS:
            raise ValidationError(
                "تم تجاوز الحد الأقصى لمحاولات التحقق. يرجى إنشاء طلب جديد."
            )

        two_factor = TwoFactorAuth.objects.filter(
            user=user,
            is_enabled=True,
        ).first()
        if two_factor is None or not two_factor.secret:
            raise ValidationError("المصادقة الثنائية غير مفعّلة لهذا الحساب.")

        if not verify_totp_code(two_factor.secret, code):
            challenge.attempts += 1
            challenge.save(update_fields=["attempts"])
            error_message = "رمز التحقق الثنائي غير صحيح."
        else:
            challenge.code_hash = hash_challenge_code(
                f"{challenge.pk}:{str(code).strip()}"
            )
            challenge.verified_at = now
            challenge.save(update_fields=["code_hash", "verified_at"])

    if error_message is not None:
        raise ValidationError(error_message)

    return challenge