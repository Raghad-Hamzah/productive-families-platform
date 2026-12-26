import io
import json
from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch

import requests
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.tokens import issue_tokens_for_user
from catalog.models import Category, Product
from coordinator.models import CoordinatorMessage, CoordinatorSession
from interactions.models import ProductLike, StoreFollow
from locations.models import District, Governorate
from promotions.models import Offer
from stores.models import Store, VerificationDocument
from subscriptions.models import (
    CustomerSubscription,
    SubscriptionPackage,
)


class CoordinatorModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.governorate = Governorate.objects.create(
            name="Coordinator Governorate"
        )
        cls.district = District.objects.create(
            governorate=cls.governorate,
            name="Coordinator District",
        )
        cls.user = User.objects.create_user(
            email="coordinator-user@example.com",
            full_name="Coordinator User",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.other_user = User.objects.create_user(
            email="other-coordinator-user@example.com",
            full_name="Other Coordinator User",
            district=cls.district,
            password="StrongPass123!",
        )
        cls.package = SubscriptionPackage.objects.create(
            name="Coordinator Package",
            description="Coordinator test package",
            price=Decimal("50.00"),
            currency="SAR",
            duration_days=30,
        )

    def create_active_subscription(self, user=None):
        user = user or self.user
        starts_at = timezone.now()
        ends_at = starts_at + timedelta(days=30)

        return CustomerSubscription.objects.create(
            user=user,
            package=self.package,
            status=CustomerSubscription.Status.ACTIVE,
            starts_at=starts_at,
            ends_at=ends_at,
            price_paid=Decimal("50.00"),
            currency="SAR",
        )

    def test_session_allows_null_subscription_for_phase1(self):
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=None,
            title="Free Phase 1 Session",
            context={"occasion": "خطوبة", "currency": "YER"},
        )
        session.full_clean()
        self.assertIsNone(session.subscription)

    def test_session_requires_subscription_belonging_to_same_user(self):
        subscription = self.create_active_subscription()

        session = CoordinatorSession(
            user=self.other_user,
            subscription=subscription,
            title="Invalid session",
        )

        with self.assertRaises(ValidationError):
            session.full_clean()

    def test_session_stores_json_context(self):
        subscription = self.create_active_subscription()

        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
            title="Gift suggestions",
            context={
                "occasion": "birthday",
                "currency": "SAR",
                "preferences": ["handmade"],
            },
        )

        self.assertEqual(session.context["occasion"], "birthday")
        self.assertEqual(session.title, "Gift suggestions")

    def test_coordinator_message_defaults_to_text(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
            title="Test session",
        )

        message = CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.USER,
            message="I need a gift suggestion.",
        )

        self.assertEqual(
            message.message_type,
            CoordinatorMessage.MessageType.TEXT,
        )
        self.assertIsNone(message.metadata)

    def test_assistant_message_is_allowed(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
        )

        message = CoordinatorMessage(
            session=session,
            sender_type=CoordinatorMessage.SenderType.ASSISTANT,
            message="Here are some suggestions.",
        )

        message.full_clean()

    def test_system_message_is_allowed(self):
        subscription = self.create_active_subscription()
        session = CoordinatorSession.objects.create(
            user=self.user,
            subscription=subscription,
        )

        message = CoordinatorMessage(
            session=session,
            sender_type=CoordinatorMessage.SenderType.SYSTEM,
            message="Session created.",
        )

        message.full_clean()


