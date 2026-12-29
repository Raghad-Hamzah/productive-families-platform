from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.tokens import issue_tokens_for_user
from audit.models import AuditLog
from catalog.models import Category, Product
from locations.models import District, Governorate
from notifications.models import Notification
from orders.models import Order, OrderItem
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)
from stores.models import Store, StoreBlockedUser

from .models import (
    ProductComment,
    ProductFavorite,
    ProductLike,
    ProductReport,
)

User = get_user_model()


class InteractionsAPITests(APITestCase):
    def setUp(self):
        self.gov = Governorate.objects.create(name="إب", is_active=True)
        self.district = District.objects.create(
            governorate=self.gov,
            name="الظهار",
            is_active=True,
        )
        self.owner = User.objects.create_user(
            email="int-owner@example.com",
            full_name="Store Owner",
            district=self.district,
            password="StrongPassword123!",
        )
        self.user_a = User.objects.create_user(
            email="int-a@example.com",
            full_name="User A",
            district=self.district,
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            email="int-b@example.com",
            full_name="User B",
            district=self.district,
            password="StrongPassword123!",
        )
        self.blocked_user = User.objects.create_user(
            email="int-blocked@example.com",
            full_name="Blocked User",
            district=self.district,
            password="StrongPassword123!",
        )
        self.moderator = User.objects.create_user(
            email="int-mod@example.com",
            full_name="Moderator",
            district=self.district,
            password="StrongPassword123!",
        )
        self.superuser = User.objects.create_user(
            email="int-super@example.com",
            full_name="Super User",
            district=self.district,
            password="StrongPassword123!",
            is_superuser=True,
        )

        self.store = Store.objects.create(
            owner=self.owner,
            name="متجر التفاعلات",
            district=self.district,
            status=Store.Status.APPROVED,
            is_active=True,
        )
        StoreBlockedUser.objects.create(
            store=self.store,
            user=self.blocked_user,
            blocked_by=self.owner,
            reason="حظر اختباري",
        )

        self.category = Category.objects.create(name="مخبوزات", is_active=True)
        self.product_1 = Product.objects.create(
            store=self.store,
            category=self.category,
            name="كعك بلدي",
            price=Decimal("30.00"),
            currency=Product.Currency.SAR,
            quantity=10,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.product_2 = Product.objects.create(
            store=self.store,
            category=self.category,
            name="خبز طاوة",
            price=Decimal("1500.00"),
            currency=Product.Currency.YER,
            quantity=8,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            is_active=True,
        )
        self.draft_product = Product.objects.create(
            store=self.store,
            category=self.category,
            name="منتج مسودة",
            price=Decimal("20.00"),
            currency=Product.Currency.SAR,
            quantity=3,
            availability_status=Product.AvailabilityStatus.DRAFT,
            is_active=True,
        )

    def _auth_jwt(self, user, admin_2fa_verified=False):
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
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    def test_favorites_separation_from_likes_and_guest_sync(self):
        fav_list_url = reverse("favorite-list")
        sync_url = reverse("favorite-sync")
        fav_1_url = reverse(
            "product-favorite",
            kwargs={"product_id": self.product_1.id},
        )

        self.assertEqual(
            self.client.get(fav_list_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(fav_1_url, {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.client.force_authenticate(user=self.user_a)
        add_resp = self.client.post(fav_1_url, {}, format="json")
        self.assertEqual(add_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(add_resp.data["is_favorited"])
        # المفضلة منفصلة تماماً عن الإعجاب
        self.assertFalse(
            ProductLike.objects.filter(
                user=self.user_a,
                product=self.product_1,
            ).exists()
        )

        sync_resp = self.client.post(
            sync_url,
            {
                "product_ids": [
                    self.product_1.id,
                    self.product_2.id,
                    self.product_2.id,
                    self.draft_product.id,
                    999999,
                ]
            },
            format="json",
        )
        self.assertEqual(sync_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(sync_resp.data["synced_count"], 1)
        self.assertEqual(sync_resp.data["already_favorited_count"], 1)
        self.assertEqual(
            sync_resp.data["skipped_ids"],
            [self.draft_product.id, 999999],
        )
        self.assertEqual(sync_resp.data["total_favorites"], 2)

        list_resp = self.client.get(fav_list_url)
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 2)

        # أرشفة منتج تُخفيه تلقائياً من قائمة المفضلة
        self.product_2.availability_status = Product.AvailabilityStatus.ARCHIVED
        self.product_2.save(update_fields=["availability_status"])
        list_after_archive = self.client.get(fav_list_url)
        self.assertEqual(list_after_archive.data["count"], 1)
        self.assertEqual(
            list_after_archive.data["results"][0]["id"],
            self.product_1.id,
        )

        del_resp = self.client.delete(fav_1_url)
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(del_resp.data["is_favorited"])
        self.assertFalse(
            ProductFavorite.objects.filter(
                user=self.user_a,
                product=self.product_1,
            ).exists()
        )

    def test_product_likes_live_count_and_no_notifications(self):
        like_url = reverse(
            "product-like",
            kwargs={"product_id": self.product_1.id},
        )
        self.assertEqual(
            self.client.post(like_url, {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.client.force_authenticate(user=self.user_a)
        resp_a = self.client.post(like_url, {}, format="json")
        self.assertEqual(resp_a.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp_a.data["likes_count"], 1)

        self.client.force_authenticate(user=self.user_b)
        resp_b = self.client.post(like_url, {}, format="json")
        self.assertEqual(resp_b.data["likes_count"], 2)

        unlike_a = self.client.delete(like_url)
        self.assertEqual(unlike_a.status_code, status.HTTP_200_OK)
        self.assertFalse(unlike_a.data["is_liked"])
        self.assertEqual(unlike_a.data["likes_count"], 1)
        self.assertEqual(Notification.objects.count(), 0)

    def test_store_follow_prevents_owner_and_blocked_user(self):
        follow_url = reverse(
            "store-follow",
            kwargs={"store_id": self.store.id},
        )
        following_url = reverse("store-following-list")

        self.client.force_authenticate(user=self.owner)
        self.assertEqual(
            self.client.post(follow_url, {}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.client.force_authenticate(user=self.blocked_user)
        self.assertEqual(
            self.client.post(follow_url, {}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.user_a)
        ok_follow = self.client.post(follow_url, {}, format="json")
        self.assertEqual(ok_follow.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ok_follow.data["followers_count"], 1)

        following_resp = self.client.get(following_url)
        self.assertEqual(following_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in following_resp.data["results"]],
            [self.store.id],
        )

        self.client.delete(follow_url)
        self.assertEqual(self.client.get(following_url).data["count"], 0)

    def test_comments_blocks_forbidden_fields_and_moderator_delete_with_reports(
        self,
    ):
        comments_url = reverse(
            "product-comment-list-create",
            kwargs={"product_id": self.product_1.id},
        )

        # المحظور يُرفض عند التعليق
        self.client.force_authenticate(user=self.blocked_user)
        self.assertEqual(
            self.client.post(
                comments_url,
                {"comment": "محظور"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # غير المشتري يُرفض عند محاولة التعليق حتى لو لم يكن محظوراً (403)
        self.client.force_authenticate(user=self.user_a)
        no_order_resp = self.client.post(
            comments_url,
            {"comment": "تعليق بدون شراء"},
            format="json",
        )
        self.assertEqual(no_order_resp.status_code, status.HTTP_403_FORBIDDEN)

        # وجود طلب غير مكتمل لا يكفي للتعليق
        pending_order = Order.objects.create(
            order_number="ORD-COMMENT-PENDING",
            customer=self.user_a,
            store=self.store,
            currency="SAR",
            total_amount=Decimal("25.00"),
            status=Order.Status.PENDING,
            delivery_address={
                "recipient_name": "User A",
                "governorate_id": self.gov.id,
                "district_id": self.district.id,
                "address_line": "Ibb",
            },
        )
        OrderItem.objects.create(
            order=pending_order,
            product=self.product_1,
            product_name_snapshot=self.product_1.name,
            unit_price=Decimal("25.00"),
            currency="SAR",
            quantity=1,
            subtotal=Decimal("25.00"),
        )
        self.assertEqual(
            self.client.post(
                comments_url,
                {"comment": "الطلب لم يكتمل بعد"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # إكمال الطلب يُفعّل إمكانية التعليق ويثبت المشتري الموثق
        pending_order.status = Order.Status.COMPLETED
        pending_order.save(update_fields=["status"])

        # رفض حقول النجوم والتقييم حتى مع اكتمال الشراء
        self.assertEqual(
            self.client.post(
                comments_url,
                {"comment": "ممتاز", "rating": 5},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        c1_resp = self.client.post(
            comments_url,
            {"comment": "منتج رائع وطازج"},
            format="json",
        )
        self.assertEqual(c1_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(c1_resp.data["is_verified_buyer"])
        self.assertNotIn("rating", c1_resp.data)
        c1_id = c1_resp.data["id"]

        # تحقق من can_comment للمشتري مقابل الزائر
        auth_comments = self.client.get(comments_url)
        self.assertTrue(auth_comments.data["can_comment"])
        prod_detail = self.client.get(
            reverse("product-detail", kwargs={"product_id": self.product_1.id})
        )
        self.assertTrue(prod_detail.data["can_comment"])

        # الزائر يقرأ التعليقات (can_comment=False)
        self.client.force_authenticate(user=None)
        public_comments = self.client.get(comments_url)
        self.assertEqual(public_comments.status_code, status.HTTP_200_OK)
        self.assertEqual(public_comments.data["count"], 1)
        self.assertFalse(public_comments.data["can_comment"])

        # بلاغ على التعليق ثم حذف التعليق من المشرف المخول + 2FA
        self.client.force_authenticate(user=self.user_b)
        report_comment = self.client.post(
            reverse("report-create"),
            {
                "comment_id": c1_id,
                "reason": "offensive_comment",
                "description": "مخالف",
            },
            format="json",
        )
        self.assertEqual(report_comment.status_code, status.HTTP_201_CREATED)

        del_c1_url = reverse(
            "product-comment-delete",
            kwargs={"product_id": self.product_1.id, "comment_id": c1_id},
        )
        self.assertEqual(
            self.client.delete(del_c1_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        SupervisorPermission.objects.create(
            user=self.moderator,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_COMMENTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.moderator,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        self.client.force_authenticate(user=None)
        self._auth_jwt(self.moderator, admin_2fa_verified=False)
        self.assertEqual(
            self.client.delete(del_c1_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_jwt(self.moderator, admin_2fa_verified=True)
        mod_del = self.client.delete(del_c1_url)
        self.assertEqual(mod_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ProductComment.objects.filter(pk=c1_id).exists())
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.moderator,
                action="delete_product_comment",
                target_id=c1_id,
            ).exists()
        )

    def test_reports_duplicate_409_and_admin_review_with_audit_log(self):
        reports_url = reverse("report-create")
        self.client.force_authenticate(user=self.user_a)

        first_resp = self.client.post(
            reports_url,
            {
                "product_id": self.product_1.id,
                "reason": "wrong_information",
                "description": "الوصف غير دقيق",
            },
            format="json",
        )
        self.assertEqual(first_resp.status_code, status.HTTP_201_CREATED)
        report_id = first_resp.data["id"]

        dup_resp = self.client.post(
            reports_url,
            {
                "product_id": self.product_1.id,
                "reason": "fake_product",
            },
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_409_CONFLICT)

        SupervisorPermission.objects.create(
            user=self.moderator,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_REPORTS,
            granted_by=self.superuser,
            is_active=True,
        )
        TwoFactorAuth.objects.create(
            user=self.moderator,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )

        admin_list_url = reverse("admin-report-list")
        admin_review_url = reverse(
            "admin-report-review",
            kwargs={"report_id": report_id},
        )

        self.client.force_authenticate(user=None)
        self._auth_jwt(self.moderator, admin_2fa_verified=False)
        self.assertEqual(
            self.client.get(admin_list_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self._auth_jwt(self.moderator, admin_2fa_verified=True)
        list_resp = self.client.get(admin_list_url, {"status": "pending"})
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(list_resp.data["count"], 1)

        reject_no_note = self.client.post(
            admin_review_url,
            {"status": "rejected"},
            format="json",
        )
        self.assertEqual(
            reject_no_note.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        resolve_resp = self.client.post(
            admin_review_url,
            {"status": "resolved", "review_note": "تمت المعالجة"},
            format="json",
        )
        self.assertEqual(resolve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resolve_resp.data["status"],
            ProductReport.Status.RESOLVED,
        )
        self.assertTrue(
            AuditLog.objects.filter(
                actor=self.moderator,
                action="review_product_report",
                target_id=report_id,
            ).exists()
        )
        self.assertEqual(
            self.client.post(
                admin_review_url,
                {"status": "rejected", "review_note": "متأخر"},
                format="json",
            ).status_code,
            status.HTTP_409_CONFLICT,
        )

    def test_abusive_behavior_reason_and_five_pending_reports_alert(self):
        # Enable 2FA on superuser so admin stores endpoint can be inspected
        TwoFactorAuth.objects.create(
            user=self.superuser,
            secret="JBSWY3DPEHPK3PXP",
            is_enabled=True,
        )
        SupervisorPermission.objects.get_or_create(
            user=self.moderator,
            permission_code=SupervisorPermission.PermissionCode.MANAGE_REPORTS,
            defaults={"granted_by": self.superuser, "is_active": True},
        )
        TwoFactorAuth.objects.get_or_create(
            user=self.moderator,
            defaults={"secret": "JBSWY3DPEHPK3PXP", "is_enabled": True},
        )

        report_url = reverse("report-create")
        self._auth_jwt(self.user_a)
        res = self.client.post(
            report_url,
            {
                "product_id": self.product_1.id,
                "reason": ProductReport.Reason.ABUSIVE_BEHAVIOR,
                "description": "ألفاظ غير لائقة",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            res.data["reason"],
            ProductReport.Reason.ABUSIVE_BEHAVIOR,
        )
        first_report_id = res.data["id"]

        # Create 4 more distinct users reporting products on self.store -> total 5 pending
        for idx in range(4):
            reporter = User.objects.create_user(
                email=f"reporter-{idx}@example.com",
                full_name=f"Reporter {idx}",
                district=self.district,
                password="StrongPassword123!",
            )
            ProductReport.objects.create(
                product=self.product_2,
                reported_by=reporter,
                reason=ProductReport.Reason.FAKE_PRODUCT,
                status=ProductReport.Status.PENDING,
            )

        # Store remains approved/active without automatic suspension
        self.store.refresh_from_db()
        self.assertEqual(self.store.status, Store.Status.APPROVED)
        self.assertTrue(self.store.is_active)

        # Admin Reports includes store_pending_reports_count=5 and has_report_alert=True
        self._auth_jwt(self.moderator, admin_2fa_verified=True)
        reports_resp = self.client.get(
            reverse("admin-report-list"),
            {"status": "pending"},
        )
        self.assertEqual(reports_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reports_resp.data["count"], 5)
        self.assertEqual(
            reports_resp.data["results"][0]["store_pending_reports_count"],
            5,
        )
        self.assertTrue(reports_resp.data["results"][0]["has_report_alert"])

        # Admin Stores exposes pending_reports_count=5 and has_report_alert=True
        self._auth_jwt(self.superuser, admin_2fa_verified=True)
        stores_resp = self.client.get(reverse("admin-store-list"))
        self.assertEqual(stores_resp.status_code, status.HTTP_200_OK)
        store_row = next(
            item
            for item in stores_resp.data["results"]
            if item["id"] == self.store.id
        )
        self.assertEqual(store_row["pending_reports_count"], 5)
        self.assertTrue(store_row["has_report_alert"])

        # Resolving one report drops pending count below 5 -> alert becomes False
        self._auth_jwt(self.moderator, admin_2fa_verified=True)
        review_resp = self.client.post(
            reverse("admin-report-review", kwargs={"report_id": first_report_id}),
            {"status": "resolved", "review_note": "تم التحقق"},
            format="json",
        )
        self.assertEqual(review_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(review_resp.data["store_pending_reports_count"], 4)
        self.assertFalse(review_resp.data["has_report_alert"])

    def test_product_like_returns_store_likes_count_and_following_stores_counts(
        self,
    ):
        self._auth_jwt(self.user_a)
        like_url_1 = reverse(
            "product-like", kwargs={"product_id": self.product_1.id}
        )
        like_url_2 = reverse(
            "product-like", kwargs={"product_id": self.product_2.id}
        )
        follow_url = reverse(
            "store-follow", kwargs={"store_id": self.store.id}
        )

        res1 = self.client.post(like_url_1, {}, format="json")
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res1.data["store_id"], self.store.id)
        self.assertEqual(res1.data["store_likes_count"], 1)

        res2 = self.client.post(like_url_2, {}, format="json")
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res2.data["store_likes_count"], 2)

        self.assertEqual(
            self.client.post(follow_url, {}, format="json").status_code,
            status.HTTP_201_CREATED,
        )
        following_res = self.client.get(reverse("store-following-list"))
        self.assertEqual(following_res.status_code, status.HTTP_200_OK)
        self.assertEqual(following_res.data["count"], 1)
        row = following_res.data["results"][0]
        self.assertEqual(row["followers_count"], 1)
        self.assertEqual(row["likes_count"], 2)

        del_res = self.client.delete(like_url_1)
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertEqual(del_res.data["store_id"], self.store.id)
        self.assertEqual(del_res.data["store_likes_count"], 1)