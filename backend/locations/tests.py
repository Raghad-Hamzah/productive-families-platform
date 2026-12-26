from django.contrib.auth.hashers import make_password
from django.db import IntegrityError
from django.db.models.deletion import ProtectedError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from security.models import AdminPanelSecurity, SupervisorPermission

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


class LocationsAPITests(APITestCase):
    def setUp(self):
        self.ibb = Governorate.objects.create(name="إب", is_active=True)
        self.sanaa = Governorate.objects.create(name="صنعاء", is_active=True)
        self.inactive_gov = Governorate.objects.create(
            name="تعز",
            is_active=False,
        )

        self.ibb_active_1 = District.objects.create(
            governorate=self.ibb,
            name="الظهار",
            is_active=True,
        )
        self.ibb_active_2 = District.objects.create(
            governorate=self.ibb,
            name="المشنة",
            is_active=True,
        )
        self.ibb_inactive = District.objects.create(
            governorate=self.ibb,
            name="يريم",
            is_active=False,
        )
        self.sanaa_active = District.objects.create(
            governorate=self.sanaa,
            name="السبعين",
            is_active=True,
        )

    def test_list_active_governorates_is_public_and_paginated(self):
        url = reverse("governorate-list")
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(url, "/api/v1/governorates")
        self.assertEqual(
            set(response.data.keys()),
            {"count", "next", "previous", "results"},
        )
        self.assertEqual(response.data["count"], 2)
        returned_ids = {item["id"] for item in response.data["results"]}
        self.assertEqual(returned_ids, {self.ibb.id, self.sanaa.id})

    def test_list_active_districts_for_governorate(self):
        url = reverse(
            "governorate-district-list",
            kwargs={"governorate_id": self.ibb.id},
        )
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(url, f"/api/v1/governorates/{self.ibb.id}/districts")
        self.assertEqual(response.data["count"], 2)
        returned_ids = {item["id"] for item in response.data["results"]}
        self.assertEqual(
            returned_ids,
            {self.ibb_active_1.id, self.ibb_active_2.id},
        )
        self.assertTrue(
            all(
                item["governorate_id"] == self.ibb.id
                for item in response.data["results"]
            )
        )

    def test_inactive_or_missing_governorate_returns_404(self):
        inactive_url = reverse(
            "governorate-district-list",
            kwargs={"governorate_id": self.inactive_gov.id},
        )
        missing_url = reverse(
            "governorate-district-list",
            kwargs={"governorate_id": 999999},
        )

        self.assertEqual(
            self.client.get(inactive_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(missing_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_schema_and_swagger_docs_are_accessible(self):
        self.assertEqual(
            self.client.get(reverse("schema")).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(reverse("swagger-ui")).status_code,
            status.HTTP_200_OK,
        )


class AdminLocationsAPITests(APITestCase):
    def setUp(self):
        self.ibb = Governorate.objects.create(name="إب", is_active=True)
        self.taiz = Governorate.objects.create(name="تعز", is_active=False)
        self.d_ibb = District.objects.create(
            governorate=self.ibb,
            name="الظهار",
            is_active=True,
        )
        self.d_taiz = District.objects.create(
            governorate=self.taiz,
            name="القاهرة",
            is_active=False,
        )
        self.customer = User.objects.create_user(
            email="loc-cust@example.com",
            full_name="Customer",
            district=self.d_ibb,
            password="StrongPassword123!",
        )
        self.supervisor = User.objects.create_user(
            email="loc-sup@example.com",
            full_name="Stores Supervisor",
            district=self.d_ibb,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="loc-super@example.com",
            full_name="Super Admin",
            district=self.d_ibb,
            password="StrongPassword123!",
            is_superuser=True,
        )
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=self.superuser,
            is_active=True,
        )
        AdminPanelSecurity.objects.create(
            user=self.supervisor,
            admin_password_hash=make_password("SupAdminPanel!999"),
        )

    def _auth_admin(self, user, verified=True):
        tokens = issue_tokens_for_user(
            user,
            admin_password_verified=verified,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_admin_governorates_and_districts_crud_permissions_and_duplicates(self):
        gov_url = reverse("admin-governorate-list-create")
        dist_url = reverse("admin-district-list-create")

        # غير المخوّل أو غير الموثق إدارياً يُرفض
        self._auth_admin(self.customer, verified=True)
        self.assertEqual(
            self.client.get(gov_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self._auth_admin(self.supervisor, verified=False)
        self.assertEqual(
            self.client.get(gov_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_admin(self.supervisor, verified=True)
        # الإدارة ترى الكل بما في ذلك غير الفعالة
        list_gov = self.client.get(gov_url)
        self.assertEqual(list_gov.status_code, status.HTTP_200_OK)
        self.assertEqual(list_gov.data["count"], 2)

        # إضافة محافظة ومنع التكرار
        create_gov = self.client.post(
            gov_url,
            {"name": "صنعاء", "is_active": True},
            format="json",
        )
        self.assertEqual(create_gov.status_code, status.HTTP_201_CREATED)
        sanaa_id = create_gov.data["id"]

        dup_gov = self.client.post(
            gov_url,
            {"name": "  صنعاء  "},
            format="json",
        )
        self.assertEqual(dup_gov.status_code, status.HTTP_409_CONFLICT)

        # تعديل محافظة
        patch_gov = self.client.patch(
            reverse(
                "admin-governorate-update",
                kwargs={"governorate_id": self.taiz.id},
            ),
            {"is_active": True},
            format="json",
        )
        self.assertEqual(patch_gov.status_code, status.HTTP_200_OK)
        self.assertTrue(patch_gov.data["is_active"])

        # فلترة المديريات بالمحافظة وإضافة مديرية ومنع التكرار داخل نفس المحافظة
        dist_filtered = self.client.get(
            dist_url,
            {"governorate_id": sanaa_id},
        )
        self.assertEqual(dist_filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(dist_filtered.data["count"], 0)

        create_dist = self.client.post(
            dist_url,
            {"governorate_id": sanaa_id, "name": "السبعين", "is_active": True},
            format="json",
        )
        self.assertEqual(create_dist.status_code, status.HTTP_201_CREATED)
        sabaen_id = create_dist.data["id"]

        dup_dist = self.client.post(
            dist_url,
            {"governorate_id": sanaa_id, "name": "السبعين"},
            format="json",
        )
        self.assertEqual(dup_dist.status_code, status.HTTP_409_CONFLICT)

        patch_dist = self.client.patch(
            reverse("admin-district-update", kwargs={"district_id": sabaen_id}),
            {"name": "معين", "is_active": False},
            format="json",
        )
        self.assertEqual(patch_dist.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_dist.data["name"], "معين")
        self.assertFalse(patch_dist.data["is_active"])

        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="create_governorate",
                target_type="Governorate",
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="create_district",
                target_type="District",
            ).exists()
        )