class CoordinatorPhase1APITests(APITestCase):
    def setUp(self):
        self.gov_ibb = Governorate.objects.create(name="إب", is_active=True)
        self.gov_sanaa = Governorate.objects.create(name="صنعاء", is_active=True)
        self.dist_zihar = District.objects.create(
            governorate=self.gov_ibb,
            name="الظهار",
            is_active=True,
        )
        self.dist_jiblah = District.objects.create(
            governorate=self.gov_ibb,
            name="جبلة",
            is_active=True,
        )
        self.dist_sabeen = District.objects.create(
            governorate=self.gov_sanaa,
            name="السبعين",
            is_active=True,
        )

        self.owner_1 = User.objects.create_user(
            email="coord-owner1@example.com",
            full_name="Owner One",
            district=self.dist_zihar,
            password="StrongPassword123!",
        )
        self.owner_2 = User.objects.create_user(
            email="coord-owner2@example.com",
            full_name="Owner Two",
            district=self.dist_sabeen,
            password="StrongPassword123!",
        )
        self.customer = User.objects.create_user(
            email="coord-customer@example.com",
            full_name="Customer",
            district=self.dist_zihar,
            password="StrongPassword123!",
        )

        self.store_local = Store.objects.create(
            owner=self.owner_1,
            name="أسر الظهار للضيافة",
            district=self.dist_zihar,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_other_gov = Store.objects.create(
            owner=self.owner_2,
            name="أسر السبعين للهدايا",
            district=self.dist_sabeen,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        self.store_pending = Store.objects.create(
            owner=self.owner_2,
            name="متجر معلق",
            district=self.dist_zihar,
            status=Store.Status.PENDING,
            is_active=True,
        )

        VerificationDocument.objects.create(
            store=self.store_local,
            document_type=VerificationDocument.DocumentType.TEXT_NOTE,
            note="موثق",
            status=VerificationDocument.Status.APPROVED,
        )

        self.cat_sweets = Category.objects.create(
            name="حلويات وضيافة",
            is_active=True,
        )
        self.cat_gifts = Category.objects.create(
            name="هدايا وتغليف",
            is_active=True,
        )

        now = timezone.now()
        self.prod_sweets_yer = Product.objects.create(
            store=self.store_local,
            category=self.cat_sweets,
            name="بسبوسة بالقشطة",
            price=Decimal("18000.00"),
            currency=Product.Currency.YER,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        Offer.objects.create(
            product=self.prod_sweets_yer,
            title="عرض الخطوبة",
            original_price=Decimal("18000.00"),
            discount_price=Decimal("15000.00"),
            currency=Offer.Currency.YER,
            quantity_limit=5,
            remaining_quantity=3,
            starts_at=now - timedelta(hours=1),
            ends_at=now + timedelta(days=2),
            status=Offer.Status.ACTIVE,
        )

        self.prod_gift_yer = Product.objects.create(
            store=self.store_other_gov,
            category=self.cat_gifts,
            name="صندوق هدية مطرز",
            price=Decimal("14000.00"),
            currency=Product.Currency.YER,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.prod_alt_sweets_yer = Product.objects.create(
            store=self.store_local,
            category=self.cat_sweets,
            name="معمول بالتمر",
            price=Decimal("12000.00"),
            currency=Product.Currency.YER,
            quantity=8,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.prod_sar_only = Product.objects.create(
            store=self.store_local,
            category=self.cat_sweets,
            name="كيك سعودي",
            price=Decimal("120.00"),
            currency=Product.Currency.SAR,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.prod_zero_qty = Product.objects.create(
            store=self.store_local,
            category=self.cat_sweets,
            name="منتج منتهي الكمية",
            price=Decimal("9000.00"),
            currency=Product.Currency.YER,
            quantity=0,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.prod_pending_store = Product.objects.create(
            store=self.store_pending,
            category=self.cat_sweets,
            name="منتج متجر معلق",
            price=Decimal("8000.00"),
            currency=Product.Currency.YER,
            quantity=5,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )

        StoreFollow.objects.create(user=self.customer, store=self.store_local)
        ProductLike.objects.create(
            user=self.customer,
            product=self.prod_sweets_yer,
        )

    def _auth(self, user):
        tokens = issue_tokens_for_user(user)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {tokens['access']}"
        )

    def _mock_response(self, status_code, json_data):
        resp = MagicMock()
        resp.status_code = status_code
        resp.json.return_value = json_data
        return resp

    @override_settings(AI_INTERNAL_TOKEN="demo-internal-secret")
    @patch("coordinator.gateway.requests.post")
    def test_plan_guest_and_logged_in_verifies_ids_offers_and_currencies(
        self,
        mock_post,
    ):
        mock_post.return_value = self._mock_response(
            200,
            {
                "occasion": "خطوبة",
                "summary": "تم تنسيق باقة خطوبة من أسر منتجة موثوقة.",
                "selected_items": [
                    {
                        "slot_key": "sweets",
                        "slot_label": "حلويات وضيافة",
                        "product_id": self.prod_sweets_yer.id,
                        "geo_priority": "same_district",
                        "match_reason": "متجر قريب في نفس المديرية مع عرض خاص نشط",
                        "score": 0.95,
                    },
                    {
                        "slot_key": "gifts",
                        "slot_label": "هدايا وتغليف",
                        "product_id": self.prod_gift_yer.id,
                        "geo_priority": "other",
                        "match_reason": "هدية مناسبة للميزانية",
                        "score": 0.85,
                    },
                    {
                        "slot_key": "fake",
                        "slot_label": "وهمي",
                        "product_id": 999999,
                        "geo_priority": "other",
                        "match_reason": "هلوسة يجب تجاهلها",
                        "score": 0.5,
                    },
                    {
                        "slot_key": "wrong_currency",
                        "slot_label": "عملة مخالفة",
                        "product_id": self.prod_sar_only.id,
                        "geo_priority": "same_district",
                        "match_reason": "عملة مخالفة يجب تجاهلها",
                        "score": 0.5,
                    },
                ],
                "unfilled_slots": [],
                "planning_mode": "constraint-solver-fallback",
                "source": "coordinator-service",
            },
        )

        # Guest call (AllowAny, no authentication)
        plan_url = reverse("coordinator-plan")
        guest_res = self.client.post(
            plan_url,
            {
                "occasion": "خطوبة",
                "budget": "50000",
                "currency": "YER",
                "governorate_id": self.gov_ibb.id,
                "district_id": self.dist_zihar.id,
                "excluded_product_ids": [self.prod_alt_sweets_yer.id],
            },
            format="json",
        )
        self.assertEqual(guest_res.status_code, status.HTTP_200_OK)
        self.assertEqual(guest_res.data["currency"], "YER")
        self.assertEqual(guest_res.data["total_price"], "29000.00")
        self.assertEqual(guest_res.data["total_original_price"], "32000.00")
        self.assertEqual(guest_res.data["total_savings"], "3000.00")
        self.assertEqual(guest_res.data["remaining_budget"], "21000.00")
        self.assertTrue(guest_res.data["within_budget"])
        self.assertEqual(guest_res.data["stores_count"], 2)
        self.assertEqual(guest_res.data["same_district_count"], 1)
        self.assertEqual(len(guest_res.data["items"]), 2)
        self.assertEqual(
            guest_res.data["items"][0]["product"]["id"],
            self.prod_sweets_yer.id,
        )
        self.assertTrue(guest_res.data["items"][0]["has_active_offer"])
        self.assertEqual(
            guest_res.data["items"][0]["effective_price"],
            "15000.00",
        )

        # Verify sent payload structure, internal header, and excluded products
        mock_post.assert_called_once()
        sent_kwargs = mock_post.call_args.kwargs
        self.assertEqual(
            sent_kwargs["headers"],
            {"X-Internal-Service-Key": "demo-internal-secret"},
        )
        sent_json = sent_kwargs["json"]
        sent_ids = {c["product_id"] for c in sent_json["candidates"]}
        self.assertIn(self.prod_sweets_yer.id, sent_ids)
        self.assertIn(self.prod_gift_yer.id, sent_ids)
        self.assertNotIn(self.prod_alt_sweets_yer.id, sent_ids)
        self.assertNotIn(self.prod_sar_only.id, sent_ids)
        self.assertNotIn(self.prod_zero_qty.id, sent_ids)
        self.assertNotIn(self.prod_pending_store.id, sent_ids)

        # Authenticated user defaults to user.district and stores optional free session
        self._auth(self.customer)
        user_res = self.client.post(
            plan_url,
            {
                "message": "تنسيق خطوبة مميز",
                "budget": "50000",
                "currency": "YER",
            },
            format="json",
        )
        self.assertEqual(user_res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            CoordinatorSession.objects.filter(
                user=self.customer,
                subscription__isnull=True,
            ).exists()
        )
        self.assertEqual(
            CoordinatorMessage.objects.filter(
                session__user=self.customer
            ).count(),
            2,
        )

    @patch("coordinator.gateway.requests.post")
    def test_swap_excludes_target_product_and_verifies_alternatives(
        self,
        mock_post,
    ):
        mock_post.return_value = self._mock_response(
            200,
            {
                "slot_key": "sweets",
                "alternatives": [
                    {
                        "product_id": self.prod_alt_sweets_yer.id,
                        "geo_priority": "same_district",
                        "match_reason": "بديل متاح ضمن الميزانية",
                        "score": 0.9,
                    },
                    {
                        "product_id": self.prod_sweets_yer.id,
                        "geo_priority": "same_district",
                        "match_reason": "المنتج المستبدل لا يجب أن يمر",
                        "score": 0.8,
                    },
                ],
                "source": "coordinator-service",
            },
        )

        res = self.client.post(
            reverse("coordinator-swap"),
            {
                "target_product_id": self.prod_sweets_yer.id,
                "remaining_budget": "15000",
                "currency": "YER",
                "governorate_id": self.gov_ibb.id,
                "district_id": self.dist_zihar.id,
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data["alternatives"]), 1)
        self.assertEqual(
            res.data["alternatives"][0]["product"]["id"],
            self.prod_alt_sweets_yer.id,
        )
        sent_json = mock_post.call_args.kwargs["json"]
        self.assertEqual(sent_json["slot_key"], "general")
        self.assertIn(self.prod_sweets_yer.id, sent_json["excluded_product_ids"])
        self.assertEqual(sent_json["category_id"], self.cat_sweets.id)

    def test_plan_input_validation_errors(self):
        plan_url = reverse("coordinator-plan")

        # Missing both occasion and message
        missing_text = self.client.post(
            plan_url,
            {"budget": "100", "currency": "SAR"},
            format="json",
        )
        self.assertEqual(missing_text.status_code, status.HTTP_400_BAD_REQUEST)

        # Budget <= 0
        bad_budget = self.client.post(
            plan_url,
            {"occasion": "هدية", "budget": "0", "currency": "SAR"},
            format="json",
        )
        self.assertEqual(bad_budget.status_code, status.HTTP_400_BAD_REQUEST)

        # District does not belong to governorate
        bad_geo = self.client.post(
            plan_url,
            {
                "occasion": "هدية",
                "budget": "100",
                "currency": "SAR",
                "governorate_id": self.gov_ibb.id,
                "district_id": self.dist_sabeen.id,
            },
            format="json",
        )
        self.assertEqual(bad_geo.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(AI_INTERNAL_TOKEN="top-secret-key-do-not-leak")
    @patch("coordinator.gateway.requests.post")
    def test_coordinator_outage_and_timeout_return_503_and_504_safely(
        self,
        mock_post,
    ):
        plan_url = reverse("coordinator-plan")
        payload = {
            "occasion": "تخرج",
            "budget": "20000",
            "currency": "YER",
        }

        mock_post.side_effect = requests.ConnectionError("connection refused")
        down_res = self.client.post(plan_url, payload, format="json")
        self.assertEqual(
            down_res.status_code,
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
        self.assertEqual(down_res.data["code"], "service_unavailable")
        self.assertNotIn("top-secret-key-do-not-leak", str(down_res.data))

        mock_post.side_effect = requests.Timeout("read timed out")
        timeout_res = self.client.post(plan_url, payload, format="json")
        self.assertEqual(
            timeout_res.status_code,
            status.HTTP_504_GATEWAY_TIMEOUT,
        )
        self.assertEqual(timeout_res.data["code"], "timeout")

    @patch("coordinator.gateway.requests.get")
    def test_coordinator_health_and_store_social_counts(self, mock_get):
        mock_get.return_value = self._mock_response(
            200,
            {
                "healthy": True,
                "service": "coordinator-service",
                "engine": "hybrid-constraint-orchestrator-v1",
                "llm_ready": False,
                "agent_ready": True,
            },
        )
        health_res = self.client.get(reverse("coordinator-health"))
        self.assertEqual(health_res.status_code, status.HTTP_200_OK)
        self.assertTrue(health_res.data["healthy"])

        store_res = self.client.get(
            reverse("store-detail", kwargs={"store_id": self.store_local.id})
        )
        self.assertEqual(store_res.status_code, status.HTTP_200_OK)
        self.assertEqual(store_res.data["followers_count"], 1)
        self.assertEqual(store_res.data["likes_count"], 1)

    @patch("coordinator.gateway.requests.post")
    def test_chat_greeting_without_currency_or_budget(self, mock_post):
        mock_post.return_value = self._mock_response(
            200,
            {
                "action": "chat",
                "reply": "وعليكم السلام! أهلاً بكِ، كيف أساعدكِ في تنسيق مناسبتكِ؟",
                "extracted_context": {
                    "occasion": None,
                    "budget": None,
                    "currency": None,
                    "preferences": [],
                    "governorate_name": None,
                    "district_name": None,
                    "wants_reset_occasion": False,
                },
                "plan": None,
                "source": "gemini",
            },
        )

        res = self.client.post(
            reverse("coordinator-chat"),
            {"message": "السلام عليكم كيف الحال"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["action"], "chat")
        self.assertIsNone(res.data["plan"])
        self.assertEqual(res.data["source"], "gemini")
        self.assertIsNone(res.data["extracted_context"]["governorate_id"])
        self.assertIsNone(res.data["extracted_context"]["district_id"])

        mock_post.assert_called_once()
        sent_json = mock_post.call_args.kwargs["json"]
        self.assertEqual(sent_json["candidates"], [])

    @patch("coordinator.gateway.requests.post")
    def test_chat_unknown_currency_triggers_plan_follow_up_and_location_resolution(
        self,
        mock_post,
    ):
        chat_ai_resp = self._mock_response(
            200,
            {
                "action": "plan",
                "reply": "أكيد! جهزت لكِ باقة تخرج في إب - الظهار.",
                "extracted_context": {
                    "occasion": "تخرج",
                    "budget": "50000.00",
                    "currency": "YER",
                    "preferences": ["حلويات"],
                    "governorate_name": "محافظة اب",
                    "district_name": "مديرية الظهار",
                    "wants_reset_occasion": False,
                },
                "plan": None,
                "source": "gemini",
            },
        )
        plan_ai_resp = self._mock_response(
            200,
            {
                "occasion": "تخرج",
                "summary": "تم تنسيق باقة التخرج من منتجات حقيقية.",
                "selected_items": [
                    {
                        "slot_key": "sweets",
                        "slot_label": "حلويات وضيافة",
                        "product_id": self.prod_sweets_yer.id,
                        "geo_priority": "same_district",
                        "match_reason": "متجر في الظهار مع عرض نشط",
                        "score": 0.96,
                    },
                    {
                        "slot_key": "fake_slot",
                        "slot_label": "وهمي",
                        "product_id": 888888,
                        "geo_priority": "other",
                        "match_reason": "يجب استبعاده",
                        "score": 0.5,
                    },
                ],
                "unfilled_slots": [],
                "planning_mode": "hybrid-gemini+solver",
                "source": "coordinator-service",
            },
        )
        mock_post.side_effect = [chat_ai_resp, plan_ai_resp]

        res = self.client.post(
            reverse("coordinator-chat"),
            {"message": "اريد باقة تخرج في إب الظهار بخمسين الف"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["action"], "plan")
        self.assertEqual(res.data["source"], "gemini")
        self.assertEqual(
            res.data["extracted_context"]["governorate_id"],
            self.gov_ibb.id,
        )
        self.assertEqual(
            res.data["extracted_context"]["district_id"],
            self.dist_zihar.id,
        )
        self.assertIsNotNone(res.data["plan"])
        self.assertEqual(len(res.data["plan"]["items"]), 1)
        self.assertEqual(
            res.data["plan"]["items"][0]["product"]["id"],
            self.prod_sweets_yer.id,
        )
        self.assertEqual(res.data["plan"]["total_price"], "15000.00")
        self.assertEqual(res.data["plan"]["total_savings"], "3000.00")

        self.assertEqual(mock_post.call_count, 2)
        first_call_url = mock_post.call_args_list[0].args[0]
        second_call_url = mock_post.call_args_list[1].args[0]
        self.assertTrue(first_call_url.endswith("/api/v1/coordinator/chat"))
        self.assertTrue(second_call_url.endswith("/api/v1/coordinator/plan"))
        self.assertEqual(
            mock_post.call_args_list[0].kwargs["json"]["candidates"],
            [],
        )
        second_candidates = mock_post.call_args_list[1].kwargs["json"][
            "candidates"
        ]
        self.assertTrue(len(second_candidates) >= 1)
        self.assertTrue(
            all(c["currency"] == "YER" for c in second_candidates)
        )

    @patch("coordinator.gateway.requests.post")
    def test_chat_known_currency_verifies_plan_clears_location_and_saves_session(
        self,
        mock_post,
    ):
        mock_post.return_value = self._mock_response(
            200,
            {
                "action": "plan",
                "reply": "إليكِ باقة الخطوبة المقترحة.",
                "extracted_context": {
                    "occasion": "خطوبة",
                    "budget": "40000.00",
                    "currency": "YER",
                    "preferences": [],
                    "governorate_name": None,
                    "district_name": None,
                    "wants_reset_occasion": False,
                },
                "plan": {
                    "occasion": "خطوبة",
                    "summary": "ملخص الباقة",
                    "selected_items": [
                        {
                            "slot_key": "sweets",
                            "slot_label": "حلويات",
                            "product_id": self.prod_sweets_yer.id,
                            "geo_priority": "other",
                            "match_reason": "عرض فعّال",
                            "score": 0.9,
                        },
                        {
                            "slot_key": "hallucinated",
                            "slot_label": "وهمي",
                            "product_id": 777777,
                            "geo_priority": "other",
                            "match_reason": "وهمي",
                            "score": 0.1,
                        },
                    ],
                    "unfilled_slots": [],
                    "source": "coordinator-service",
                },
                "source": "fallback",
            },
        )

        # Authenticated user with clear_location=True must NOT send profile district
        self._auth(self.customer)
        res = self.client.post(
            reverse("coordinator-chat"),
            {
                "message": "باقة خطوبة بـ 40000 ريال يمني",
                "history": [{"role": "user", "content": "مرحباً"}],
                "context": {
                    "currency": "YER",
                    "budget": "40000.00",
                    "clear_location": True,
                },
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["action"], "plan")
        self.assertEqual(res.data["source"], "fallback")
        self.assertEqual(len(res.data["plan"]["items"]), 1)
        self.assertEqual(
            res.data["plan"]["items"][0]["product"]["name"],
            self.prod_sweets_yer.name,
        )
        mock_post.assert_called_once()
        sent_payload = mock_post.call_args.kwargs["json"]
        self.assertIsNone(sent_payload["context"]["target_location"])
        self.assertTrue(len(sent_payload["candidates"]) >= 1)
        self.assertTrue(
            CoordinatorSession.objects.filter(
                user=self.customer,
                subscription__isnull=True,
                title="خطوبة",
            ).exists()
        )

    @override_settings(AI_INTERNAL_TOKEN="chat-secret-do-not-leak")
    @patch("coordinator.gateway.requests.post")
    def test_chat_validation_and_upstream_errors(self, mock_post):
        chat_url = reverse("coordinator-chat")

        # Empty/whitespace message -> 400
        self.assertEqual(
            self.client.post(
                chat_url,
                {"message": "   "},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # > 20 history messages -> 400
        too_long_history = [
            {"role": "user", "content": f"msg {idx}"} for idx in range(21)
        ]
        self.assertEqual(
            self.client.post(
                chat_url,
                {"message": "أهلاً", "history": too_long_history},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Connection error -> 503 without secret leak
        mock_post.side_effect = requests.ConnectionError("refused")
        res_503 = self.client.post(
            chat_url,
            {"message": "السلام عليكم"},
            format="json",
        )
        self.assertEqual(res_503.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertNotIn("chat-secret-do-not-leak", str(res_503.data))

        # Timeout -> 504
        mock_post.side_effect = requests.Timeout("timeout")
        res_504 = self.client.post(
            chat_url,
            {"message": "السلام عليكم"},
            format="json",
        )
        self.assertEqual(res_504.status_code, status.HTTP_504_GATEWAY_TIMEOUT)

    @patch("coordinator.gateway.requests.post")
    def test_chat_phase2_locked_products_suggested_replies_and_store_verification(
        self,
        mock_post,
    ):
        self.store_local.username = "zihar_family"
        self.store_local.save(update_fields=["username"])

        mock_post.return_value = self._mock_response(
            200,
            {
                "action": "plan",
                "reply": "تم تعديل الباقة مع الحفاظ على المنتج المثبّت.",
                "extracted_context": {
                    "occasion": "خطوبة",
                    "budget": "40000.00",
                    "currency": "YER",
                    "preferences": ["موثق"],
                    "governorate_name": None,
                    "district_name": None,
                    "wants_reset_occasion": False,
                },
                "suggested_replies": ["أرخص", "من متجر واحد"],
                "plan": {
                    "occasion": "خطوبة",
                    "summary": "باقة محدثة",
                    "selected_items": [
                        {
                            "slot_key": "sweets",
                            "slot_label": "حلويات وضيافة",
                            "product_id": self.prod_alt_sweets_yer.id,
                            "geo_priority": "same_district",
                            "match_reason": "حاول الاستبدال رغم التثبيت",
                            "score": 0.9,
                        },
                        {
                            "slot_key": "gifts",
                            "slot_label": "هدايا وتغليف",
                            "product_id": self.prod_gift_yer.id,
                            "geo_priority": "other",
                            "match_reason": "هدية مكملة",
                            "score": 0.85,
                        },
                    ],
                    "unfilled_slots": [],
                    "source": "coordinator-service",
                },
                "source": "gemini",
            },
        )

        res = self.client.post(
            reverse("coordinator-chat"),
            {
                "message": "ابقي البسبوسة وعدلي الباقي لخيارات أوفر",
                "context": {
                    "occasion": "خطوبة",
                    "budget": "40000.00",
                    "currency": "YER",
                    "locked_product_ids": [self.prod_sweets_yer.id],
                    "current_plan_items": [
                        {
                            "slot_key": "sweets",
                            "product_id": self.prod_sweets_yer.id,
                            "category_id": self.cat_sweets.id,
                        }
                    ],
                    "single_store_preferred": True,
                    "price_mode": "cheaper",
                },
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIsNone(res.data["session_id"])
        self.assertEqual(
            res.data["suggested_replies"],
            ["أرخص", "من متجر واحد"],
        )

        sent_ctx = mock_post.call_args.kwargs["json"]["context"]
        self.assertEqual(
            sent_ctx["locked_product_ids"],
            [self.prod_sweets_yer.id],
        )
        self.assertEqual(sent_ctx["single_store_preferred"], True)
        self.assertEqual(sent_ctx["price_mode"], "cheaper")
        self.assertEqual(len(sent_ctx["current_plan_items"]), 1)

        returned_items = res.data["plan"]["items"]
        returned_pids = [item["product"]["id"] for item in returned_items]
        self.assertIn(self.prod_sweets_yer.id, returned_pids)
        self.assertIn(self.prod_gift_yer.id, returned_pids)
        self.assertNotIn(self.prod_alt_sweets_yer.id, returned_pids)

        locked_item = next(
            item
            for item in returned_items
            if item["product"]["id"] == self.prod_sweets_yer.id
        )
        self.assertTrue(locked_item["product"]["store_is_verified"])
        self.assertEqual(
            locked_item["product"]["store_username"],
            "zihar_family",
        )

    @patch("coordinator.gateway.requests.post")
    def test_chat_persistent_sessions_multi_turn_list_detail_and_atomic_delete(
        self,
        mock_post,
    ):
        sessions_url = reverse("coordinator-session-list")

        # Unauthenticated cannot list sessions
        self.assertEqual(
            self.client.get(sessions_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        mock_post.side_effect = [
            self._mock_response(
                200,
                {
                    "action": "chat",
                    "reply": "أهلاً بكِ! ما هي المناسبة والميزانية؟",
                    "extracted_context": {
                        "occasion": None,
                        "budget": None,
                        "currency": None,
                        "preferences": [],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                    },
                    "suggested_replies": ["خطوبة بميزانية 50000 يمني"],
                    "plan": None,
                    "source": "gemini",
                },
            ),
            self._mock_response(
                200,
                {
                    "action": "plan",
                    "reply": "هذه باقة الخطوبة المناسبة لكِ.",
                    "extracted_context": {
                        "occasion": "خطوبة",
                        "budget": "50000.00",
                        "currency": "YER",
                        "preferences": [],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                    },
                    "suggested_replies": ["بدّل الحلويات", "أقل تكلفة"],
                    "plan": {
                        "occasion": "خطوبة",
                        "summary": "باقة خطوبة متكاملة",
                        "selected_items": [
                            {
                                "slot_key": "sweets",
                                "slot_label": "حلويات وضيافة",
                                "product_id": self.prod_sweets_yer.id,
                                "geo_priority": "same_district",
                                "match_reason": "عرض فعّال",
                                "score": 0.95,
                            }
                        ],
                        "unfilled_slots": [],
                        "source": "coordinator-service",
                    },
                    "source": "gemini",
                },
            ),
        ]

        # Turn 1 creates persistent session
        self._auth(self.customer)
        turn1 = self.client.post(
            reverse("coordinator-chat"),
            {"message": "السلام عليكم"},
            format="json",
        )
        self.assertEqual(turn1.status_code, status.HTTP_200_OK)
        session_id = turn1.data["session_id"]
        self.assertIsNotNone(session_id)
        self.assertEqual(
            turn1.data["suggested_replies"],
            ["خطوبة بميزانية 50000 يمني"],
        )

        # Turn 2 continues the same session_id
        turn2 = self.client.post(
            reverse("coordinator-chat"),
            {
                "session_id": session_id,
                "message": "باقة خطوبة بميزانية 50000 ريال يمني",
                "history": [
                    {"role": "user", "content": "السلام عليكم"},
                    {
                        "role": "assistant",
                        "content": "أهلاً بكِ! ما هي المناسبة والميزانية؟",
                    },
                ],
                "context": {"budget": "50000.00", "currency": "YER"},
            },
            format="json",
        )
        self.assertEqual(turn2.status_code, status.HTTP_200_OK)
        self.assertEqual(turn2.data["session_id"], session_id)
        self.assertEqual(turn2.data["action"], "plan")
        self.assertEqual(
            CoordinatorSession.objects.filter(user=self.customer).count(),
            1,
        )
        self.assertEqual(
            CoordinatorMessage.objects.filter(session_id=session_id).count(),
            4,
        )

        # Other user cannot read, continue, or delete someone else's session
        detail_url = reverse(
            "coordinator-session-detail",
            kwargs={"session_id": session_id},
        )
        self._auth(self.owner_2)
        self.assertEqual(
            self.client.get(detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                reverse("coordinator-chat"),
                {"session_id": session_id, "message": "محاولة تطفل"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Owner lists saved sessions
        self._auth(self.customer)
        list_res = self.client.get(sessions_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["count"], 1)
        row = list_res.data["results"][0]
        self.assertEqual(row["id"], session_id)
        self.assertEqual(row["occasion"], "خطوبة")
        self.assertEqual(row["currency"], "YER")
        self.assertEqual(row["messages_count"], 4)

        # Owner retrieves session details with live rebuilt product data
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            detail_res.data["suggested_replies"],
            ["بدّل الحلويات", "أقل تكلفة"],
        )
        self.assertEqual(detail_res.data["locked_product_ids"], [])
        self.assertEqual(detail_res.data["excluded_product_ids"], [])
        self.assertEqual(len(detail_res.data["messages"]), 4)
        last_msg = detail_res.data["messages"][-1]
        self.assertEqual(
            last_msg["plan"]["items"][0]["product"]["id"],
            self.prod_sweets_yer.id,
        )
        self.assertTrue(
            last_msg["plan"]["items"][0]["product"]["store_is_verified"]
        )

        # Owner deletes session atomically (messages + session deleted cleanly)
        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            CoordinatorSession.objects.filter(pk=session_id).exists()
        )
        self.assertEqual(
            CoordinatorMessage.objects.filter(session_id=session_id).count(),
            0,
        )

    @patch("coordinator.gateway.requests.post")
    def test_chat_extracted_context_refinement_top_level_locked_and_session_detail_fields(
        self,
        mock_post,
    ):
        mock_post.side_effect = [
            self._mock_response(
                200,
                {
                    "action": "plan",
                    "reply": "تم تعديل الباقة حسب طلبك.",
                    "extracted_context": {
                        "occasion": "خطوبة",
                        "budget": "50000.00",
                        "currency": "YER",
                        "preferences": [],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                        "locked_product_ids": [self.prod_gift_yer.id],
                        "excluded_product_ids": [self.prod_alt_sweets_yer.id],
                        "single_store_preferred": True,
                        "price_mode": "premium",
                    },
                    "suggested_replies": ["أرخص قليلاً", "اعتماد الباقة"],
                    # Intentionally provide a stale plan so Django must re-call /plan
                    # because refinement fields changed in extracted_context.
                    "plan": {
                        "occasion": "خطوبة",
                        "summary": "خطة أولية",
                        "selected_items": [
                            {
                                "slot_key": "sweets",
                                "slot_label": "حلويات وضيافة",
                                "product_id": self.prod_alt_sweets_yer.id,
                                "geo_priority": "same_district",
                                "match_reason": "خطة قديمة",
                                "score": 0.70,
                            }
                        ],
                        "unfilled_slots": [],
                        "source": "coordinator-service",
                    },
                    "source": "gemini",
                },
            ),
            self._mock_response(
                200,
                {
                    "occasion": "خطوبة",
                    "summary": "باقة معدلة ومثبتة من متجر واحد.",
                    "selected_items": [
                        {
                            "slot_key": "sweets",
                            "slot_label": "حلويات وضيافة",
                            "product_id": self.prod_sweets_yer.id,
                            "geo_priority": "same_district",
                            "match_reason": "مثبت ضمن الباقة",
                            "score": 0.96,
                        },
                        {
                            "slot_key": "gifts",
                            "slot_label": "هدايا",
                            "product_id": self.prod_gift_yer.id,
                            "geo_priority": "same_district",
                            "match_reason": "مثبت بالمحادثة",
                            "score": 0.94,
                        },
                    ],
                    "unfilled_slots": [],
                    "source": "coordinator-service",
                },
            ),
        ]

        self._auth(self.customer)
        res = self.client.post(
            reverse("coordinator-chat"),
            {
                "message": "ثبتي الهدية واستبعدي البديل وخليها من متجر واحد وبجودة عالية",
                "locked_product_ids": [self.prod_sweets_yer.id],
                "context": {
                    "occasion": "خطوبة",
                    "budget": "50000.00",
                    "currency": "YER",
                    "locked_product_ids": [self.prod_sweets_yer.id],
                },
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_post.call_count, 2)

        ext_ctx = res.data["extracted_context"]
        self.assertEqual(ext_ctx["locked_product_ids"], [self.prod_gift_yer.id])
        self.assertEqual(
            ext_ctx["excluded_product_ids"], [self.prod_alt_sweets_yer.id]
        )
        self.assertIs(ext_ctx["single_store_preferred"], True)
        self.assertEqual(ext_ctx["price_mode"], "premium")

        plan_payload = mock_post.call_args_list[1].kwargs["json"]
        self.assertEqual(
            plan_payload["excluded_product_ids"],
            [self.prod_alt_sweets_yer.id],
        )
        self.assertEqual(
            plan_payload["locked_product_ids"],
            [self.prod_sweets_yer.id, self.prod_gift_yer.id],
        )
        self.assertIs(plan_payload["single_store_preferred"], True)
        self.assertEqual(plan_payload["price_mode"], "premium")
        plan_candidate_ids = [c["product_id"] for c in plan_payload["candidates"]]
        self.assertIn(self.prod_sweets_yer.id, plan_candidate_ids)
        self.assertNotIn(self.prod_alt_sweets_yer.id, plan_candidate_ids)

        session_id = res.data["session_id"]
        session = CoordinatorSession.objects.get(pk=session_id)
        self.assertEqual(
            session.context["locked_product_ids"],
            [self.prod_sweets_yer.id, self.prod_gift_yer.id],
        )
        self.assertEqual(
            session.context["excluded_product_ids"],
            [self.prod_alt_sweets_yer.id],
        )
        self.assertIs(session.context["single_store_preferred"], True)
        self.assertEqual(session.context["price_mode"], "premium")

        detail_res = self.client.get(
            reverse(
                "coordinator-session-detail",
                kwargs={"session_id": session_id},
            )
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            detail_res.data["suggested_replies"],
            ["أرخص قليلاً", "اعتماد الباقة"],
        )
        self.assertEqual(
            detail_res.data["locked_product_ids"],
            [self.prod_sweets_yer.id, self.prod_gift_yer.id],
        )
        self.assertEqual(
            detail_res.data["excluded_product_ids"],
            [self.prod_alt_sweets_yer.id],
        )

    @patch("coordinator.gateway.requests.post")
    def test_transcribe_endpoint_success_validation_and_upstream_errors(
        self,
        mock_post,
    ):
        transcribe_url = reverse("coordinator-transcribe")

        # Valid audio upload succeeds with AllowAny
        audio_file = SimpleUploadedFile(
            "voice.webm",
            b"RIFF....WEBM_FAKE_AUDIO",
            content_type="audio/webm",
        )
        mock_post.return_value = self._mock_response(
            200,
            {"text": "أريد باقة خطوبة بـ 50000 يمني", "source": "gemini"},
        )
        ok_res = self.client.post(
            transcribe_url,
            {"audio": audio_file},
            format="multipart",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_res.data["text"], "أريد باقة خطوبة بـ 50000 يمني")
        self.assertEqual(ok_res.data["source"], "gemini")
        self.assertIn("audio", mock_post.call_args.kwargs["files"])

        # Non-audio extension is rejected cleanly
        bad_file = SimpleUploadedFile(
            "malware.exe",
            b"MZ...",
            content_type="application/octet-stream",
        )
        bad_res = self.client.post(
            transcribe_url,
            {"audio": bad_file},
            format="multipart",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Oversized audio (> 10 MB) is rejected
        big_audio = SimpleUploadedFile(
            "too-big.wav",
            b"0" * ((10 * 1024 * 1024) + 1),
            content_type="audio/wav",
        )
        big_res = self.client.post(
            transcribe_url,
            {"audio": big_audio},
            format="multipart",
        )
        self.assertEqual(big_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Upstream outage returns 503 safely
        mock_post.side_effect = requests.ConnectionError("upstream down")
        down_res = self.client.post(
            transcribe_url,
            {
                "audio": SimpleUploadedFile(
                    "voice.ogg",
                    b"OggS....",
                    content_type="audio/ogg",
                )
            },
            format="multipart",
        )
        self.assertEqual(down_res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

    @patch("coordinator.services.search_similar_product_images")
    @patch("coordinator.gateway.requests.post")
    def test_chat_multipart_image_visual_fallback_cost_estimation_and_session_preview(
        self,
        mock_post,
        mock_visual_search,
    ):
        # Image-search outage must NOT break coordinator chat
        mock_visual_search.side_effect = [
            RuntimeError("image-search down"),
            [{"product_id": self.prod_gift_yer.id, "score": 0.92}],
        ]
        budget_tiers = [
            {
                "tier": "economic",
                "label": "اقتصادية",
                "budget": "25000.00",
                "currency": "YER",
            },
            {
                "tier": "balanced",
                "label": "متوسطة",
                "budget": "45000.00",
                "currency": "YER",
            },
        ]
        mock_post.side_effect = [
            self._mock_response(
                200,
                {
                    "action": "chat",
                    "reply": "هذه تقديرات التكلفة المناسبة لـ 50 ضيفاً بناءً على منتجاتنا:",
                    "extracted_context": {
                        "occasion": "خطوبة",
                        "budget": None,
                        "currency": None,
                        "preferences": ["حلويات"],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                        "guest_count": 50,
                    },
                    "suggested_replies": ["اعتماد الباقة الاقتصادية"],
                    "budget_options": budget_tiers,
                    "guest_count": 50,
                    "plan": None,
                    "source": "gemini",
                },
            ),
            self._mock_response(
                200,
                {
                    "action": "chat",
                    "reply": "وجدت منتجات مشابهة للصورة المرفقة.",
                    "extracted_context": {
                        "occasion": "خطوبة",
                        "budget": None,
                        "currency": None,
                        "preferences": [],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                    },
                    "suggested_replies": [],
                    "budget_options": None,
                    "plan": None,
                    "source": "gemini",
                },
            ),
        ]

        img_buf = io.BytesIO()
        Image.new("RGB", (30, 30), color=(200, 120, 80)).save(
            img_buf, format="PNG"
        )
        img_buf.seek(0)
        uploaded_img = SimpleUploadedFile(
            "inspo.png",
            img_buf.getvalue(),
            content_type="image/png",
        )

        # Turn 1: multipart chat with image + JSON-encoded context + cost estimation without budget
        self._auth(self.customer)
        turn1 = self.client.post(
            reverse("coordinator-chat"),
            {
                "message": "كم تقدير تكلفة مناسبة خطوبة لعدد 50 ضيف مثل هذه الصورة؟",
                "history": json.dumps([]),
                "context": json.dumps({"occasion": "خطوبة"}),
                "image": uploaded_img,
            },
            format="multipart",
        )
        self.assertEqual(turn1.status_code, status.HTTP_200_OK)
        self.assertEqual(turn1.data["budget_options"], budget_tiers)
        self.assertEqual(turn1.data["guest_count"], 50)

        sent_1 = mock_post.call_args_list[0].kwargs["json"]
        self.assertTrue(sent_1["image_base64"])
        self.assertEqual(sent_1["image_mime_type"], "image/png")
        self.assertEqual(sent_1["visually_matched_product_ids"], [])
        # Cost estimation sample candidates (YER default) should be non-empty!
        self.assertGreater(len(sent_1["candidates"]), 0)

        session_id = turn1.data["session_id"]

        # Turn 2: working visual search passes visually_matched_product_ids
        img_buf_2 = io.BytesIO()
        Image.new("RGB", (24, 24), color=(100, 150, 210)).save(
            img_buf_2, format="JPEG"
        )
        img_buf_2.seek(0)
        turn2 = self.client.post(
            reverse("coordinator-chat"),
            {
                "session_id": session_id,
                "message": "وهذه صورة أخرى للهدية",
                "image": SimpleUploadedFile(
                    "gift.jpg",
                    img_buf_2.getvalue(),
                    content_type="image/jpeg",
                ),
            },
            format="multipart",
        )
        self.assertEqual(turn2.status_code, status.HTTP_200_OK)
        sent_2 = mock_post.call_args_list[1].kwargs["json"]
        self.assertEqual(sent_2["image_mime_type"], "image/jpeg")
        self.assertEqual(
            sent_2["visually_matched_product_ids"],
            [self.prod_gift_yer.id],
        )

        # Reopen session details -> metadata retains budget_options, guest_count, has_image & image_note
        detail_res = self.client.get(
            reverse(
                "coordinator-session-detail",
                kwargs={"session_id": session_id},
            )
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        first_user_msg = detail_res.data["messages"][0]
        first_assistant_msg = detail_res.data["messages"][1]
        self.assertTrue(first_user_msg["metadata"]["has_image"])
        self.assertTrue(first_user_msg["metadata"]["image_note"])
        self.assertEqual(
            first_assistant_msg["metadata"]["budget_options"],
            budget_tiers,
        )
        self.assertEqual(first_assistant_msg["metadata"]["guest_count"], 50)
        self.assertTrue(first_assistant_msg["metadata"]["has_image"])

        # Sessions sidebar list includes last_message_preview
        list_res = self.client.get(reverse("coordinator-session-list"))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            list_res.data["results"][0]["last_message_preview"],
            "وجدت منتجات مشابهة للصورة المرفقة.",
        )

        # When needs_plan_call executes with attached image & guest_count, forward both to /plan
        mock_visual_search.side_effect = None
        mock_visual_search.return_value = [
            {"product_id": self.prod_gift_yer.id, "score": 0.91}
        ]
        mock_post.side_effect = [
            self._mock_response(
                200,
                {
                    "action": "plan",
                    "reply": "جهزنا الباقة حسب الصورة وعدد الضيوف.",
                    "extracted_context": {
                        "occasion": "خطوبة",
                        "budget": "50000.00",
                        "currency": "YER",
                        "preferences": [],
                        "governorate_name": None,
                        "district_name": None,
                        "wants_reset_occasion": False,
                        "guest_count": 40,
                    },
                    "suggested_replies": [],
                    "plan": None,
                    "source": "gemini",
                },
            ),
            self._mock_response(
                200,
                {
                    "occasion": "خطوبة",
                    "summary": "باقة لـ 40 ضيفاً",
                    "selected_items": [
                        {
                            "slot_key": "gifts",
                            "slot_label": "هدايا",
                            "product_id": self.prod_gift_yer.id,
                            "geo_priority": "same_district",
                            "match_reason": "مطابق للصورة",
                            "score": 0.91,
                        }
                    ],
                    "unfilled_slots": [],
                    "source": "coordinator-service",
                },
            ),
        ]
        img_buf_3 = io.BytesIO()
        Image.new("RGB", (20, 20), color=(90, 90, 200)).save(
            img_buf_3, format="PNG"
        )
        img_buf_3.seek(0)
        plan_img_res = self.client.post(
            reverse("coordinator-chat"),
            {
                "session_id": session_id,
                "message": "اعتمادي 50000 ريال يمني لعدد 40 ضيف مع هذه الصورة",
                "image": SimpleUploadedFile(
                    "plan-ref.png",
                    img_buf_3.getvalue(),
                    content_type="image/png",
                ),
            },
            format="multipart",
        )
        self.assertEqual(plan_img_res.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_post.call_count, 4)
        forwarded_plan_payload = mock_post.call_args_list[3].kwargs["json"]
        self.assertEqual(
            forwarded_plan_payload["visually_matched_product_ids"],
            [self.prod_gift_yer.id],
        )
        self.assertEqual(forwarded_plan_payload["guest_count"], 40)

    @override_settings(AI_INTERNAL_TOKEN="speak-secret-token")
    @patch("coordinator.gateway.requests.post")
    def test_speak_endpoint_success_validation_and_upstream_errors(
        self,
        mock_post,
    ):
        speak_url = reverse("coordinator-speak")

        # Empty text rejected cleanly
        empty_res = self.client.post(
            speak_url,
            {"text": "   "},
            format="json",
        )
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid synthesis returns audio bytes with audio/mpeg and forwards internal token
        audio_resp = MagicMock()
        audio_resp.status_code = 200
        audio_resp.content = b"ID3_FAKE_MP3_STREAM"
        audio_resp.headers = {
            "Content-Type": "audio/mpeg; charset=binary",
            "X-TTS-Engine": "edge-tts",
        }
        mock_post.return_value = audio_resp

        ok_res = self.client.post(
            speak_url,
            {"text": "أهلاً بكم في المنسّق الذكي", "voice": "ar-SA-ZariyahNeural"},
            format="json",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_res.content, b"ID3_FAKE_MP3_STREAM")
        self.assertEqual(ok_res["Content-Type"], "audio/mpeg")
        self.assertEqual(ok_res["X-TTS-Engine"], "edge-tts")
        self.assertEqual(
            mock_post.call_args.kwargs["headers"]["X-Internal-Service-Key"],
            "speak-secret-token",
        )
        self.assertEqual(
            mock_post.call_args.kwargs["json"],
            {
                "text": "أهلاً بكم في المنسّق الذكي",
                "voice": "ar-SA-ZariyahNeural",
            },
        )

        # Outage & timeout return 503 and 504 without leaking secret
        mock_post.side_effect = requests.ConnectionError("speak down")
        down_res = self.client.post(
            speak_url,
            {"text": "اختبار انقطاع"},
            format="json",
        )
        self.assertEqual(
            down_res.status_code,
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
        self.assertNotIn("speak-secret-token", str(down_res.content))

        mock_post.side_effect = requests.Timeout("speak timeout")
        timeout_res = self.client.post(
            speak_url,
            {"text": "اختبار مهلة"},
            format="json",
        )
        self.assertEqual(
            timeout_res.status_code,
            status.HTTP_504_GATEWAY_TIMEOUT,
        )

    @patch("coordinator.services.search_similar_product_images")
    @patch("coordinator.gateway.requests.post")
    def test_chat_similar_products_platform_snapshot_voice_mode_and_session_rebuild(
        self,
        mock_post,
        mock_visual_search,
    ):
        from django.core.cache import cache

        cache.clear()
        mock_visual_search.return_value = [
            {
                "product_id": self.prod_gift_yer.id,
                "matched_image_id": 101,
                "similarity_score": 0.875,
            }
        ]
        mock_post.return_value = self._mock_response(
            200,
            {
                "action": "chat",
                "reply": "وجدت هدية مشابهة لصورتك في إب.",
                "extracted_context": {
                    "occasion": None,
                    "budget": None,
                    "currency": None,
                    "preferences": [],
                    "governorate_name": None,
                    "district_name": None,
                    "wants_reset_occasion": False,
                },
                "suggested_replies": [],
                "matched_product_ids": [self.prod_gift_yer.id],
                "image_match_mode": "visual_exact",
                "plan": None,
                "source": "gemini",
            },
        )

        img_buf = io.BytesIO()
        Image.new("RGB", (24, 24), color=(120, 60, 180)).save(
            img_buf, format="PNG"
        )
        img_buf.seek(0)

        self._auth(self.customer)
        res = self.client.post(
            reverse("coordinator-chat"),
            {
                "message": "ابحث لي عن هدية مثل هذه عند أسر الظهار",
                "voice_mode": "call",
                "image": SimpleUploadedFile(
                    "match.png",
                    img_buf.getvalue(),
                    content_type="image/png",
                ),
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["image_match_mode"], "visual_exact")
        self.assertEqual(len(res.data["similar_products"]), 1)
        sim_item = res.data["similar_products"][0]
        self.assertEqual(sim_item["id"], self.prod_gift_yer.id)
        self.assertAlmostEqual(sim_item["similarity_score"], 0.875, places=3)

        # Verify threshold 0.30 & top_k=10 passed to search_similar_product_images
        self.assertEqual(
            mock_visual_search.call_args.kwargs["score_threshold"],
            0.30,
        )
        self.assertEqual(mock_visual_search.call_args.kwargs["top_k"], 10)

        # Verify platform_snapshot & voice_mode sent to Raghad
        sent_payload = mock_post.call_args.kwargs["json"]
        self.assertEqual(sent_payload["voice_mode"], "call")
        snapshot = sent_payload["platform_snapshot"]
        self.assertIn("approved_stores", snapshot["stats"])
        self.assertIn("active_products", snapshot["stats"])
        self.assertIn("active_offers", snapshot["stats"])
        self.assertIn("active_campaigns", snapshot["stats"])
        self.assertTrue(len(snapshot["stores"]) >= 1)
        self.assertIn("owner_name", snapshot["stores"][0])
        self.assertIn("active_products_count", snapshot["stores"][0])
        self.assertTrue(len(snapshot["products"]) >= 1)

        # Verify saved session rebuilds live similar_products inside message metadata
        detail_res = self.client.get(
            reverse(
                "coordinator-session-detail",
                kwargs={"session_id": res.data["session_id"]},
            )
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        assistant_meta = detail_res.data["messages"][1]["metadata"]
        self.assertEqual(assistant_meta["image_match_mode"], "visual_exact")
        self.assertEqual(len(assistant_meta["similar_products"]), 1)
        self.assertEqual(
            assistant_meta["similar_products"][0]["id"],
            self.prod_gift_yer.id,
        )
        self.assertAlmostEqual(
            assistant_meta["similar_products"][0]["similarity_score"],
            0.875,
            places=3,
        )

        # Verify session.context saves visually_matched_product_ids and Turn 2 forwards them inside ai_context
        saved_session = CoordinatorSession.objects.get(pk=res.data["session_id"])
        self.assertEqual(
            saved_session.context["visually_matched_product_ids"],
            [self.prod_gift_yer.id],
        )

        mock_post.return_value = self._mock_response(
            200,
            {
                "action": "chat",
                "reply": "تم تجهيز طلب هذه المنتجات فقط.",
                "extracted_context": {
                    "occasion": None,
                    "budget": None,
                    "currency": None,
                    "preferences": [],
                    "governorate_name": None,
                    "district_name": None,
                    "wants_reset_occasion": False,
                },
                "suggested_replies": [],
                "plan": None,
                "source": "gemini",
            },
        )
        turn2 = self.client.post(
            reverse("coordinator-chat"),
            {
                "session_id": res.data["session_id"],
                "message": "طلب هذه المنتجات فقط",
            },
            format="json",
        )
        self.assertEqual(turn2.status_code, status.HTTP_200_OK)
        turn2_sent = mock_post.call_args.kwargs["json"]
        self.assertEqual(
            turn2_sent["context"]["visually_matched_product_ids"],
            [self.prod_gift_yer.id],
        )
