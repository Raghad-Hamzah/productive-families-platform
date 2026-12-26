from django.contrib.auth.hashers import make_password
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from locations.models import District, Governorate
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)

from .models import Store, StoreEmployee, VerificationDocument


class StoreEmployeesAndAdminReviewAPITests(APITestCase):
    def setUp(self):
        self.governorate = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.governorate,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.employee_user = User.objects.create_user(
            email="emp1@example.com",
            full_name="Employee One",
            district=self.district,
            password="StrongPassword123!",
        )
        self.other_user = User.objects.create_user(
            email="emp2@example.com",
            full_name="Employee Two",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="super@example.com",
            full_name="Super Admin",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )
        self.supervisor = User.objects.create_user(
            email="supervisor@example.com",
            full_name="Supervisor",
            district=self.district,
            password="StrongPassword123!",
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر الأسر",
            district=self.district,
            status=Store.Status.PENDING,
        )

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

    def test_owner_invites_employee_and_rejects_invalid_requests(self):
        employees_url = reverse(
            "store-employees",
            kwargs={"store_id": self.store.id},
        )

        # غير المالك مرفوض
        self._auth_as(self.other_user)
        self.assertEqual(
            self.client.get(employees_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                employees_url,
                {
                    "email": self.employee_user.email,
                    "permissions": ["manage_products"],
                },
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.owner)

        # منع صلاحية manage_employees الممنوعة
        bad_perm_resp = self.client.post(
            employees_url,
            {
                "email": self.employee_user.email,
                "permissions": ["manage_employees"],
            },
            format="json",
        )
        self.assertEqual(bad_perm_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # منع دعوة المالك لنفسه أو لبريد غير مسجل
        self.assertEqual(
            self.client.post(
                employees_url,
                {"email": self.owner.email, "permissions": ["manage_products"]},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                employees_url,
                {"email": "missing@example.com", "permissions": []},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # دعوة صحيحة
        invite_resp = self.client.post(
            employees_url,
            {
                "email": "  EMP1@EXAMPLE.COM ",
                "permissions": ["manage_products", "manage_orders"],
            },
            format="json",
        )
        self.assertEqual(invite_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            invite_resp.data["employment_status"],
            StoreEmployee.EmploymentStatus.PENDING,
        )
        self.assertEqual(invite_resp.data["invited_by_id"], self.owner.id)
        self.assertEqual(
            invite_resp.data["permissions"],
            ["manage_products", "manage_orders"],
        )

        # تكرار الدعوة للمستخدم نفسه في المتجر نفسه يرجع 409
        dup_resp = self.client.post(
            employees_url,
            {"email": self.employee_user.email, "permissions": ["manage_products"]},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_409_CONFLICT)

        # عرض موظفي المتجر للمالك
        list_resp = self.client.get(employees_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 1)

    def test_employee_invitation_accept_reject_and_owner_updates(self):
        emp = StoreEmployee.objects.create(
            user=self.employee_user,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.PENDING,
            permissions=["manage_products"],
            invited_by=self.owner,
        )
        emp2 = StoreEmployee.objects.create(
            user=self.other_user,
            store=self.store,
            employment_status=StoreEmployee.EmploymentStatus.PENDING,
            permissions=["manage_orders"],
            invited_by=self.owner,
        )

        respond_url = reverse(
            "employee-invitation-respond",
            kwargs={"employee_id": emp.id},
        )
        update_url = reverse(
            "store-employee-detail",
            kwargs={"store_id": self.store.id, "employee_id": emp.id},
        )

        # لا يجوز للمالك تفعيل الموظف قبل قبول الدعوة
        self._auth_as(self.owner)
        self.assertEqual(
            self.client.patch(
                update_url,
                {"employment_status": "active"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # مستخدم آخر لا يرد على دعوة غيره
        self._auth_as(self.other_user)
        self.assertEqual(
            self.client.post(
                respond_url,
                {"action": "accept"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # الموظف المدعو يرى دعوته ويقبلها
        self._auth_as(self.employee_user)
        inv_list = self.client.get(reverse("employee-invitation-list"))
        self.assertEqual(inv_list.status_code, status.HTTP_200_OK)
        self.assertEqual(inv_list.data["count"], 1)

        accept_resp = self.client.post(
            respond_url,
            {"action": "accept"},
            format="json",
        )
        self.assertEqual(accept_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            accept_resp.data["employment_status"],
            StoreEmployee.EmploymentStatus.ACTIVE,
        )

        # الموظف لا يستطيع تعديل صلاحياته بنفسه
        self.assertEqual(
            self.client.patch(
                update_url,
                {"permissions": ["manage_products", "manage_orders"]},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # يظهر الآن في /auth/me
        me_resp = self.client.get(reverse("auth-me"))
        self.assertEqual(len(me_resp.data["employee_stores"]), 1)

        # لا يمكن الرد مرتين على الدعوة نفسها
        self.assertEqual(
            self.client.post(
                respond_url,
                {"action": "reject"},
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )

        # المالك يحدّث الصلاحيات ويعلق الموظف
        self._auth_as(self.owner)
        patch_resp = self.client.patch(
            update_url,
            {
                "permissions": ["manage_orders", "view_analytics"],
                "employment_status": "suspended",
            },
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            patch_resp.data["permissions"],
            ["manage_orders", "view_analytics"],
        )
        self.assertEqual(
            patch_resp.data["employment_status"],
            StoreEmployee.EmploymentStatus.SUSPENDED,
        )

        # الموظف المعلّق يختفي من employee_stores في الجلسة فوراً
        self._auth_as(self.employee_user)
        me_after_suspend = self.client.get(reverse("auth-me"))
        self.assertEqual(me_after_suspend.data["employee_stores"], [])

        # الموظف الثاني يرفض الدعوة
        self._auth_as(self.other_user)
        reject_resp = self.client.post(
            reverse(
                "employee-invitation-respond",
                kwargs={"employee_id": emp2.id},
            ),
            {"action": "reject"},
            format="json",
        )
        self.assertEqual(reject_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            reject_resp.data["employment_status"],
            StoreEmployee.EmploymentStatus.REJECTED,
        )

    def test_admin_store_review_requires_permission_and_2fa_and_logs_audit(self):
        perm = SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_STORES,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        admin_list_url = reverse("admin-store-list")
        review_url = reverse(
            "admin-store-review",
            kwargs={"store_id": self.store.id},
        )

        # بدون 2FA مرفوض
        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(admin_list_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                review_url,
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # مع 2FA لكن بدون الصلاحية مرفوض
        perm.is_active = False
        perm.save()
        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.post(
                review_url,
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # تفعيل الصلاحية: رفض بدون review_note -> 400
        perm.is_active = True
        perm.save()
        self.assertEqual(
            self.client.get(admin_list_url).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(
                review_url,
                {"status": "rejected", "review_note": "   "},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # اعتماد المتجر وتسجيل AuditLog
        ok_resp = self.client.post(
            review_url,
            {"status": "approved", "review_note": "مكتمل الشروط"},
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_resp.data["status"], Store.Status.APPROVED)
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="approve_store",
                target_type="Store",
                target_id=self.store.id,
            ).exists()
        )

        # منع مراجعة المالك لمتجره حتى لو كان superuser + 2FA
        own_super_store = Store.objects.create(
            owner=self.superuser,
            name="متجر المدير",
            district=self.district,
        )
        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self._auth_as(self.superuser, admin_2fa_verified=True)
        self.assertEqual(
            self.client.post(
                reverse(
                    "admin-store-review",
                    kwargs={"store_id": own_super_store.id},
                ),
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_admin_document_review_requires_permission_2fa_note_and_logs_audit(self):
        doc = VerificationDocument.objects.create(
            store=self.store,
            document_type=VerificationDocument.DocumentType.IDENTITY,
            file="private/verification_documents/test.pdf",
        )
        SupervisorPermission.objects.create(
            user=self.supervisor,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_VERIFICATION_DOCUMENTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.supervisor,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        review_url = reverse(
            "admin-verification-document-review",
            kwargs={"document_id": doc.id},
        )

        self._auth_as(self.supervisor, admin_2fa_verified=False)
        self.assertEqual(
            self.client.post(
                review_url,
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_as(self.supervisor, admin_2fa_verified=True)
        self.assertEqual(
            self.client.get(reverse("admin-verification-document-list")).status_code,
            status.HTTP_200_OK,
        )

        # رفض بدون ملاحظة -> 400
        self.assertEqual(
            self.client.post(
                review_url,
                {"status": "rejected"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # رفض بملاحظة -> 200 + AuditLog
        reject_resp = self.client.post(
            review_url,
            {"status": "rejected", "review_note": "الصورة مقصوصة"},
            format="json",
        )
        self.assertEqual(reject_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            reject_resp.data["status"],
            VerificationDocument.Status.REJECTED,
        )
        self.assertEqual(reject_resp.data["reviewed_by_id"], self.supervisor.id)
        self.assertIsNotNone(reject_resp.data["reviewed_at"])
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.supervisor,
                action="reject_verification_document",
                target_type="VerificationDocument",
                target_id=doc.id,
            ).exists()
        )