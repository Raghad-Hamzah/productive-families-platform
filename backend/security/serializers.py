from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from accounts.models import User
from accounts.serializers import (
    UserSessionSerializer,
    _reject_forbidden_fields,
)
from config.exceptions import ConflictError
from stores.serializers import (
    AnalyticsHeatmapRowSerializer,
    AnalyticsInsightsSerializer,
    AnalyticsOffersVsRegularOrdersSerializer,
    AnalyticsOrdersByStatusSerializer,
    AnalyticsProductsByStatusSerializer,
    StoreAnalyticsCategoryCountSerializer,
)

from .models import (
    AdminPanelSecurity,
    SupervisorPermission,
    TwoFactorChallenge,
)


class TwoFactorSetupResponseSerializer(serializers.Serializer):
    method = serializers.CharField()
    provisioning_uri = serializers.CharField()
    manual_secret = serializers.CharField()
    is_enabled = serializers.BooleanField()


class TwoFactorCodeSerializer(serializers.Serializer):
    code = serializers.CharField(min_length=6, max_length=6)

    def validate_code(self, value):
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise serializers.ValidationError(
                "يجب أن يتكون رمز التحقق من 6 أرقام."
            )
        return cleaned


class TwoFactorEnableResponseSerializer(serializers.Serializer):
    is_enabled = serializers.BooleanField()
    admin_two_factor_verified = serializers.BooleanField()
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class TwoFactorChallengeCreateSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(
        choices=TwoFactorChallenge.Purpose.choices,
        required=False,
        default=TwoFactorChallenge.Purpose.ADMIN_PANEL,
    )


class TwoFactorChallengeResponseSerializer(serializers.Serializer):
    challenge_id = serializers.IntegerField()
    purpose = serializers.CharField()
    method = serializers.CharField()
    expires_at = serializers.DateTimeField()


class TwoFactorVerifySerializer(TwoFactorCodeSerializer):
    challenge_id = serializers.IntegerField(min_value=1)


class TwoFactorVerifyResponseSerializer(serializers.Serializer):
    admin_two_factor_verified = serializers.BooleanField()
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class SupervisorPermissionSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    granted_by_id = serializers.IntegerField(read_only=True)
    granted_by_email = serializers.EmailField(
        source="granted_by.email",
        read_only=True,
    )

    class Meta:
        model = SupervisorPermission
        fields = [
            "id",
            "user_id",
            "user_email",
            "user_name",
            "permission_code",
            "granted_by_id",
            "granted_by_email",
            "is_active",
            "created_at",
            "updated_at",
        ]


class SupervisorPermissionCreateSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1, required=False)
    email = serializers.EmailField(required=False)
    permission_code = serializers.ChoiceField(
        choices=SupervisorPermission.PermissionCode.choices,
    )
    is_active = serializers.BooleanField(required=False, default=True)
    initial_admin_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=False,
        style={"input_type": "password"},
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            {
                "password",
                "admin_password",
                "admin_password_hash",
                "granted_by",
                "granted_by_id",
            },
        )

        user_id = attrs.get("user_id")
        email = attrs.get("email")

        if user_id is None and not email:
            raise serializers.ValidationError(
                {"user_id": "يجب تحديد user_id أو email للمشرف."}
            )

        qs = User.objects.filter(is_active=True)
        if user_id is not None and email:
            target_user = qs.filter(pk=user_id, email=email).first()
        elif user_id is not None:
            target_user = qs.filter(pk=user_id).first()
        else:
            target_user = qs.filter(email=email).first()

        if target_user is None:
            raise serializers.ValidationError(
                {"user_id": "المستخدم المحدد غير موجود أو غير فعّال."}
            )

        if target_user.is_superuser:
            raise serializers.ValidationError(
                {
                    "user_id": (
                        "المدير الرئيسي يملك كافة الصلاحيات ولا يحتاج لسجل SupervisorPermission."
                    )
                }
            )

        if SupervisorPermission.objects.filter(
            user=target_user,
            permission_code=attrs["permission_code"],
        ).exists():
            raise ConflictError(
                {"permission_code": ["هذه الصلاحية ممنوحة لهذا المستخدم مسبقاً."]}
            )

        has_existing_sec = AdminPanelSecurity.objects.filter(
            user=target_user
        ).exists()
        initial_admin_password = attrs.get("initial_admin_password")
        if not has_existing_sec:
            if not initial_admin_password:
                raise serializers.ValidationError(
                    {
                        "initial_admin_password": [
                            "يجب تعيين كلمة مرور مبدئية للوحة الإدارة عند ترقية مشرف لأول مرة."
                        ]
                    }
                )
            _validate_strong_independent_admin_password(
                initial_admin_password,
                target_user,
                field_name="initial_admin_password",
            )
        elif initial_admin_password:
            _validate_strong_independent_admin_password(
                initial_admin_password,
                target_user,
                field_name="initial_admin_password",
            )

        attrs["target_user"] = target_user
        attrs["has_existing_admin_password"] = has_existing_sec
        return attrs

    def create(self, validated_data):
        target_user = validated_data["target_user"]
        has_existing_sec = validated_data.get("has_existing_admin_password", False)
        initial_admin_password = validated_data.get("initial_admin_password")

        try:
            permission = SupervisorPermission.objects.create(
                user=target_user,
                permission_code=validated_data["permission_code"],
                granted_by=self.context["request"].user,
                is_active=validated_data.get("is_active", True),
            )
        except IntegrityError as exc:
            raise ConflictError(
                {"permission_code": ["هذه الصلاحية ممنوحة لهذا المستخدم مسبقاً."]}
            ) from exc

        if not has_existing_sec and initial_admin_password:
            AdminPanelSecurity.objects.create(
                user=target_user,
                admin_password_hash=make_password(initial_admin_password),
                must_change_password=True,
            )

        return SupervisorPermission.objects.select_related(
            "user",
            "granted_by",
        ).get(pk=permission.pk)


class SupervisorPermissionUpdateSerializer(serializers.Serializer):
    is_active = serializers.BooleanField(required=True)

    def validate(self, attrs):
        _reject_forbidden_fields(
            self.initial_data,
            {
                "user",
                "user_id",
                "email",
                "permission_code",
                "granted_by",
                "granted_by_id",
            },
        )
        return attrs

    def update(self, instance, validated_data):
        instance.is_active = validated_data["is_active"]
        instance.save(update_fields=["is_active", "updated_at"])
        return SupervisorPermission.objects.select_related(
            "user",
            "granted_by",
        ).get(pk=instance.pk)


def _validate_strong_independent_admin_password(
    raw_password,
    user,
    field_name="admin_password",
):
    if user.check_password(raw_password):
        raise serializers.ValidationError(
            {
                field_name: [
                    "كلمة سر لوحة الإدارة يجب أن تختلف عن كلمة مرور الحساب العادي."
                ]
            }
        )
    try:
        validate_password(raw_password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(
            {field_name: list(exc.messages)}
        ) from exc


class AdminPasswordStatusSerializer(serializers.Serializer):
    has_admin_password = serializers.BooleanField()
    admin_password_verified = serializers.BooleanField()
    must_change_admin_password = serializers.BooleanField()


class AdminPasswordSetupSerializer(serializers.Serializer):
    admin_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )

    def validate(self, attrs):
        _validate_strong_independent_admin_password(
            attrs["admin_password"],
            self.context["request"].user,
            field_name="admin_password",
        )
        return attrs


class AdminPasswordVerifySerializer(serializers.Serializer):
    admin_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )


class AdminPasswordChangeSerializer(serializers.Serializer):
    current_admin_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )
    new_admin_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )

    def validate(self, attrs):
        if attrs["current_admin_password"] == attrs["new_admin_password"]:
            raise serializers.ValidationError(
                {
                    "new_admin_password": [
                        "كلمة سر الإدارة الجديدة يجب أن تختلف عن الحالية."
                    ]
                }
            )
        _validate_strong_independent_admin_password(
            attrs["new_admin_password"],
            self.context["request"].user,
            field_name="new_admin_password",
        )
        return attrs


class AdminPasswordResetRequestResponseSerializer(serializers.Serializer):
    detail = serializers.CharField()
    has_two_factor_enabled = serializers.BooleanField()


