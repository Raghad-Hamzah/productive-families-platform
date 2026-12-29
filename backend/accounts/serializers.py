from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from config.exceptions import ConflictError
from locations.models import District
from security.models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorAuth,
)
from stores.models import Store, StoreEmployee

from .models import User, normalize_and_validate_user_username

FORBIDDEN_PROFILE_FIELDS = {
    "role",
    "is_merchant",
    "is_visitor",
    "is_superuser",
    "is_staff",
    "is_verified",
    "is_active",
}


def _reject_forbidden_fields(initial_data, forbidden_fields):
    if not isinstance(initial_data, dict):
        return

    rejected = sorted(set(initial_data.keys()) & forbidden_fields)
    if rejected:
        raise serializers.ValidationError(
            {
                field: ["هذا الحقل غير مسموح به في هذا الطلب."]
                for field in rejected
            }
        )


def _resolve_active_district(district_id, governorate_id=None):
    district = (
        District.objects.select_related("governorate")
        .filter(
            pk=district_id,
            is_active=True,
            governorate__is_active=True,
        )
        .first()
    )
    if district is None:
        raise serializers.ValidationError(
            {"district_id": "المديرية المختارة غير صالحة أو غير فعالة."}
        )

    if governorate_id is not None and district.governorate_id != governorate_id:
        raise serializers.ValidationError(
            {"district_id": "المديرية المختارة لا تتبع المحافظة المحددة."}
        )

    return district


class OwnedStoreSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    status = serializers.CharField()
    is_active = serializers.BooleanField()


class EmployeeStoreAccessSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    employment_status = serializers.CharField()
    permissions = serializers.ListField(child=serializers.CharField())


