from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Count, OuterRef, Prefetch, Q, Subquery
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import PasswordResetOTP, User
from accounts.serializers import MessageDetailSerializer, UserSessionSerializer
from accounts.services import issue_email_otp, verify_and_consume_email_otp
from accounts.tokens import issue_tokens_for_user
from audit.services import record_audit_log
from config.exceptions import ConflictError
from notifications.models import Notification
from stores.analytics import (
    compute_platform_analytics_metrics,
    fetch_platform_insights,
)
from stores.serializers import AnalyticsInsightsSerializer

from .models import AdminPanelSecurity, SupervisorPermission, TwoFactorAuth
from .permissions import (
    has_admin_permission,
    has_admin_permission_with_2fa,
    is_admin_panel_verified_for_request,
    is_two_factor_verified_for_request,
)
from .serializers import (
    AdminOrderSummarySerializer,
    AdminPasswordAuthResponseSerializer,
    AdminPasswordChangeResponseSerializer,
    AdminPasswordChangeSerializer,
    AdminPasswordResetConfirmSerializer,
    AdminPasswordResetRequestResponseSerializer,
    AdminPasswordSetupSerializer,
    AdminPasswordStatusSerializer,
    AdminPasswordVerifyResponseSerializer,
    AdminPasswordVerifySerializer,
    AdminPlatformAnalyticsResponseSerializer,
    AdminPlatformMetricsFlatResponseSerializer,
    AdminPlatformMetricsSerializer,
    AdminStoreEmployeeListSerializer,
    AdminUserListSerializer,
    AdminUserStatusUpdateSerializer,
    SupervisorPermissionCreateSerializer,
    SupervisorPermissionSerializer,
    SupervisorPermissionUpdateSerializer,
    TwoFactorChallengeCreateSerializer,
    TwoFactorChallengeResponseSerializer,
    TwoFactorCodeSerializer,
    TwoFactorEnableResponseSerializer,
    TwoFactorSetupResponseSerializer,
    TwoFactorVerifyResponseSerializer,
    TwoFactorVerifySerializer,
)
from .services import (
    create_two_factor_challenge,
    enable_two_factor_for_user,
    setup_two_factor_for_user,
    verify_totp_code,
    verify_two_factor_challenge,
)


def _require_admin_role(user):
    if not has_admin_permission(user):
        raise PermissionDenied(
            "هذا المسار مخصص للمدير الرئيسي أو المشرفين ذوي الصلاحيات الإدارية الفعالة فقط."
        )


def _require_admin_with_2fa(request):
    _require_admin_role(request.user)
    if not is_admin_panel_verified_for_request(request):
        raise PermissionDenied(
            "يتطلب هذا المسار التحقق من كلمة سر لوحة الإدارة أولاً."
        )


def _require_superuser_with_2fa(request):
    if not request.user.is_superuser:
        raise PermissionDenied(
            "إدارة صلاحيات المشرفين مقتصرة على المدير الرئيسي فقط."
        )
    if not is_admin_panel_verified_for_request(request):
        raise PermissionDenied(
            "يتطلب هذا المسار التحقق من كلمة سر لوحة الإدارة للمدير الرئيسي أولاً."
        )


def _notify_promoted_supervisor(permission):
    target_user = permission.user
    has_sec = AdminPanelSecurity.objects.filter(user=target_user).exists()
    body = (
        f"تم منحك صلاحية إدارية جديدة في منصة سوق الأسر المنتجة: "
        f"{permission.permission_code}.\n\n"
        "لدخول لوحة الإدارة:\n"
        "1. سجّل دخول لوحة الإدارة بكلمة سر لوحة الإدارة عبر /api/v1/admin/password/verify"
        + (" (ويُطلب منك تغيير كلمة المرور المبدئية بعد الدخول الأول)." if has_sec else " (أو أنشئها عبر /api/v1/admin/password/setup).")
        + "\n2. يُنصح بتفعيل المصادقة الثنائية (2FA) عبر /api/v1/admin/2fa/setup و/api/v1/admin/2fa/enable لتأمين استعادة كلمة سر الإدارة."
    )
    Notification.objects.create(
        recipient=target_user,
        notification_type=Notification.NotificationType.ADMIN_NOTICE,
        title="ترقية صلاحيات الإدارة",
        body=body,
        related_object_type="SupervisorPermission",
        related_object_id=permission.id,
    )
    return body


