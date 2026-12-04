from django.db import models

from .crypto import decrypt_totp_secret, encrypt_totp_secret


class EncryptedTextField(models.TextField):
    description = "Text field whose database value is encrypted."

    def get_prep_value(self, value):
        if value in (None, ""):
            return value

        # إذا كانت القيمة مشفرة مسبقًا، نعيدها كما هي.
        # إذا لم تكن مشفرة، يتم تشفيرها قبل حفظها في قاعدة البيانات.
        try:
            decrypt_totp_secret(value)
        except Exception:
            return encrypt_totp_secret(value)
        else:
            return value

    def from_db_value(self, value, expression, connection):
        if value in (None, ""):
            return value

        return decrypt_totp_secret(value)

    def to_python(self, value):
        if value in (None, ""):
            return value

        return value