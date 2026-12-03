from django.db import IntegrityError
from django.db.models.deletion import ProtectedError
from django.test import TestCase

from accounts.models import User

from .models import District, Governorate


class GovernorateModelTests(TestCase):
    def test_name_is_normalized_when_saved(self):
        governorate = Governorate.objects.create(name="  إب   ")

        self.assertEqual(governorate.name, "إب")

    def test_governorate_name_is_unique(self):
        Governorate.objects.create(name="إب")

        with self.assertRaises(IntegrityError):
            Governorate.objects.create(name="إب")

    def test_related_governorate_cannot_be_deleted(self):
        governorate = Governorate.objects.create(name="إب")
        District.objects.create(
            governorate=governorate,
            name="الظهار",
        )

        with self.assertRaises(ProtectedError):
            governorate.delete()


class DistrictModelTests(TestCase):
    def test_same_name_is_not_allowed_inside_same_governorate(self):
        governorate = Governorate.objects.create(name="إب")
        District.objects.create(
            governorate=governorate,
            name="الظهار",
        )

        with self.assertRaises(IntegrityError):
            District.objects.create(
                governorate=governorate,
                name="الظهار",
            )

    def test_same_name_is_allowed_in_different_governorates(self):
        ibb = Governorate.objects.create(name="إب")
        sanaa = Governorate.objects.create(name="صنعاء")

        District.objects.create(
            governorate=ibb,
            name="الظهار",
        )
        District.objects.create(
            governorate=sanaa,
            name="الظهار",
        )

        self.assertEqual(District.objects.count(), 2)

    def test_name_is_normalized_when_saved(self):
        governorate = Governorate.objects.create(name="إب")
        district = District.objects.create(
            governorate=governorate,
            name="  الظهار   ",
        )

        self.assertEqual(district.name, "الظهار")

    def test_related_district_cannot_be_deleted(self):
        governorate = Governorate.objects.create(name="إب")
        district = District.objects.create(
            governorate=governorate,
            name="الظهار",
        )

        User.objects.create_user(
            email="district-owner@example.com",
            full_name="District Owner",
            district=district,
            password="StrongPass123!",
        )

        with self.assertRaises(ProtectedError):
            district.delete()