class AdminPasswordResetConfirmSerializer(serializers.Serializer):
    otp_code = serializers.CharField(min_length=6, max_length=6)
    totp_code = serializers.CharField(
        min_length=6,
        max_length=6,
        required=False,
        allow_blank=True,
        default="",
    )
    account_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        default="",
        style={"input_type": "password"},
    )
    new_admin_password = serializers.CharField(
        write_only=True,
        style={"input_type": "password"},
    )

    def validate_otp_code(self, value):
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise serializers.ValidationError(
                "رمز التحقق البريدي يجب أن يتكون من 6 أرقام."
            )
        return cleaned

    def validate_totp_code(self, value):
        cleaned = (value or "").strip()
        if cleaned and (not cleaned.isdigit() or len(cleaned) != 6):
            raise serializers.ValidationError(
                "رمز المصادقة الثنائية يجب أن يتكون من 6 أرقام."
            )
        return cleaned

    def validate(self, attrs):
        _validate_strong_independent_admin_password(
            attrs["new_admin_password"],
            self.context["request"].user,
            field_name="new_admin_password",
        )
        return attrs


class AdminPasswordAuthResponseSerializer(serializers.Serializer):
    has_admin_password = serializers.BooleanField()
    admin_password_verified = serializers.BooleanField()
    must_change_admin_password = serializers.BooleanField()
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class AdminPasswordVerifyResponseSerializer(serializers.Serializer):
    admin_password_verified = serializers.BooleanField()
    must_change_admin_password = serializers.BooleanField()
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class AdminPasswordChangeResponseSerializer(serializers.Serializer):
    detail = serializers.CharField()
    has_admin_password = serializers.BooleanField()
    admin_password_verified = serializers.BooleanField()
    must_change_admin_password = serializers.BooleanField()
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSessionSerializer()


class AdminAnalyticsGovernorateItemSerializer(serializers.Serializer):
    governorate_id = serializers.IntegerField()
    governorate_name = serializers.CharField()
    stores_count = serializers.IntegerField()


class AdminAnalyticsTopStoreItemSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    username = serializers.CharField(allow_null=True)
    governorate_name = serializers.CharField()
    followers_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    active_products = serializers.IntegerField()


class AdminUsersStatsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    active = serializers.IntegerField()
    owners = serializers.IntegerField()
    customers = serializers.IntegerField()
    supervisors = serializers.IntegerField()


class AdminStoresStatsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    approved = serializers.IntegerField()
    pending = serializers.IntegerField()
    rejected = serializers.IntegerField()
    suspended = serializers.IntegerField()
    verified = serializers.IntegerField()


class AdminProductsStatsSerializer(serializers.Serializer):
    active = serializers.IntegerField()
    inactive = serializers.IntegerField()
    active_offers = serializers.IntegerField()
    active_campaigns = serializers.IntegerField()


class AdminEngagementStatsSerializer(serializers.Serializer):
    total_follows = serializers.IntegerField()
    total_likes = serializers.IntegerField()
    total_orders = serializers.IntegerField()
    completed_orders = serializers.IntegerField()
    total_coordinator_sessions = serializers.IntegerField()
    open_reports = serializers.IntegerField()


class AdminOverviewKpisSerializer(serializers.Serializer):
    total_users = serializers.IntegerField()
    approved_stores = serializers.IntegerField()
    active_products = serializers.IntegerField()
    total_orders = serializers.IntegerField()
    completed_orders = serializers.IntegerField()
    total_coordinator_sessions = serializers.IntegerField()


class AdminMonthlyGrowthItemSerializer(serializers.Serializer):
    month = serializers.CharField()
    new_users = serializers.IntegerField()
    new_stores = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class AdminCategoryActivityItemSerializer(serializers.Serializer):
    category_id = serializers.IntegerField()
    category_name = serializers.CharField()
    products_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    views_count = serializers.IntegerField()
    activity_score = serializers.IntegerField()


class AdminOverviewAnalyticsSerializer(serializers.Serializer):
    kpis = AdminOverviewKpisSerializer()
    monthly_growth = AdminMonthlyGrowthItemSerializer(many=True)
    orders_by_status = AnalyticsOrdersByStatusSerializer()
    top_categories_activity = AdminCategoryActivityItemSerializer(many=True)
    activity_heatmap = AnalyticsHeatmapRowSerializer(many=True)


