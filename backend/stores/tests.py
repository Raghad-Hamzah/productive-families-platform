import io
import shutil
import tempfile

from django.contrib.auth.hashers import make_password
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.db.models.deletion import ProtectedError
from django.test import TestCase, override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)

from .models import Store, StoreEmployee, VerificationDocument


class StoreModelTests(TestCase):
    def setUp(self):
        self.governorate = Governorate.objects.create(name="إب")
        self.district = District.objects.create(
            governorate=self.governorate,
            name="الظهار",
        )
        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )

    def test_store_defaults_to_pending_and_active(self):
        store = Store.objects.create(
            owner=self.owner,
            name="متجر أبرار",
            district=self.district,
        )

        self.assertEqual(store.status, Store.Status.PENDING)
        self.assertTrue(store.is_active)

    def test_store_has_owner_and_district(self):
        store = Store.objects.create(
            owner=self.owner,
            name="متجر أبرار",
            district=self.district,
        )

        self.assertEqual(store.owner, self.owner)
        self.assertEqual(store.district, self.district)

    def test_store_does_not_allow_deleting_related_owner(self):
        store = Store.objects.create(
            owner=self.owner,
            name="متجر أبرار",
            district=self.district,
        )

        with self.assertRaises(ProtectedError):
            self.owner.delete()

        self.assertTrue(Store.objects.filter(pk=store.pk).exists())


class VerificationDocumentModelTests(TestCase):
    def setUp(self):
        governorate = Governorate.objects.create(name="إب")
        district = District.objects.create(
            governorate=governorate,
            name="الظهار",
        )
        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Store Owner",
            district=district,
            password="StrongPassword123!",
        )
        self.reviewer = User.objects.create_user(
            email="reviewer@example.com",
            full_name="Reviewer",
            district=district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر أبرار",
            district=district,
        )

    def test_document_defaults_to_pending(self):
        document = VerificationDocument.objects.create(
            store=self.store,
            document_type=VerificationDocument.DocumentType.IDENTITY,
            file="private/verification_documents/id.pdf",
        )

        self.assertEqual(
            document.status,
            VerificationDocument.Status.PENDING,
        )

    def test_rejected_document_requires_review_note(self):
        document = VerificationDocument(
            store=self.store,
            document_type=VerificationDocument.DocumentType.IDENTITY,
            file="private/verification_documents/id.pdf",
            status=VerificationDocument.Status.REJECTED,
        )

        with self.assertRaises(ValidationError):
            document.full_clean()

    def test_rejected_document_with_note_is_valid(self):
        document = VerificationDocument(
            store=self.store,
            document_type=VerificationDocument.DocumentType.IDENTITY,
            file="private/verification_documents/id.pdf",
            status=VerificationDocument.Status.REJECTED,
            review_note="الوثيقة غير واضحة",
            reviewed_by=self.reviewer,
        )

        document.full_clean()
        document.save()

        self.assertEqual(document.reviewed_by, self.reviewer)


class StoreEmployeeModelTests(TestCase):
    def setUp(self):
        governorate = Governorate.objects.create(name="إب")
        district = District.objects.create(
            governorate=governorate,
            name="الظهار",
        )
        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Store Owner",
            district=district,
            password="StrongPassword123!",
        )
        self.employee = User.objects.create_user(
            email="employee@example.com",
            full_name="Store Employee",
            district=district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر أبرار",
            district=district,
        )

    def test_employee_defaults_to_pending(self):
        employee = StoreEmployee.objects.create(
            user=self.employee,
            store=self.store,
        )

        self.assertEqual(
            employee.employment_status,
            StoreEmployee.EmploymentStatus.PENDING,
        )
        self.assertEqual(employee.permissions, [])

    def test_user_cannot_be_added_to_same_store_twice(self):
        StoreEmployee.objects.create(
            user=self.employee,
            store=self.store,
        )

        with self.assertRaises(IntegrityError):
            StoreEmployee.objects.create(
                user=self.employee,
                store=self.store,
            )

    def test_invalid_permission_is_rejected_by_full_clean(self):
        employee = StoreEmployee(
            user=self.employee,
            store=self.store,
            permissions=["manage_employees"],
        )

        with self.assertRaises(ValidationError):
            employee.full_clean()

    def test_valid_permissions_are_accepted(self):
        employee = StoreEmployee(
            user=self.employee,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=[
                "manage_products",
                "manage_orders",
            ],
        )

        employee.full_clean()
        employee.save()

        self.assertEqual(
            employee.permissions,
            [
                "manage_products",
                "manage_orders",
            ],
        )