class UserSessionSerializer(serializers.ModelSerializer):
    district_id = serializers.IntegerField(read_only=True)
    district_name = serializers.CharField(
        source="district.name",
        read_only=True,
    )
    governorate_id = serializers.IntegerField(
        source="district.governorate_id",
        read_only=True,
    )
    governorate_name = serializers.CharField(
        source="district.governorate.name",
        read_only=True,
    )
    admin_permissions = serializers.SerializerMethodField()
    owned_store_ids = serializers.SerializerMethodField()
    owned_stores = serializers.SerializerMethodField()
    employee_stores = serializers.SerializerMethodField()
    has_two_factor_enabled = serializers.SerializerMethodField()
    admin_two_factor_verified = serializers.SerializerMethodField()
    has_admin_access = serializers.SerializerMethodField()
    has_admin_password = serializers.SerializerMethodField()
    admin_password_verified = serializers.SerializerMethodField()
    must_change_admin_password = serializers.SerializerMethodField()
    has_usable_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "username",
            "full_name",
            "district_id",
            "district_name",
            "governorate_id",
            "governorate_name",
            "is_active",
            "is_verified",
            "is_superuser",
            "admin_permissions",
            "owned_store_ids",
            "owned_stores",
            "employee_stores",
            "has_two_factor_enabled",
            "admin_two_factor_verified",
            "has_admin_access",
            "has_admin_password",
            "admin_password_verified",
            "must_change_admin_password",
            "has_usable_password",
            "last_login",
            "created_at",
            "updated_at",
        ]

    def _get_admin_permissions_list(self, obj):
        cache = getattr(self, "_admin_permissions_cache", {})
        if obj.pk not in cache:
            cache[obj.pk] = list(
                SupervisorPermission.objects.filter(
                    user=obj,
                    is_active=True,
                )
                .order_by("permission_code")
                .values_list("permission_code", flat=True)
            )
            self._admin_permissions_cache = cache
        return cache[obj.pk]

    def _get_owned_stores_list(self, obj):
        cache = getattr(self, "_owned_stores_cache", {})
        if obj.pk not in cache:
            cache[obj.pk] = list(
                Store.objects.filter(owner=obj)
                .order_by("id")
                .values("id", "name", "status", "is_active")
            )
            self._owned_stores_cache = cache
        return cache[obj.pk]

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_admin_permissions(self, obj):
        return self._get_admin_permissions_list(obj)

    @extend_schema_field(serializers.ListField(child=serializers.IntegerField()))
    def get_owned_store_ids(self, obj):
        return [store["id"] for store in self._get_owned_stores_list(obj)]

    @extend_schema_field(OwnedStoreSummarySerializer(many=True))
    def get_owned_stores(self, obj):
        return self._get_owned_stores_list(obj)

    @extend_schema_field(EmployeeStoreAccessSerializer(many=True))
    def get_employee_stores(self, obj):
        employments = (
            StoreEmployee.objects.filter(
                user=obj,
                employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            )
            .select_related("store")
            .order_by("store_id")
        )
        return [
            {
                "store_id": item.store_id,
                "store_name": item.store.name,
                "employment_status": item.employment_status,
                "permissions": item.permissions,
            }
            for item in employments
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_has_two_factor_enabled(self, obj):
        return TwoFactorAuth.objects.filter(
            user=obj,
            is_enabled=True,
        ).exists()

    @extend_schema_field(serializers.BooleanField())
    def get_has_admin_access(self, obj):
        return bool(
            obj.is_superuser or bool(self._get_admin_permissions_list(obj))
        )

    @extend_schema_field(serializers.BooleanField())
    def get_has_admin_password(self, obj):
        return AdminPanelSecurity.objects.filter(user=obj).exists()

    @extend_schema_field(serializers.BooleanField())
    def get_admin_two_factor_verified(self, obj):
        if not self.get_has_admin_access(obj):
            return False

        if not self.get_has_two_factor_enabled(obj):
            return False

        if self.context.get("force_admin_2fa_verified"):
            return True

        request = self.context.get("request")
        token = getattr(request, "auth", None)
        if token is not None and hasattr(token, "get"):
            return bool(token.get("admin_2fa_verified", False))
        return False

    @extend_schema_field(serializers.BooleanField())
    def get_admin_password_verified(self, obj):
        if not self.get_has_admin_access(obj):
            return False
        if not self.get_has_admin_password(obj):
            return False
        if self.context.get("force_admin_password_verified"):
            return True

        request = self.context.get("request")
        token = getattr(request, "auth", None)
        if token is not None and hasattr(token, "get"):
            return bool(token.get("admin_password_verified", False))
        return False

    @extend_schema_field(serializers.BooleanField())
    def get_must_change_admin_password(self, obj):
        sec = (
            AdminPanelSecurity.objects.filter(user=obj)
            .only("must_change_password")
            .first()
        )
        return bool(sec.must_change_password) if sec is not None else False

    @extend_schema_field(serializers.BooleanField())
    def get_has_usable_password(self, obj):
        return bool(obj.has_usable_password())


class AuthTokenResponseSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=255)
    username = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )
    district_id = serializers.IntegerField(min_value=1)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        write_only=True,
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate_full_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("الاسم الكامل مطلوب.")
        return cleaned

    def validate_username(self, value):
        try:
            normalized = normalize_and_validate_user_username(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc

        if (
            normalized is not None
            and User.objects.filter(username=normalized).exists()
        ):
            raise ConflictError(
                {"username": ["اسم المستخدم مستخدم مسبقاً."]}
            )
        return normalized

    def validate(self, attrs):
        _reject_forbidden_fields(self.initial_data, FORBIDDEN_PROFILE_FIELDS)

        district = _resolve_active_district(
            district_id=attrs["district_id"],
            governorate_id=attrs.get("governorate_id"),
        )
        attrs["district"] = district

        candidate_user = User(
            email=attrs["email"],
            full_name=attrs["full_name"],
            username=attrs.get("username"),
            district=district,
        )
        try:
            validate_password(attrs["password"], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"password": list(exc.messages)}
            ) from exc

        if User.objects.filter(email=attrs["email"]).exists():
            raise ConflictError(
                {"email": ["يوجد حساب مسجل بهذا البريد الإلكتروني مسبقاً."]}
            )

        if (
            attrs.get("username") is not None
            and User.objects.filter(username=attrs["username"]).exists()
        ):
            raise ConflictError(
                {"username": ["اسم المستخدم مستخدم مسبقاً."]}
            )

        return attrs

    def create(self, validated_data):
        try:
            user = User.objects.create_user(
                email=validated_data["email"],
                full_name=validated_data["full_name"],
                username=validated_data.get("username"),
                district=validated_data["district"],
                password=validated_data["password"],
            )
        except IntegrityError as exc:
            if validated_data.get("username") and User.objects.filter(
                username=validated_data["username"]
            ).exists():
                raise ConflictError(
                    {"username": ["اسم المستخدم مستخدم مسبقاً."]}
                ) from exc
            raise ConflictError(
                {"email": ["يوجد حساب مسجل بهذا البريد الإلكتروني مسبقاً."]}
            ) from exc

        return User.objects.select_related("district__governorate").get(
            pk=user.pk
        )


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        user = (
            User.objects.select_related("district__governorate")
            .filter(email=attrs["email"])
            .first()
        )
        if user is None or not user.check_password(attrs["password"]):
            raise AuthenticationFailed(
                "البريد الإلكتروني أو كلمة المرور غير صحيحة."
            )

        if not user.is_active:
            raise AuthenticationFailed(
                "هذا الحساب معطّل ولا يمكن تسجيل الدخول."
            )

        attrs["user"] = user
        return attrs


class MeUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=255, required=False)
    username = serializers.CharField(
        max_length=50,
        required=False,
        allow_blank=True,
        allow_null=True,
    )
    district_id = serializers.IntegerField(min_value=1, required=False)
    governorate_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        write_only=True,
    )

    def validate_full_name(self, value):
        cleaned = " ".join(value.split())
        if not cleaned:
            raise serializers.ValidationError("الاسم الكامل لا يمكن أن يكون فارغاً.")
        return cleaned

    def validate_username(self, value):
        try:
            normalized = normalize_and_validate_user_username(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc

        if normalized is not None:
            qs = User.objects.filter(username=normalized)
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise ConflictError(
                    {"username": ["اسم المستخدم مستخدم مسبقاً."]}
                )
        return normalized

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            FORBIDDEN_PROFILE_FIELDS | {"email", "password"},
        )

        if "district_id" in attrs:
            attrs["district"] = _resolve_active_district(
                district_id=attrs["district_id"],
                governorate_id=attrs.get("governorate_id"),
            )
        elif "governorate_id" in attrs and attrs["governorate_id"] is not None:
            if (
                self.instance.district.governorate_id
                != attrs["governorate_id"]
            ):
                raise serializers.ValidationError(
                    {"district_id": "يجب اختيار مديرية تتبع المحافظة المحددة."}
                )

        return attrs

    def update(self, instance, validated_data):
        if "full_name" in validated_data:
            instance.full_name = validated_data["full_name"]
        if "username" in validated_data:
            instance.username = validated_data["username"]
        if "district" in validated_data:
            instance.district = validated_data["district"]
        try:
            instance.save()
        except IntegrityError as exc:
            raise ConflictError(
                {"username": ["اسم المستخدم مستخدم مسبقاً."]}
            ) from exc
        return User.objects.select_related("district__governorate").get(
            pk=instance.pk
        )


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


class PasswordResetConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp_code = serializers.CharField(min_length=6, max_length=6)
    new_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )
    totp_code = serializers.CharField(
        min_length=6,
        max_length=6,
        required=False,
        allow_blank=True,
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate_otp_code(self, value):
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise serializers.ValidationError(
                "رمز التحقق البريدي يجب أن يتكون من 6 أرقام."
            )
        return cleaned

    def validate_totp_code(self, value):
        cleaned = value.strip()
        if cleaned and (not cleaned.isdigit() or len(cleaned) != 6):
            raise serializers.ValidationError(
                "رمز المصادقة الثنائية يجب أن يتكون من 6 أرقام."
            )
        return cleaned


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        default="",
        style={"input_type": "password"},
    )
    new_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )

    def validate(self, attrs):
        user = self.context["request"].user
        if user.has_usable_password():
            current_password = attrs.get("current_password") or ""
            if not current_password or not user.check_password(current_password):
                raise serializers.ValidationError(
                    {"current_password": ["كلمة المرور الحالية غير صحيحة."]}
                )

            if current_password == attrs["new_password"]:
                raise serializers.ValidationError(
                    {
                        "new_password": [
                            "كلمة المرور الجديدة يجب أن تختلف عن الحالية."
                        ]
                    }
                )

        try:
            validate_password(attrs["new_password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"new_password": list(exc.messages)}
            ) from exc

        return attrs


class MessageDetailSerializer(serializers.Serializer):
    detail = serializers.CharField()


class GoogleAuthSerializer(serializers.Serializer):
    id_token = serializers.CharField(required=True, allow_blank=False)
    district_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )

    def validate_id_token(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("رمز التحقق من جوجل مطلوب.")
        return cleaned


class GoogleAuthRequiresDistrictSerializer(serializers.Serializer):
    requires_district = serializers.BooleanField()
    email = serializers.EmailField()
    full_name = serializers.CharField()


class GoogleConfigResponseSerializer(serializers.Serializer):
    client_id = serializers.CharField(allow_blank=True)
    enabled = serializers.BooleanField()


class PublicUserProfileSerializer(serializers.ModelSerializer):
    governorate_name = serializers.CharField(
        source="district.governorate.name",
        read_only=True,
    )
    district_name = serializers.CharField(
        source="district.name",
        read_only=True,
    )
    account_role = serializers.SerializerMethodField()
    role_badge = serializers.SerializerMethodField()
    date_joined = serializers.DateTimeField(
        source="created_at",
        read_only=True,
    )

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "username",
            "governorate_name",
            "district_name",
            "account_role",
            "role_badge",
            "date_joined",
        ]

    def _resolve_role_info(self, obj):
        if obj.is_superuser:
            return "admin", "مدير المنصة"
        if SupervisorPermission.objects.filter(
            user=obj,
            is_active=True,
        ).exists():
            return "supervisor", "مشرف"
        if Store.objects.filter(owner=obj).exists():
            return "merchant", "تاجر"
        if StoreEmployee.objects.filter(
            user=obj,
            employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
        ).exists():
            return "staff", "موظف متجر"
        return "customer", "عميل"

    @extend_schema_field(serializers.CharField())
    def get_account_role(self, obj):
        role, _ = self._resolve_role_info(obj)
        return role

    @extend_schema_field(serializers.CharField())
    def get_role_badge(self, obj):
        _, badge = self._resolve_role_info(obj)
        return badge