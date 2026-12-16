import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from .models import PasswordResetOTP

OTP_TTL_MINUTES = 10
MAX_OTP_ATTEMPTS = 5


def _hash_otp_code(raw_code, purpose, email):
    payload = f"{purpose}:{email.strip().lower()}:{str(raw_code).strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def issue_email_otp(user, purpose, subject, body_intro):
    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = timezone.now() + timedelta(minutes=OTP_TTL_MINUTES)

    with transaction.atomic():
        PasswordResetOTP.objects.filter(
            user=user,
            purpose=purpose,
            is_used=False,
        ).update(is_used=True)

        otp_record = PasswordResetOTP.objects.create(
            user=user,
            purpose=purpose,
            code_hash=_hash_otp_code(raw_code, purpose, user.email),
            expires_at=expires_at,
        )

    message = (
        f"{body_intro}\n\n"
        f"رمز التحقق الخاص بك هو: {raw_code}\n"
        f"صلاحية الرمز: {OTP_TTL_MINUTES} دقائق.\n"
        "إذا لم تطلب هذا الإجراء، يرجى تجاهل هذه الرسالة."
    )
    send_mail(
        subject=subject,
        message=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )
    return otp_record


def verify_and_consume_email_otp(
    user,
    purpose,
    otp_code,
    extra_validator=None,
):
    error_field = None
    error_message = None

    with transaction.atomic():
        otp_record = (
            PasswordResetOTP.objects.select_for_update()
            .filter(user=user, purpose=purpose, is_used=False)
            .order_by("-created_at", "-id")
            .first()
        )
        if otp_record is None:
            raise ValidationError(
                {"otp_code": "رمز التحقق غير صالح أو منتهي الصلاحية."}
            )

        now = timezone.now()
        if otp_record.expires_at <= now:
            otp_record.is_used = True
            otp_record.save(update_fields=["is_used"])
            error_field = "otp_code"
            error_message = "انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد."
        elif otp_record.attempts_count >= MAX_OTP_ATTEMPTS:
            error_field = "otp_code"
            error_message = (
                "تم تجاوز الحد الأقصى لمحاولات التحقق. يرجى طلب رمز جديد."
            )
        elif otp_record.code_hash != _hash_otp_code(
            otp_code,
            purpose,
            user.email,
        ):
            otp_record.attempts_count += 1
            otp_record.save(update_fields=["attempts_count"])
            error_field = "otp_code"
            error_message = "رمز التحقق البريدي غير صحيح."
        else:
            if extra_validator is not None:
                try:
                    extra_validator()
                except ValidationError as exc:
                    otp_record.attempts_count += 1
                    otp_record.save(update_fields=["attempts_count"])
                    if hasattr(exc, "message_dict") and exc.message_dict:
                        first_key = next(iter(exc.message_dict))
                        error_field = first_key
                        error_message = exc.message_dict[first_key][0]
                    else:
                        error_field = "totp_code"
                        error_message = exc.messages[0]
            if error_message is None:
                otp_record.is_used = True
                otp_record.save(update_fields=["is_used"])

    if error_message is not None:
        raise ValidationError({error_field: error_message})