from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from locations.models import District, Governorate
from stores.models import Store

User = get_user_model()


class AccountsV05ProfileTests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="تعز", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="القاهرة",
            is_active=True,
        )

    def test_register_optional_username_and_public_profile(self):
        reg_url = reverse("auth-register")
        resp = self.client.post(
            reg_url,
            {
                "email": "abrar.user@example.com",
                "full_name": "أبرار مطيع",
                "username": "@Abrar_Dev",
                "password": "StrongPassword123!",
                "district_id": self.district.id,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["user"]["username"], "abrar_dev")
        user_id = resp.data["user"]["id"]

        # تكرار نفس اسم المستخدم يعيد 409 Conflict
        dup_resp = self.client.post(
            reg_url,
            {
                "email": "other@example.com",
                "full_name": "مستخدم آخر",
                "username": "abrar_dev",
                "password": "StrongPassword123!",
                "district_id": self.district.id,
            },
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_409_CONFLICT)

        # عرض الملف الشخصي العام بالمعرّف وبـ @username دون أي بيانات حساسة
        by_id = self.client.get(
            reverse("public-user-profile", kwargs={"identifier": str(user_id)})
        )
        self.assertEqual(by_id.status_code, status.HTTP_200_OK)
        self.assertEqual(by_id.data["full_name"], "أبرار مطيع")
        self.assertEqual(by_id.data["username"], "abrar_dev")
        self.assertEqual(by_id.data["account_role"], "customer")
        self.assertNotIn("email", by_id.data)

        # إنشاء متجر لهذا المستخدم يحدّث دوره الظاهر إلى تاجر
        user_obj = User.objects.get(pk=user_id)
        Store.objects.create(
            owner=user_obj,
            name="متجر أبرار",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        by_username = self.client.get(
            reverse("public-user-profile", kwargs={"identifier": "@abrar_dev"})
        )
        self.assertEqual(by_username.status_code, status.HTTP_200_OK)
        self.assertEqual(by_username.data["account_role"], "merchant")
        self.assertEqual(by_username.data["role_badge"], "تاجر")

        not_found = self.client.get(
            reverse("public-user-profile", kwargs={"identifier": "@nonexistent_u"})
        )
        self.assertEqual(not_found.status_code, status.HTTP_404_NOT_FOUND)
