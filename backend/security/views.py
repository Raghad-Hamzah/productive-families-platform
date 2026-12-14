from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.serializers import UserSessionSerializer
from accounts.tokens import issue_tokens_for_user
from audit.services import record_audit_log
from config.exceptions import ConflictError

from .models import SupervisorPermission, TwoFactorAuth
from .permissions import (
    has_admin_permission,
    is_two_factor_verified_for_request,
)
from .serializers import (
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
    verify_two_factor_challenge,
)


def _require_admin_role(user):
    if not has_admin_permission(user):
        raise PermissionDenied(
            "هذا المسار مخصص للمدير الرئيسي أو المشرفين ذوي الصلاحيات الإدارية الفعالة فقط."
        )


def _require_superuser_with_2fa(request):
    if not request.user.is_superuser:
        raise PermissionDenied(
            "إدارة صلاحيات المشرفين مقتصرة على المدير الرئيسي فقط."
        )
    if not is_two_factor_verified_for_request(request):
        raise PermissionDenied(
            "يتطلب هذا المسار إتمام المصادقة الثنائية (2FA) للمدير الرئيسي."
        )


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

        tokens = issue_tokens_for_user(request.user, admin_2fa_verified=True)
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

        tokens = issue_tokens_for_user(request.user, admin_2fa_verified=True)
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
        summary="منح صلاحية لمشرف (للمدير الرئيسي + 2FA فقط)",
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

        return Response(
            SupervisorPermissionSerializer(updated_permission).data,
            status=status.HTTP_200_OK,
        )