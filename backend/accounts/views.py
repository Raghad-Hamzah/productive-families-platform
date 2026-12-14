from django.contrib.auth.models import update_last_login
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from .models import User
from .serializers import (
    AuthTokenResponseSerializer,
    LoginSerializer,
    MeUpdateSerializer,
    RegisterSerializer,
    UserSessionSerializer,
)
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