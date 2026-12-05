from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase

from accounts.models import User
from locations.models import District, Governorate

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

        from django.db.models.deletion import ProtectedError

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

        self.assertEqual(employee.permissions, [
            "manage_products",
            "manage_orders",
        ])