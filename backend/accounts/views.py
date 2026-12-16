from django.contrib.auth.models import update_last_login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from security.models import TwoFactorAuth
from security.services import verify_totp_code

from .models import PasswordResetOTP, User
from .serializers import (
    AuthTokenResponseSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    MessageDetailSerializer,
    MeUpdateSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    UserSessionSerializer,
)
from .services import issue_email_otp, verify_and_consume_email_otp
from .tokens import issue_tokens_for_user


class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Auth"],
        summary="تسجيل مستخدم جديد",
        request=RegisterSerializer,
        responses={201: AuthTokenResponseSerializer},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        update_last_login(None, user)
        tokens = issue_tokens_for_user(user, admin_2fa_verified=False)
        return Response(
            {
                **tokens,
                "user": UserSessionSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'

    @extend_schema(
        tags=["Auth"],
        summary="تسجيل الدخول الموحد",
        request=LoginSerializer,
        responses={200: AuthTokenResponseSerializer},
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        update_last_login(None, user)
        tokens = issue_tokens_for_user(user, admin_2fa_verified=False)
        return Response(
            {
                **tokens,
                "user": UserSessionSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Auth"],
    summary="تحديث رمز الوصول (Access Token)",
)
class TokenRefreshDocView(TokenRefreshView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_current_user(self, request):
        return User.objects.select_related("district__governorate").get(
            pk=request.user.pk
        )

    @extend_schema(
        tags=["Auth"],
        summary="عرض بيانات الجلسة للمستخدم الحالي",
        responses={200: UserSessionSerializer},
    )
    def get(self, request):
        user = self._get_current_user(request)
        return Response(
            UserSessionSerializer(user, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Auth"],
        summary="تحديث الاسم الكامل أو المديرية للمستخدم الحالي",
        request=MeUpdateSerializer,
        responses={200: UserSessionSerializer},
    )
    def patch(self, request):
        user = self._get_current_user(request)
        serializer = MeUpdateSerializer(
            instance=user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_user = serializer.save()
        return Response(
            UserSessionSerializer(
                updated_user,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )


class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Auth"],
        summary="طلب رمز التحقق البريدي لاستعادة كلمة المرور",
        request=PasswordResetRequestSerializer,
        responses={200: MessageDetailSerializer},
    )
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]

        user = User.objects.filter(email=email, is_active=True).first()
        if user is not None:
            issue_email_otp(
                user=user,
                purpose=PasswordResetOTP.Purpose.ACCOUNT_RESET,
                subject="استعادة كلمة المرور — سوق الأسر المنتجة",
                body_intro="تم استلام طلب لإعادة تعيين كلمة مرور حسابك.",
            )

        return Response(
            {
                "detail": (
                    "إذا كان البريد الإلكتروني مسجلاً وفعالاً، فقد تم إرسال رمز التحقق إليه."
                )
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Auth"],
        summary="تأكيد استعادة كلمة المرور برمز البريد (و2FA إن كان مفعلاً)",
        request=PasswordResetConfirmSerializer,
        responses={200: MessageDetailSerializer},
    )
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"]
        otp_code = serializer.validated_data["otp_code"]
        new_password = serializer.validated_data["new_password"]
        totp_code = serializer.validated_data.get("totp_code", "")

        user = User.objects.filter(email=email, is_active=True).first()
        if user is None:
            raise serializers.ValidationError(
                {"otp_code": ["رمز التحقق غير صالح أو منتهي الصلاحية."]}
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"new_password": list(exc.messages)}
            ) from exc

        two_factor = TwoFactorAuth.objects.filter(
            user=user,
            is_enabled=True,
        ).first()

        def _validate_2fa():
            if two_factor is None:
                return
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

        try:
            verify_and_consume_email_otp(
                user=user,
                purpose=PasswordResetOTP.Purpose.ACCOUNT_RESET,
                otp_code=otp_code,
                extra_validator=_validate_2fa,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc

        user.set_password(new_password)
        user.save(update_fields=["password", "updated_at"])

        return Response(
            {"detail": "تم إعادة تعيين كلمة المرور بنجاح."},
            status=status.HTTP_200_OK,
        )


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Auth"],
        summary="تغيير كلمة مرور الحساب الحالي",
        request=ChangePasswordSerializer,
        responses={200: MessageDetailSerializer},
    )
    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password", "updated_at"])
        return Response(
            {"detail": "تم تغيير كلمة المرور بنجاح."},
            status=status.HTTP_200_OK,
        )