class AdminTwoFactorSetupView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin 2FA"],
        summary="إعداد المصادقة الثنائية (TOTP) لأول مرة",
        request=None,
        responses={200: TwoFactorSetupResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        try:
            two_factor, provisioning_uri, raw_secret = setup_two_factor_for_user(
                request.user
            )
        except DjangoValidationError as exc:
            raise ConflictError(exc.messages[0]) from exc

        record_audit_log(
            actor=request.user,
            action="setup_2fa",
            target_type="TwoFactorAuth",
            target_id=two_factor.id,
            metadata={"method": two_factor.method},
            request=request,
        )

        return Response(
            {
                "method": two_factor.method,
                "provisioning_uri": provisioning_uri,
                "manual_secret": raw_secret,
                "is_enabled": False,
            },
            status=status.HTTP_200_OK,
        )


class AdminTwoFactorEnableView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin 2FA"],
        summary="تفعيل المصادقة الثنائية بعد التحقق من رمز TOTP",
        request=TwoFactorCodeSerializer,
        responses={200: TwoFactorEnableResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        serializer = TwoFactorCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            two_factor = enable_two_factor_for_user(
                request.user,
                serializer.validated_data["code"],
            )
        except DjangoValidationError as exc:
            record_audit_log(
                actor=request.user,
                action="enable_2fa_failed",
                target_type="TwoFactorAuth",
                metadata={"reason": exc.messages[0]},
                request=request,
            )
            raise serializers.ValidationError({"code": exc.messages}) from exc

        record_audit_log(
            actor=request.user,
            action="enable_2fa",
            target_type="TwoFactorAuth",
            target_id=two_factor.id,
            metadata={"method": two_factor.method},
            request=request,
        )

        is_pw_verified = is_admin_panel_verified_for_request(request)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=True,
            admin_password_verified=is_pw_verified,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "is_enabled": True,
                "admin_two_factor_verified": True,
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": True,
                        "force_admin_password_verified": is_pw_verified,
                    },
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminTwoFactorChallengeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin 2FA"],
        summary="إنشاء تحدي تحقق ثنائي لدخول لوحة الإدارة",
        request=TwoFactorChallengeCreateSerializer,
        responses={201: TwoFactorChallengeResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        serializer = TwoFactorChallengeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            challenge = create_two_factor_challenge(
                request.user,
                purpose=serializer.validated_data["purpose"],
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": exc.messages[0]}) from exc

        record_audit_log(
            actor=request.user,
            action="create_2fa_challenge",
            target_type="TwoFactorChallenge",
            target_id=challenge.id,
            metadata={"purpose": challenge.purpose},
            request=request,
        )

        return Response(
            {
                "challenge_id": challenge.id,
                "purpose": challenge.purpose,
                "method": TwoFactorAuth.Method.TOTP,
                "expires_at": challenge.expires_at,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminTwoFactorVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin 2FA"],
        summary="التحقق من رمز 2FA وإصدار رمز وصول إداري مُتحقَّق",
        request=TwoFactorVerifySerializer,
        responses={200: TwoFactorVerifyResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        serializer = TwoFactorVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        challenge_id = serializer.validated_data["challenge_id"]
        code = serializer.validated_data["code"]

        try:
            challenge = verify_two_factor_challenge(
                request.user,
                challenge_id=challenge_id,
                code=code,
            )
        except DjangoValidationError as exc:
            record_audit_log(
                actor=request.user,
                action="verify_2fa_failed",
                target_type="TwoFactorChallenge",
                target_id=challenge_id,
                metadata={"reason": exc.messages[0]},
                request=request,
            )
            raise serializers.ValidationError({"code": exc.messages}) from exc

        record_audit_log(
            actor=request.user,
            action="verify_2fa_success",
            target_type="TwoFactorChallenge",
            target_id=challenge.id,
            metadata={"purpose": challenge.purpose},
            request=request,
        )

        is_pw_verified = is_admin_panel_verified_for_request(request)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=True,
            admin_password_verified=is_pw_verified,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "admin_two_factor_verified": True,
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": True,
                        "force_admin_password_verified": is_pw_verified,
                    },
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminPasswordStatusView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="التحقق من حالة إعداد كلمة سر لوحة الإدارة المستقلة",
        responses={200: AdminPasswordStatusSerializer},
    )
    def get(self, request):
        _require_admin_role(request.user)

        sec = AdminPanelSecurity.objects.filter(user=request.user).first()
        has_password = sec is not None
        must_change = bool(sec.must_change_password) if sec is not None else False
        token = getattr(request, "auth", None)
        is_verified = bool(
            has_password
            and token is not None
            and hasattr(token, "get")
            and token.get("admin_password_verified", False)
        )
        return Response(
            {
                "has_admin_password": has_password,
                "admin_password_verified": is_verified,
                "must_change_admin_password": must_change,
            },
            status=status.HTTP_200_OK,
        )


class AdminPasswordSetupView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="إعداد كلمة سر لوحة الإدارة المستقلة لأول مرة",
        request=AdminPasswordSetupSerializer,
        responses={201: AdminPasswordAuthResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        if AdminPanelSecurity.objects.filter(user=request.user).exists():
            raise ConflictError(
                "تم إعداد كلمة سر لوحة الإدارة مسبقاً. استخدم مسار التحقق أو التغيير."
            )

        serializer = AdminPasswordSetupSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            sec = AdminPanelSecurity.objects.create(
                user=request.user,
                admin_password_hash=make_password(
                    serializer.validated_data["admin_password"]
                ),
                must_change_password=False,
            )
            record_audit_log(
                actor=request.user,
                action="setup_admin_password",
                target_type="AdminPanelSecurity",
                target_id=sec.id,
                request=request,
            )

        is_2fa_verified = is_two_factor_verified_for_request(request)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=is_2fa_verified,
            admin_password_verified=True,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "has_admin_password": True,
                "admin_password_verified": True,
                "must_change_admin_password": False,
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": is_2fa_verified,
                        "force_admin_password_verified": True,
                    },
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminPasswordVerifyView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="التحقق من كلمة سر لوحة الإدارة المستقلة وتوثيق جلسة الإدارة",
        request=AdminPasswordVerifySerializer,
        responses={200: AdminPasswordVerifyResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        sec = AdminPanelSecurity.objects.filter(user=request.user).first()
        if sec is None:
            raise serializers.ValidationError(
                {"admin_password": ["لم يتم إعداد كلمة سر لوحة الإدارة بعد."]}
            )

        serializer = AdminPasswordVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        if not check_password(
            serializer.validated_data["admin_password"],
            sec.admin_password_hash,
        ):
            record_audit_log(
                actor=request.user,
                action="verify_admin_password_failed",
                target_type="AdminPanelSecurity",
                target_id=sec.id,
                request=request,
            )
            raise serializers.ValidationError(
                {"admin_password": ["كلمة سر لوحة الإدارة غير صحيحة."]}
            )

        record_audit_log(
            actor=request.user,
            action="verify_admin_password_success",
            target_type="AdminPanelSecurity",
            target_id=sec.id,
            request=request,
        )

        is_2fa_verified = is_two_factor_verified_for_request(request)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=is_2fa_verified,
            admin_password_verified=True,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "admin_password_verified": True,
                "must_change_admin_password": bool(sec.must_change_password),
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": is_2fa_verified,
                        "force_admin_password_verified": True,
                    },
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminPasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="تغيير كلمة سر لوحة الإدارة المستقلة",
        request=AdminPasswordChangeSerializer,
        responses={200: AdminPasswordChangeResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        sec = AdminPanelSecurity.objects.filter(user=request.user).first()
        if sec is None:
            raise serializers.ValidationError(
                {"detail": "لم يتم إعداد كلمة سر لوحة الإدارة بعد."}
            )

        serializer = AdminPasswordChangeSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        if not check_password(
            serializer.validated_data["current_admin_password"],
            sec.admin_password_hash,
        ):
            record_audit_log(
                actor=request.user,
                action="change_admin_password_failed",
                target_type="AdminPanelSecurity",
                target_id=sec.id,
                request=request,
            )
            raise serializers.ValidationError(
                {"current_admin_password": ["كلمة سر الإدارة الحالية غير صحيحة."]}
            )

        with transaction.atomic():
            sec.admin_password_hash = make_password(
                serializer.validated_data["new_admin_password"]
            )
            sec.must_change_password = False
            sec.save(
                update_fields=[
                    "admin_password_hash",
                    "must_change_password",
                    "updated_at",
                ]
            )
            record_audit_log(
                actor=request.user,
                action="change_admin_password",
                target_type="AdminPanelSecurity",
                target_id=sec.id,
                request=request,
            )

        is_2fa_verified = is_two_factor_verified_for_request(request)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=is_2fa_verified,
            admin_password_verified=True,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "detail": "تم تغيير كلمة سر لوحة الإدارة بنجاح.",
                "has_admin_password": True,
                "admin_password_verified": True,
                "must_change_admin_password": False,
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": is_2fa_verified,
                        "force_admin_password_verified": True,
                    },
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminPasswordResetRequestView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="طلب رمز OTP بريدي لإعادة تعيين كلمة سر لوحة الإدارة",
        request=None,
        responses={200: AdminPasswordResetRequestResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        issue_email_otp(
            user=request.user,
            purpose=PasswordResetOTP.Purpose.ADMIN_RESET,
            subject="إعادة تعيين كلمة سر لوحة الإدارة — سوق الأسر المنتجة",
            body_intro="تم استلام طلب لإعادة تعيين كلمة سر لوحة الإدارة المستقلة.",
        )
        record_audit_log(
            actor=request.user,
            action="request_admin_password_reset",
            target_type="User",
            target_id=request.user.id,
            request=request,
        )
        has_two_factor_enabled = TwoFactorAuth.objects.filter(
            user=request.user,
            is_enabled=True,
        ).exists()
        return Response(
            {
                "detail": (
                    "تم إرسال رمز التحقق لإعادة تعيين كلمة سر لوحة الإدارة إلى بريدك الإلكتروني."
                ),
                "has_two_factor_enabled": has_two_factor_enabled,
            },
            status=status.HTTP_200_OK,
        )


class AdminPasswordResetView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Password"],
        summary="إعادة تعيين كلمة سر لوحة الإدارة (OTP البريدي + 2FA أو تأكيد الحساب)",
        request=AdminPasswordResetConfirmSerializer,
        responses={200: AdminPasswordAuthResponseSerializer},
    )
    def post(self, request):
        _require_admin_role(request.user)

        serializer = AdminPasswordResetConfirmSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        otp_code = serializer.validated_data["otp_code"]
        totp_code = serializer.validated_data.get("totp_code", "")
        account_password = serializer.validated_data.get("account_password", "")
        new_admin_password = serializer.validated_data["new_admin_password"]

        two_factor = TwoFactorAuth.objects.filter(
            user=request.user,
            is_enabled=True,
        ).first()

        def _validate_second_factor():
            if two_factor is not None:
                if not totp_code:
                    raise DjangoValidationError(
                        {
                            "totp_code": (
                                "يتطلب هذا الحساب إدخال رمز المصادقة الثنائية (2FA)."
                            )
                        }
                    )
                if not verify_totp_code(two_factor.secret, totp_code):
                    raise DjangoValidationError(
                        {"totp_code": "رمز المصادقة الثنائية غير صحيح."}
                    )
                return

            if not request.user.has_usable_password():
                raise DjangoValidationError(
                    {
                        "totp_code": (
                            "يرجى تفعيل المصادقة الثنائية (2FA) أولاً أو تعيين كلمة مرور للحساب لإتمام الاستعادة."
                        )
                    }
                )
            if not account_password:
                raise DjangoValidationError(
                    {
                        "account_password": (
                            "بما أن المصادقة الثنائية غير مفعلة، يرجى إدخال كلمة مرور الحساب العادي للتأكيد."
                        )
                    }
                )
            if not request.user.check_password(account_password):
                raise DjangoValidationError(
                    {"account_password": "كلمة مرور الحساب غير صحيحة."}
                )

        try:
            verify_and_consume_email_otp(
                user=request.user,
                purpose=PasswordResetOTP.Purpose.ADMIN_RESET,
                otp_code=otp_code,
                extra_validator=_validate_second_factor,
            )
        except DjangoValidationError as exc:
            record_audit_log(
                actor=request.user,
                action="reset_admin_password_failed",
                target_type="User",
                target_id=request.user.id,
                metadata={"errors": exc.message_dict},
                request=request,
            )
            raise serializers.ValidationError(exc.message_dict) from exc

        with transaction.atomic():
            sec, _ = AdminPanelSecurity.objects.update_or_create(
                user=request.user,
                defaults={
                    "admin_password_hash": make_password(new_admin_password),
                    "must_change_password": False,
                },
            )
            record_audit_log(
                actor=request.user,
                action="reset_admin_password",
                target_type="AdminPanelSecurity",
                target_id=sec.id,
                request=request,
            )

        verified_2fa = bool(two_factor is not None)
        tokens = issue_tokens_for_user(
            request.user,
            admin_2fa_verified=verified_2fa,
            admin_password_verified=True,
        )
        user = User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )
        return Response(
            {
                "has_admin_password": True,
                "admin_password_verified": True,
                "must_change_admin_password": False,
                **tokens,
                "user": UserSessionSerializer(
                    user,
                    context={
                        "request": request,
                        "force_admin_2fa_verified": verified_2fa,
                        "force_admin_password_verified": True,
                    },
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminSupervisorPermissionListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SupervisorPermissionSerializer

    def get_queryset(self):
        _require_superuser_with_2fa(self.request)

        queryset = SupervisorPermission.objects.select_related(
            "user",
            "granted_by",
        )

        user_id = self.request.query_params.get("user_id", "").strip()
        if user_id:
            try:
                parsed_user_id = int(user_id)
            except ValueError as exc:
                raise serializers.ValidationError(
                    {"user_id": "يجب أن يكون user_id رقماً صحيحاً."}
                ) from exc
            queryset = queryset.filter(user_id=parsed_user_id)

        permission_code = self.request.query_params.get(
            "permission_code",
            "",
        ).strip()
        if permission_code:
            if permission_code not in set(
                SupervisorPermission.PermissionCode.values
            ):
                raise serializers.ValidationError(
                    {"permission_code": "رمز الصلاحية غير معتمد."}
                )
            queryset = queryset.filter(permission_code=permission_code)

        is_active = self.request.query_params.get("is_active", "").strip().lower()
        if is_active in {"true", "false"}:
            queryset = queryset.filter(is_active=(is_active == "true"))

        return queryset.order_by("user_id", "permission_code")

    @extend_schema(
        tags=["Admin Permissions"],
        summary="عرض صلاحيات المشرفين (للمدير الرئيسي + 2FA فقط)",
        parameters=[
            OpenApiParameter(name="user_id", type=int, required=False),
            OpenApiParameter(name="permission_code", type=str, required=False),
            OpenApiParameter(name="is_active", type=bool, required=False),
        ],
        responses={200: SupervisorPermissionSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Admin Permissions"],
        summary="منح صلاحية لمشرف وإرسال إشعار الترقية وخطوات 2FA وكلمة سر الإدارة (للمدير الرئيسي + 2FA فقط)",
        request=SupervisorPermissionCreateSerializer,
        responses={201: SupervisorPermissionSerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_superuser_with_2fa(request)

        serializer = SupervisorPermissionCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        email_body = None
        with transaction.atomic():
            permission = serializer.save()
            action = (
                "enable_supervisor_permission"
                if permission.is_active
                else "disable_supervisor_permission"
            )
            record_audit_log(
                actor=request.user,
                action=action,
                target_type="SupervisorPermission",
                target_id=permission.id,
                metadata={
                    "target_user_id": permission.user_id,
                    "permission_code": permission.permission_code,
                    "is_active": permission.is_active,
                },
                request=request,
            )
            if permission.is_active:
                email_body = _notify_promoted_supervisor(permission)

        if email_body is not None:
            send_mail(
                subject="ترقية صلاحياتك في لوحة الإدارة — سوق الأسر المنتجة",
                message=email_body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[permission.user.email],
                fail_silently=False,
            )

        return Response(
            SupervisorPermissionSerializer(permission).data,
            status=status.HTTP_201_CREATED,
        )


class AdminSupervisorPermissionDetailUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Permissions"],
        summary="تفعيل أو تعطيل صلاحية مشرف (للمدير الرئيسي + 2FA فقط)",
        request=SupervisorPermissionUpdateSerializer,
        responses={200: SupervisorPermissionSerializer},
    )
    def patch(self, request, permission_id):
        _require_superuser_with_2fa(request)

        permission = get_object_or_404(
            SupervisorPermission.objects.select_related("user", "granted_by"),
            pk=permission_id,
        )
        serializer = SupervisorPermissionUpdateSerializer(
            instance=permission,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        previous_is_active = permission.is_active
        email_body = None
        with transaction.atomic():
            updated_permission = serializer.save()
            action = (
                "enable_supervisor_permission"
                if updated_permission.is_active
                else "disable_supervisor_permission"
            )
            record_audit_log(
                actor=request.user,
                action=action,
                target_type="SupervisorPermission",
                target_id=updated_permission.id,
                metadata={
                    "target_user_id": updated_permission.user_id,
                    "permission_code": updated_permission.permission_code,
                    "previous_is_active": previous_is_active,
                    "is_active": updated_permission.is_active,
                },
                request=request,
            )
            if not previous_is_active and updated_permission.is_active:
                email_body = _notify_promoted_supervisor(updated_permission)

        if email_body is not None:
            send_mail(
                subject="تفعيل صلاحياتك في لوحة الإدارة — سوق الأسر المنتجة",
                message=email_body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[updated_permission.user.email],
                fail_silently=False,
            )

        return Response(
            SupervisorPermissionSerializer(updated_permission).data,
            status=status.HTTP_200_OK,
        )


class AdminPlatformAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Analytics"],
        summary="عرض تحليلات وتوصيات المنصة الكاملة (view_platform_analytics + 2FA)",
        responses={200: AdminPlatformAnalyticsResponseSerializer},
    )
    def get(self, request):
        if not has_admin_permission_with_2fa(
            request,
            SupervisorPermission.PermissionCode.VIEW_PLATFORM_ANALYTICS,
        ):
            raise PermissionDenied(
                "يتطلب هذا المسار صلاحية view_platform_analytics مع إتمام المصادقة الثنائية (2FA)."
            )

        metrics = compute_platform_analytics_metrics()
        insights = fetch_platform_insights(metrics)
        return Response(
            {
                "metrics": AdminPlatformMetricsSerializer(metrics).data,
                "insights": AnalyticsInsightsSerializer(insights).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminPlatformAnalyticsMetricsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Analytics"],
        summary="عرض الحزم الأربع لإحصائيات المنصة وتوصياتها (view_platform_analytics)",
        responses={200: AdminPlatformMetricsFlatResponseSerializer},
    )
    def get(self, request):
        if not has_admin_permission_with_2fa(
            request,
            SupervisorPermission.PermissionCode.VIEW_PLATFORM_ANALYTICS,
        ):
            raise PermissionDenied(
                "يتطلب هذا المسار صلاحية view_platform_analytics مع إتمام التحقق من كلمة سر لوحة الإدارة."
            )

        metrics = compute_platform_analytics_metrics()
        insights = fetch_platform_insights(metrics)
        payload = {**metrics, "insights": insights}
        return Response(
            AdminPlatformMetricsFlatResponseSerializer(payload).data,
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Admin Permissions"],
    summary="عرض قائمة المستخدمين لترقية المشرفين (للمدير الرئيسي + 2FA فقط)",
    parameters=[
        OpenApiParameter(
            name="search",
            type=str,
            required=False,
            description="بحث بالاسم الكامل أو اسم المستخدم أو البريد الإلكتروني",
        ),
    ],
    responses={200: AdminUserListSerializer(many=True)},
)
class AdminUserListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AdminUserListSerializer

    def get_queryset(self):
        _require_superuser_with_2fa(self.request)
        active_perms_prefetch = Prefetch(
            "supervisor_permissions",
            queryset=SupervisorPermission.objects.filter(is_active=True).order_by(
                "permission_code"
            ),
            to_attr="_active_supervisor_permissions",
        )
        queryset = User.objects.select_related(
            "district",
            "admin_panel_security",
        ).prefetch_related(
            active_perms_prefetch
        )
        search = self.request.query_params.get("search", "").strip()
        if search:
            clean_search = search.lstrip("@")
            queryset = queryset.filter(
                Q(full_name__icontains=search)
                | Q(email__icontains=search)
                | Q(username__icontains=clean_search)
            )
        return queryset.order_by("-created_at", "-id")


class AdminUserStatusUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Permissions"],
        summary="تفعيل أو تعطيل حساب مستخدم من الإدارة (manage_users + 2FA + AuditLog)",
        request=AdminUserStatusUpdateSerializer,
        responses={200: AdminUserListSerializer},
    )
    def patch(self, request, user_id):
        if not has_admin_permission_with_2fa(request, "manage_users"):
            raise PermissionDenied(
                "يتطلب هذا المسار صلاحية manage_users مع إتمام التحقق من لوحة الإدارة."
            )

        target_user = get_object_or_404(User, pk=user_id)
        serializer = AdminUserStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_active = serializer.validated_data["is_active"]

        if target_user.id == request.user.id and not new_active:
            raise serializers.ValidationError(
                {"is_active": "لا يمكنك تعطيل حسابك الشخصي."}
            )
        if target_user.is_superuser and not new_active:
            raise PermissionDenied(
                "لا يمكن تعطيل حساب المدير الرئيسي."
            )

        previous_active = target_user.is_active
        with transaction.atomic():
            target_user.is_active = new_active
            target_user.save(update_fields=["is_active", "updated_at"])
            record_audit_log(
                actor=request.user,
                action="user_updated",
                target_type="User",
                target_id=target_user.id,
                metadata={
                    "previous_is_active": previous_active,
                    "new_is_active": new_active,
                },
                request=request,
            )

        reloaded = (
            User.objects.select_related("district", "admin_panel_security")
            .prefetch_related("supervisor_permissions")
            .get(pk=target_user.pk)
        )
        return Response(
            AdminUserListSerializer(reloaded).data,
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Admin Operations"],
    summary="عرض طلبات المنصة للإدارة مع التصفية والإحصائيات (يتطلب صلاحية إدارية + 2FA)",
    parameters=[
        OpenApiParameter(name="status", type=str, required=False),
        OpenApiParameter(name="currency", type=str, required=False),
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="search", type=str, required=False),
        OpenApiParameter(name="date_from", type=str, required=False),
        OpenApiParameter(name="date_to", type=str, required=False),
    ],
    responses={200: AdminOrderSummarySerializer(many=True)},
)
class AdminOrderListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AdminOrderSummarySerializer

    def get_queryset(self):
        from orders.models import Order

        _require_admin_with_2fa(self.request)
        queryset = (
            Order.objects.select_related("store", "customer")
            .prefetch_related("items")
            .all()
        )
        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(Order.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة الطلب المحددة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        currency = (
            self.request.query_params.get("currency", "").strip().upper()
        )
        if currency:
            if currency not in {"SAR", "YER"}:
                raise serializers.ValidationError(
                    {"currency": "العملة غير معتمدة."}
                )
            queryset = queryset.filter(currency=currency)

        store_id = self.request.query_params.get("store_id", "").strip()
        if store_id:
            if not store_id.isdigit() or int(store_id) < 1:
                raise serializers.ValidationError(
                    {"store_id": "معرف المتجر غير صالح."}
                )
            queryset = queryset.filter(store_id=int(store_id))

        date_from_raw = self.request.query_params.get("date_from", "").strip()
        if date_from_raw:
            date_from = parse_date(date_from_raw)
            if date_from is None:
                raise serializers.ValidationError(
                    {"date_from": "تنسيق تاريخ البداية غير صالح (YYYY-MM-DD)."}
                )
            queryset = queryset.filter(created_at__date__gte=date_from)

        date_to_raw = self.request.query_params.get("date_to", "").strip()
        if date_to_raw:
            date_to = parse_date(date_to_raw)
            if date_to is None:
                raise serializers.ValidationError(
                    {"date_to": "تنسيق تاريخ النهاية غير صالح (YYYY-MM-DD)."}
                )
            queryset = queryset.filter(created_at__date__lte=date_to)

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(order_number__icontains=search)
                | Q(store__name__icontains=search)
                | Q(customer__full_name__icontains=search)
                | Q(customer__email__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        from orders.models import Order

        queryset = self.filter_queryset(self.get_queryset())
        summary = {
            "total_orders": queryset.count(),
            "pending_count": queryset.filter(status=Order.Status.PENDING).count(),
            "accepted_count": queryset.filter(status=Order.Status.ACCEPTED).count(),
            "preparing_count": queryset.filter(
                status=Order.Status.PREPARING
            ).count(),
            "ready_count": queryset.filter(status=Order.Status.READY).count(),
            "completed_count": queryset.filter(
                status=Order.Status.COMPLETED
            ).count(),
            "rejected_count": queryset.filter(
                status=Order.Status.REJECTED
            ).count(),
            "cancelled_count": queryset.filter(
                status=Order.Status.CANCELLED
            ).count(),
        }
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            response = self.get_paginated_response(serializer.data)
            response.data["summary"] = summary
            return response

        serializer = self.get_serializer(queryset, many=True)
        return Response(
            {"summary": summary, "results": serializer.data}
        )


@extend_schema(
    tags=["Admin Operations"],
    summary="عرض جميع منتجات المنصة للإدارة مع التصفية وعدّادات التفاعل (يتطلب صلاحية إدارية + 2FA)",
    parameters=[
        OpenApiParameter(name="search", type=str, required=False),
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="category_id", type=int, required=False),
        OpenApiParameter(name="currency", type=str, required=False),
        OpenApiParameter(name="availability_status", type=str, required=False),
    ],
)
class AdminProductListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        from catalog.serializers import ProductSerializer

        class AdminProductSerializer(ProductSerializer):
            comments_count = serializers.IntegerField(
                source="_comments_count",
                read_only=True,
                default=0,
            )
            favorites_count = serializers.IntegerField(
                source="_favorites_count",
                read_only=True,
                default=0,
            )

            class Meta(ProductSerializer.Meta):
                fields = ProductSerializer.Meta.fields + [
                    "comments_count",
                    "favorites_count",
                ]

        return AdminProductSerializer

    def get_queryset(self):
        from catalog.models import Product
        from catalog.search_utils import rank_queryset_by_text
        from catalog.views import _with_product_social_annotations
        from interactions.models import ProductComment, ProductFavorite

        _require_admin_with_2fa(self.request)
        comments_subquery = (
            ProductComment.objects.filter(product_id=OuterRef("pk"))
            .order_by()
            .values("product_id")
            .annotate(total=Count("id"))
            .values("total")[:1]
        )
        favorites_subquery = (
            ProductFavorite.objects.filter(product_id=OuterRef("pk"))
            .order_by()
            .values("product_id")
            .annotate(total=Count("id"))
            .values("total")[:1]
        )
        queryset = (
            _with_product_social_annotations(
                Product.objects.select_related(
                    "store__district__governorate",
                    "category",
                )
                .prefetch_related("images")
                .all(),
                user=self.request.user,
            ).annotate(
                _comments_count=Coalesce(Subquery(comments_subquery), 0),
                _favorites_count=Coalesce(Subquery(favorites_subquery), 0),
            )
        )

        store_id = self.request.query_params.get("store_id", "").strip()
        if store_id:
            if not store_id.isdigit() or int(store_id) < 1:
                raise serializers.ValidationError(
                    {"store_id": "معرف المتجر غير صالح."}
                )
            queryset = queryset.filter(store_id=int(store_id))

        category_id = self.request.query_params.get("category_id", "").strip()
        if category_id:
            if not category_id.isdigit() or int(category_id) < 1:
                raise serializers.ValidationError(
                    {"category_id": "معرف التصنيف غير صالح."}
                )
            queryset = queryset.filter(category_id=int(category_id))

        currency = (
            self.request.query_params.get("currency", "").strip().upper()
        )
        if currency:
            if currency not in set(Product.Currency.values):
                raise serializers.ValidationError(
                    {"currency": "العملة غير معتمدة."}
                )
            queryset = queryset.filter(currency=currency)

        availability = self.request.query_params.get(
            "availability_status", ""
        ).strip()
        if availability:
            if availability not in set(Product.AvailabilityStatus.values):
                raise serializers.ValidationError(
                    {"availability_status": "حالة التوفر غير صالحة."}
                )
            queryset = queryset.filter(availability_status=availability)

        search = (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip()
        if search:
            return rank_queryset_by_text(
                queryset,
                search,
                field_names=("name", "description"),
            )

        return queryset.order_by("-created_at", "-id")


@extend_schema(
    tags=["Admin Operations"],
    summary="عرض جميع موظفي المتاجر للإدارة (يتطلب صلاحية إدارية + 2FA)",
    parameters=[
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="employment_status", type=str, required=False),
        OpenApiParameter(name="search", type=str, required=False),
    ],
    responses={200: AdminStoreEmployeeListSerializer(many=True)},
)
class AdminStoreEmployeeListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AdminStoreEmployeeListSerializer

    def get_queryset(self):
        from stores.models import StoreEmployee

        _require_admin_with_2fa(self.request)
        queryset = StoreEmployee.objects.select_related("store", "user").all()

        store_id = self.request.query_params.get("store_id", "").strip()
        if store_id:
            if not store_id.isdigit() or int(store_id) < 1:
                raise serializers.ValidationError(
                    {"store_id": "معرف المتجر غير صالح."}
                )
            queryset = queryset.filter(store_id=int(store_id))

        emp_status = self.request.query_params.get(
            "employment_status", ""
        ).strip()
        if emp_status:
            if emp_status not in set(StoreEmployee.EmploymentStatus.values):
                raise serializers.ValidationError(
                    {"employment_status": "حالة التوظيف غير صالحة."}
                )
            queryset = queryset.filter(employment_status=emp_status)

        search = self.request.query_params.get("search", "").strip()
        if search:
            clean_search = search.lstrip("@")
            queryset = queryset.filter(
                Q(user__full_name__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__username__icontains=clean_search)
                | Q(store__name__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")


@extend_schema(
    tags=["Admin Operations"],
    summary="عرض جميع العروض الترويجية للإدارة بمختلف حالاتها (يتطلب صلاحية إدارية + 2FA)",
    parameters=[
        OpenApiParameter(name="status", type=str, required=False),
        OpenApiParameter(name="store_id", type=int, required=False),
        OpenApiParameter(name="currency", type=str, required=False),
        OpenApiParameter(name="search", type=str, required=False),
    ],
)
class AdminOfferListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        from promotions.serializers import OfferSerializer

        return OfferSerializer

    def get_queryset(self):
        from promotions.models import Offer

        _require_admin_with_2fa(self.request)
        queryset = (
            Offer.objects.select_related(
                "product__store__district__governorate",
                "product__category",
            )
            .prefetch_related(
                "product__images",
                "product__store__verification_documents",
            )
            .all()
        )

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(Offer.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة العرض المحددة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        store_id = self.request.query_params.get("store_id", "").strip()
        if store_id:
            if not store_id.isdigit() or int(store_id) < 1:
                raise serializers.ValidationError(
                    {"store_id": "معرف المتجر غير صالح."}
                )
            queryset = queryset.filter(product__store_id=int(store_id))

        currency = (
            self.request.query_params.get("currency", "").strip().upper()
        )
        if currency:
            if currency not in {"SAR", "YER"}:
                raise serializers.ValidationError(
                    {"currency": "العملة غير معتمدة."}
                )
            queryset = queryset.filter(currency=currency)

        search = (
            self.request.query_params.get("search")
            or self.request.query_params.get("q")
            or ""
        ).strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(description__icontains=search)
                | Q(product__name__icontains=search)
                | Q(product__store__name__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")