class AdminMonthlyCountItemSerializer(serializers.Serializer):
    month = serializers.CharField()
    count = serializers.IntegerField()


class AdminUsersAccountTypesSerializer(serializers.Serializer):
    customers = serializers.IntegerField()
    store_owners = serializers.IntegerField()
    store_employees = serializers.IntegerField()
    supervisors = serializers.IntegerField()


class AdminUsersGovernorateItemSerializer(serializers.Serializer):
    governorate_id = serializers.IntegerField()
    governorate_name = serializers.CharField()
    users_count = serializers.IntegerField()


class AdminActiveVsInactiveSerializer(serializers.Serializer):
    active = serializers.IntegerField()
    inactive = serializers.IntegerField()


class AdminCustomersVsOwnersMonthSerializer(serializers.Serializer):
    month = serializers.CharField()
    customers = serializers.IntegerField()
    store_owners = serializers.IntegerField()


class AdminUsersAnalyticsSerializer(serializers.Serializer):
    new_users_monthly = AdminMonthlyCountItemSerializer(many=True)
    account_types = AdminUsersAccountTypesSerializer()
    users_by_governorate = AdminUsersGovernorateItemSerializer(many=True)
    active_vs_inactive = AdminActiveVsInactiveSerializer()
    customers_vs_owners_monthly = AdminCustomersVsOwnersMonthSerializer(
        many=True
    )


class AdminStoresStatusBucketSerializer(serializers.Serializer):
    approved = serializers.IntegerField()
    pending = serializers.IntegerField()
    rejected = serializers.IntegerField()
    suspended = serializers.IntegerField()


class AdminVerifiedVsUnverifiedSerializer(serializers.Serializer):
    verified = serializers.IntegerField()
    unverified = serializers.IntegerField()


class AdminStoresMonthlyGrowthItemSerializer(serializers.Serializer):
    month = serializers.CharField()
    new_stores = serializers.IntegerField()
    approved_stores = serializers.IntegerField()


class AdminTopStoreRankedItemSerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    username = serializers.CharField(allow_null=True)
    governorate_name = serializers.CharField()
    followers_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()
    active_products = serializers.IntegerField()
    score = serializers.IntegerField()


class AdminStoresStatusGovernorateItemSerializer(serializers.Serializer):
    governorate_id = serializers.IntegerField()
    governorate_name = serializers.CharField()
    approved = serializers.IntegerField()
    pending = serializers.IntegerField()
    rejected = serializers.IntegerField()
    suspended = serializers.IntegerField()
    total = serializers.IntegerField()


class AdminStoresAnalyticsSerializer(serializers.Serializer):
    stores_by_status = AdminStoresStatusBucketSerializer()
    verified_vs_unverified = AdminVerifiedVsUnverifiedSerializer()
    stores_monthly_growth = AdminStoresMonthlyGrowthItemSerializer(many=True)
    top_stores_ranked = AdminTopStoreRankedItemSerializer(many=True)
    stores_by_governorate = AdminAnalyticsGovernorateItemSerializer(many=True)
    stores_status_by_governorate = AdminStoresStatusGovernorateItemSerializer(
        many=True
    )


class AdminProductOrderedItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    orders_count = serializers.IntegerField()
    total_quantity = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    views_count = serializers.IntegerField()


class AdminProductLikedItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    likes_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()
    views_count = serializers.IntegerField()


class AdminProductViewedItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    views_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class AdminProductsOrdersMonthSerializer(serializers.Serializer):
    month = serializers.CharField()
    new_products = serializers.IntegerField()
    orders_count = serializers.IntegerField()


class AdminProductsOffersAnalyticsSerializer(serializers.Serializer):
    top_ordered_products = AdminProductOrderedItemSerializer(many=True)
    top_liked_products = AdminProductLikedItemSerializer(many=True)
    top_viewed_products = AdminProductViewedItemSerializer(many=True)
    products_orders_monthly = AdminProductsOrdersMonthSerializer(many=True)
    products_by_status = AnalyticsProductsByStatusSerializer()
    offers_vs_regular_orders = AnalyticsOffersVsRegularOrdersSerializer()