class StoresAPITests(APITestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.media_dir = f"{self.temp_dir}/media"
        self.private_media_dir = f"{self.temp_dir}/private_media"
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            PRIVATE_MEDIA_ROOT=self.private_media_dir,
        )
        self.override.enable()

        self.ibb = Governorate.objects.create(name="إب", is_active=True)
        self.sanaa = Governorate.objects.create(name="صنعاء", is_active=True)
        self.district_ibb = District.objects.create(
            governorate=self.ibb,
            name="الظهار",
            is_active=True,
        )
        self.district_sanaa = District.objects.create(
            governorate=self.sanaa,
            name="السبعين",
            is_active=True,
        )

        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Store Owner",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            email="other@example.com",
            full_name="Other Customer",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        self.employee_user = User.objects.create_user(
            email="employee@example.com",
            full_name="Active Employee",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        self.admin_user = User.objects.create_user(
            email="supervisor@example.com",
            full_name="Supervisor",
            district=self.district_ibb,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="super@example.com",
            full_name="Super Admin",
            district=self.district_ibb,
            password="StrongPassword123!",
            is_superuser=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.temp_dir, ignore_errors=True)
        super().tearDown()

    def _auth_as(self, user, admin_2fa_verified=False):
        if admin_2fa_verified:
            AdminPanelSecurity.objects.get_or_create(
                user=user,
                defaults={
                    "admin_password_hash": make_password("TestAdminPass!999")
                },
            )
        tokens = issue_tokens_for_user(
            user,
            admin_2fa_verified=admin_2fa_verified,
            admin_password_verified=admin_2fa_verified,
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def _make_png_file(self, name="logo.png"):
        buffer = io.BytesIO()
        Image.new("RGB", (10, 10), color="red").save(buffer, format="PNG")
        return SimpleUploadedFile(
            name,
            buffer.getvalue(),
            content_type="image/png",
        )

    def _make_pdf_file(self, name="doc.pdf"):
        return SimpleUploadedFile(
            name,
            b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
            content_type="application/pdf",
        )

    def _read_file_response(self, response):
        try:
            return b"".join(response.streaming_content)
        finally:
            if getattr(response, "file_to_stream", None) is not None:
                response.file_to_stream.close()

    def test_public_store_list_shows_only_approved_active_and_filters(self):
        s1 = Store.objects.create(
            owner=self.owner,
            name="مخبز السعادة",
            description="مخبوزات منزلية",
            district=self.district_ibb,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        s2 = Store.objects.create(
            owner=self.owner,
            name="مشغولات يدوية",
            description="تطريز",
            district=self.district_sanaa,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        Store.objects.create(
            owner=self.owner,
            name="متجر معلق",
            district=self.district_ibb,
            status=Store.Status.PENDING,
            is_active=True,
        )
        Store.objects.create(
            owner=self.owner,
            name="متجر معطل",
            district=self.district_ibb,
            status=Store.Status.APPROVED,
            is_active=False,
        )

        url = reverse("store-list-create")
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["count"], 2)
        self.assertEqual({item["id"] for item in resp.data["results"]}, {s1.id, s2.id})

        search_resp = self.client.get(url, {"search": "السعادة"})
        self.assertEqual(search_resp.data["count"], 1)
        self.assertEqual(search_resp.data["results"][0]["id"], s1.id)

        dist_resp = self.client.get(url, {"district_id": self.district_sanaa.id})
        self.assertEqual(dist_resp.data["count"], 1)
        self.assertEqual(dist_resp.data["results"][0]["id"], s2.id)

    def test_create_store_requires_auth_defaults_pending_and_validates_image(self):
        url = reverse("store-list-create")
        unauth_resp = self.client.post(
            url,
            {"name": "متجر", "district_id": self.district_ibb.id},
            format="json",
        )
        self.assertEqual(unauth_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        self._auth_as(self.owner)

        forbidden_status_resp = self.client.post(
            url,
            {
                "name": "متجر",
                "district_id": self.district_ibb.id,
                "status": "approved",
            },
            format="json",
        )
        self.assertEqual(
            forbidden_status_resp.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        fake_img_resp = self.client.post(
            url,
            {
                "name": "متجر صورة مزيفة",
                "district_id": self.district_ibb.id,
                "logo": SimpleUploadedFile(
                    "evil.png",
                    b"not-a-real-image",
                    content_type="image/png",
                ),
            },
            format="multipart",
        )
        self.assertEqual(fake_img_resp.status_code, status.HTTP_400_BAD_REQUEST)

        valid_resp = self.client.post(
            url,
            {
                "name": "  متجر   الأسرة  ",
                "district_id": self.district_ibb.id,
                "logo": self._make_png_file("original_name.png"),
            },
            format="multipart",
        )
        self.assertEqual(valid_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(valid_resp.data["owner_id"], self.owner.id)
        self.assertEqual(valid_resp.data["status"], Store.Status.PENDING)
        self.assertTrue(valid_resp.data["is_active"])
        self.assertEqual(valid_resp.data["name"], "متجر الأسرة")
        self.assertNotIn("original_name", valid_resp.data["logo"])

    def test_my_stores_returns_owned_and_active_employee_stores(self):
        owned = Store.objects.create(
            owner=self.owner,
            name="متجري المعلق",
            district=self.district_ibb,
            status=Store.Status.PENDING,
        )
        employed_active = Store.objects.create(
            owner=self.other_user,
            name="متجر العمل الفعال",
            district=self.district_ibb,
            status=Store.Status.APPROVED,
        )
        employed_pending = Store.objects.create(
            owner=self.other_user,
            name="دعوة غير مقبولة",
            district=self.district_ibb,
            status=Store.Status.APPROVED,
        )
        StoreEmployee.objects.create(
            user=self.owner,
            store=employed_active,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
        )
        StoreEmployee.objects.create(
            user=self.owner,
            store=employed_pending,
            employment_status=StoreEmployee.EmploymentStatus.PENDING,
            permissions=["manage_products"],
        )

        self._auth_as(self.owner)
        resp = self.client.get(reverse("store-my-list"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {item["id"] for item in resp.data["results"]},
            {owned.id, employed_active.id},
        )

    def test_store_detail_visibility_and_owner_only_patch(self):
        pending_store = Store.objects.create(
            owner=self.owner,
            name="متجر قيد المراجعة",
            district=self.district_ibb,
            status=Store.Status.PENDING,
        )
        StoreEmployee.objects.create(
            user=self.employee_user,
            store=pending_store,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            permissions=["manage_products"],
        )
        SupervisorPermission.objects.create(
            user=self.admin_user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.admin_user,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        detail_url = reverse("store-detail", kwargs={"store_id": pending_store.id})

        # الزائر والعميل والمشرف بدون 2FA لا يرون المتجر المعلق
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self._auth_as(self.other_user)
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self._auth_as(self.admin_user, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # المالك والموظف الفعال والمشرف مع 2FA يرون التفاصيل
        self._auth_as(self.employee_user)
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_200_OK,
        )
        self._auth_as(self.admin_user, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_200_OK,
        )

        # الموظف لا يستطيع التعديل
        self._auth_as(self.employee_user)
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"name": "تعديل غير مخول"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # المالك يعدل البيانات ولكن يُمنع من تغيير status
        self._auth_as(self.owner)
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        ok_patch = self.client.patch(
            detail_url,
            {"name": "اسم محدث", "address": "شارع تعز"},
            format="json",
        )
        self.assertEqual(ok_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_patch.data["name"], "اسم محدث")
        self.assertEqual(ok_patch.data["status"], Store.Status.PENDING)

    def test_verification_documents_upload_and_protected_access(self):
        store = Store.objects.create(
            owner=self.owner,
            name="متجر الوثائق",
            district=self.district_ibb,
        )
        SupervisorPermission.objects.create(
            user=self.admin_user,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_VERIFICATION_DOCUMENTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.admin_user,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        docs_url = reverse(
            "store-verification-documents",
            kwargs={"store_id": store.id},
        )

        # غير المسجل مرفوض
        self.assertEqual(
            self.client.get(docs_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # مستخدم آخر مرفوض
        self._auth_as(self.other_user)
        self.assertEqual(
            self.client.post(
                docs_url,
                {"document_type": "identity", "file": self._make_pdf_file()},
                format="multipart",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # المالك يرفع ملفاً غير صالح أو نوع وثيقة غير معتمد -> 400
        self._auth_as(self.owner)
        bad_file_resp = self.client.post(
            docs_url,
            {
                "document_type": "identity",
                "file": SimpleUploadedFile(
                    "fake.pdf",
                    b"hello world",
                    content_type="application/pdf",
                ),
            },
            format="multipart",
        )
        self.assertEqual(bad_file_resp.status_code, status.HTTP_400_BAD_REQUEST)

        bad_type_resp = self.client.post(
            docs_url,
            {"document_type": "passport", "file": self._make_pdf_file()},
            format="multipart",
        )
        self.assertEqual(bad_type_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # المالك يرفع PDF صالح
        upload_resp = self.client.post(
            docs_url,
            {"document_type": "license", "file": self._make_pdf_file()},
            format="multipart",
        )
        self.assertEqual(upload_resp.status_code, status.HTTP_201_CREATED)
        doc_id = upload_resp.data["id"]
        file_api_url = reverse(
            "verification-document-file",
            kwargs={"document_id": doc_id},
        )
        self.assertTrue(upload_resp.data["file"].endswith(file_api_url))

        # المالك يحمل الملف من المسار المحمي بنجاح
        owner_file_resp = self.client.get(file_api_url)
        self.assertEqual(owner_file_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            self._read_file_response(owner_file_resp).startswith(b"%PDF-")
        )

        # مستخدم آخر أو مشرف بدون 2FA مرفوضان
        self._auth_as(self.other_user)
        self.assertEqual(
            self.client.get(file_api_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.admin_user, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(docs_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(file_api_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # مشرف بالصلاحية + 2FA يصل للقائمة والملف بنجاح
        self._auth_as(self.admin_user, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(docs_url).status_code,
            status.HTTP_200_OK,
        )
        admin_file_resp = self.client.get(file_api_url)
        self.assertEqual(admin_file_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            self._read_file_response(admin_file_resp).startswith(b"%PDF-")
        )