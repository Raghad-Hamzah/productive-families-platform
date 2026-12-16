from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.validators import MinValueValidator
from django.db import models

from locations.models import District


class UserManager(BaseUserManager):
    def create_user(self, email, full_name, district, password=None, **extra_fields):
        if not email:
            raise ValueError("Email is required.")

        if not full_name:
            raise ValueError("Full name is required.")

        if district is None:
            raise ValueError("District is required.")

        email = self.normalize_email(email).strip().lower()
        full_name = " ".join(full_name.split())

        user = self.model(
            email=email,
            full_name=full_name,
            district=district,
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, full_name, district, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_verified", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")

        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(
            email=email,
            full_name=full_name,
            district=district,
            password=password,
            **extra_fields,
        )


class User(AbstractBaseUser, PermissionsMixin):
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=255)
    district = models.ForeignKey(
        District,
        on_delete=models.PROTECT,
        related_name="users",
    )
    is_active = models.BooleanField(default=True)
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    is_staff = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name", "district"]

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "User"
        verbose_name_plural = "Users"

    def __str__(self):
        return self.email

    def clean(self):
        super().clean()
        self.email = self.email.strip().lower()
        self.full_name = " ".join(self.full_name.split())

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        self.full_name = " ".join(self.full_name.split())
        super().save(*args, **kwargs)


class PasswordResetOTP(models.Model):
    class Purpose(models.TextChoices):
        ACCOUNT_RESET = "account_reset", "Account reset"
        ADMIN_RESET = "admin_reset", "Admin reset"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_otps",
    )
    purpose = models.CharField(
        max_length=30,
        choices=Purpose.choices,
        default=Purpose.ACCOUNT_RESET,
    )
    code_hash = models.CharField(max_length=128)
    is_used = models.BooleanField(default=False)
    attempts_count = models.PositiveIntegerField(
        default=0,
        validators=[MinValueValidator(0)],
    )
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Password reset OTP"
        verbose_name_plural = "Password reset OTPs"

    def __str__(self):
        return f"OTP ({self.purpose}) for {self.user.email}"