class AdminPlatformMetricsSerializer(serializers.Serializer):
    total_stores = serializers.IntegerField()
    approved_stores = serializers.IntegerField()
    pending_stores = serializers.IntegerField()
    rejected_stores = serializers.IntegerField()
    active_products = serializers.IntegerField()
    active_offers = serializers.IntegerField()
    total_likes = serializers.IntegerField()
    total_follows = serializers.IntegerField()
    total_users = serializers.IntegerField()
    open_reports = serializers.IntegerField()
    total_coordinator_sessions = serializers.IntegerField()
    users_stats = AdminUsersStatsSerializer()
    stores_stats = AdminStoresStatsSerializer()
    products_stats = AdminProductsStatsSerializer()
    engagement_stats = AdminEngagementStatsSerializer()
    stores_by_governorate = AdminAnalyticsGovernorateItemSerializer(many=True)
    products_by_category = StoreAnalyticsCategoryCountSerializer(many=True)
    top_stores = AdminAnalyticsTopStoreItemSerializer(many=True)
    overview = AdminOverviewAnalyticsSerializer()
    users_analytics = AdminUsersAnalyticsSerializer()
    stores_analytics = AdminStoresAnalyticsSerializer()
    products_offers_analytics = AdminProductsOffersAnalyticsSerializer()
    generated_at = serializers.DateTimeField()


class AdminPlatformMetricsFlatResponseSerializer(AdminPlatformMetricsSerializer):
    insights = AnalyticsInsightsSerializer()


class AdminPlatformAnalyticsResponseSerializer(serializers.Serializer):
    metrics = AdminPlatformMetricsSerializer()
    insights = AnalyticsInsightsSerializer()


class AdminUserListSerializer(serializers.ModelSerializer):
    district_name = serializers.CharField(
        source="district.name",
        read_only=True,
        allow_null=True,
    )
    phone = serializers.SerializerMethodField()
    has_admin_password = serializers.SerializerMethodField()
    active_permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "username",
            "email",
            "phone",
            "district_name",
            "is_active",
            "is_superuser",
            "has_admin_password",
            "created_at",
            "active_permissions",
        ]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_phone(self, obj):
        return getattr(obj, "phone", None)

    @extend_schema_field(serializers.BooleanField())
    def get_has_admin_password(self, obj):
        try:
            return obj.admin_panel_security is not None
        except AdminPanelSecurity.DoesNotExist:
            return False

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_active_permissions(self, obj):
        prefetched = getattr(obj, "_active_supervisor_permissions", None)
        if prefetched is not None:
            return [perm.permission_code for perm in prefetched]
        return list(
            obj.supervisor_permissions.filter(is_active=True)
            .order_by("permission_code")
            .values_list("permission_code", flat=True)
        )


class AdminUserStatusUpdateSerializer(serializers.Serializer):
    is_active = serializers.BooleanField(required=True)


class AdminOrderSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    order_number = serializers.CharField(read_only=True)
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    customer_id = serializers.IntegerField(read_only=True)
    customer_name = serializers.CharField(
        source="customer.full_name",
        read_only=True,
    )
    customer_email = serializers.EmailField(
        source="customer.email",
        read_only=True,
    )
    status = serializers.CharField(read_only=True)
    currency = serializers.CharField(read_only=True)
    total_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        read_only=True,
    )
    payment_method = serializers.CharField(read_only=True)
    items_count = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField(read_only=True)
    updated_at = serializers.DateTimeField(read_only=True)

    @extend_schema_field(serializers.IntegerField())
    def get_items_count(self, obj):
        return obj.items.count()


class AdminStoreEmployeeListSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    user_name = serializers.CharField(
        source="user.full_name",
        read_only=True,
    )
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_username = serializers.CharField(
        source="user.username",
        read_only=True,
        allow_null=True,
    )
    employment_status = serializers.CharField(read_only=True)
    permissions = serializers.ListField(
        child=serializers.CharField(),
        read_only=True,
    )
    invited_by_id = serializers.IntegerField(read_only=True, allow_null=True)
    created_at = serializers.DateTimeField(read_only=True)
    updated_at = serializers.DateTimeField(read_only=True)