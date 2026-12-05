
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _fernet():
    return Fernet(settings.TOTP_ENCRYPTION_KEY.encode("utf-8"))


def encrypt_totp_secret(value: str) -> str:
    if not value:
        raise ValueError("TOTP secret cannot be empty.")

    encrypted_value = _fernet().encrypt(value.encode("utf-8"))
    return encrypted_value.decode("utf-8")


def decrypt_totp_secret(value: str) -> str:
    if not value:
        raise ValueError("Encrypted TOTP secret cannot be empty.")

    try:
        decrypted_value = _fernet().decrypt(value.encode("utf-8"))
    except InvalidToken as exc:
        raise ValueError("Invalid encrypted TOTP secret.") from exc

    return decrypted_value.decode("utf-8")