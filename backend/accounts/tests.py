from django.db import IntegrityError
from django.test import TestCase

from locations.models import District, Governorate

from .models import User


class UserModelTests(TestCase):
    def setUp(self):
        governorate = Governorate.objects.create(name="إب")
        self.district = District.objects.create(
            governorate=governorate,
            name="الظهار",
        )

    def test_create_user_normalizes_email_and_full_name(self):
        user = User.objects.create_user(
            email="  TEST@EXAMPLE.COM ",
            full_name="  Abrar    Al Orhani  ",
            district=self.district,
            password="StrongPassword123!",
        )

        self.assertEqual(user.email, "test@example.com")
        self.assertEqual(user.full_name, "Abrar Al Orhani")
        self.assertTrue(user.check_password("StrongPassword123!"))
        self.assertNotEqual(user.password, "StrongPassword123!")

    def test_email_must_be_unique(self):
        User.objects.create_user(
            email="abrar@example.com",
            full_name="Abrar",
            district=self.district,
            password="StrongPassword123!",
        )

        with self.assertRaises(IntegrityError):
            User.objects.create_user(
                email="ABRAR@example.com",
                full_name="Another User",
                district=self.district,
                password="AnotherPassword123!",
            )

    def test_user_is_active_by_default(self):
        user = User.objects.create_user(
            email="active@example.com",
            full_name="Active User",
            district=self.district,
            password="StrongPassword123!",
        )

        self.assertTrue(user.is_active)
        self.assertFalse(user.is_verified)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_user_requires_email(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="",
                full_name="Abrar",
                district=self.district,
                password="StrongPassword123!",
            )

    def test_user_requires_full_name(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="missing-name@example.com",
                full_name="",
                district=self.district,
                password="StrongPassword123!",
            )

    def test_user_requires_district(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(
                email="missing-district@example.com",
                full_name="Abrar",
                district=None,
                password="StrongPassword123!",
            )