from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from stores.models import Store, StoreEmployee

from .models import StoreSupportMessage, SupportTicket


class SupportTicketSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(read_only=True)
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    store_id = serializers.IntegerField(read_only=True, allow_null=True)
    store_name = serializers.SerializerMethodField()
    replied_by_id = serializers.IntegerField(read_only=True, allow_null=True)
    replied_by_name = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            "id",
            "user_id",
            "user_email",
            "user_name",
            "store_id",
            "store_name",
            "subject",
            "category",
            "message",
            "status",
            "admin_reply",
            "replied_by_id",
            "replied_by_name",
            "replied_at",
            "created_at",
            "updated_at",
        ]

    @extend_schema_field(OpenApiTypes.STR)
    def get_store_name(self, obj):
        return obj.store.name if obj.store is not None else None

    @extend_schema_field(OpenApiTypes.STR)
    def get_replied_by_name(self, obj):
        return obj.replied_by.full_name if obj.replied_by is not None else None


class SupportTicketCreateSerializer(serializers.Serializer):
    store_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    subject = serializers.CharField(max_length=200)
    category = serializers.ChoiceField(
        choices=SupportTicket.Category.choices,
        required=False,
        default=SupportTicket.Category.OTHER,
    )
    message = serializers.CharField(max_length=4000)

    def validate_subject(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("عنوان التذكرة مطلوب.")
        return cleaned

    def validate_message(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("تفاصيل التذكرة مطلوبة.")
        return cleaned

    def validate(self, attrs):
        user = self.context["request"].user
        store_id = attrs.get("store_id")
        if store_id is not None:
            store = Store.objects.filter(pk=store_id).first()
            if store is None:
                raise serializers.ValidationError(
                    {"store_id": "المتجر المحدد غير موجود."}
                )
            is_owner = store.owner_id == user.id
            is_staff = StoreEmployee.objects.filter(
                store=store,
                user=user,
                employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
            ).exists()
            if not (is_owner or is_staff):
                raise PermissionDenied(
                    "لا يمكنك ربط التذكرة بمتجر لا تملكه ولا تعمل فيه."
                )
            attrs["store"] = store
        else:
            attrs["store"] = None
        return attrs

    def create(self, validated_data):
        ticket = SupportTicket.objects.create(
            user=self.context["request"].user,
            store=validated_data.get("store"),
            subject=validated_data["subject"],
            category=validated_data.get(
                "category",
                SupportTicket.Category.OTHER,
            ),
            message=validated_data["message"],
            status=SupportTicket.Status.OPEN,
        )
        return SupportTicket.objects.select_related(
            "user",
            "store",
            "replied_by",
        ).get(pk=ticket.pk)


class AdminSupportTicketUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=SupportTicket.Status.choices,
        required=False,
    )
    admin_reply = serializers.CharField(
        max_length=4000,
        required=False,
        allow_blank=True,
    )

    def validate_admin_reply(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        if "status" not in attrs and "admin_reply" not in attrs:
            raise serializers.ValidationError(
                {"detail": "يجب تحديد status أو admin_reply لتحديث التذكرة."}
            )
        return attrs


class StoreSupportMessageSerializer(serializers.ModelSerializer):
    store_id = serializers.IntegerField(read_only=True)
    store_name = serializers.CharField(source="store.name", read_only=True)
    sender_id = serializers.IntegerField(read_only=True)
    sender_name = serializers.CharField(
        source="sender.full_name",
        read_only=True,
    )
    sender_email = serializers.EmailField(
        source="sender.email",
        read_only=True,
    )

    class Meta:
        model = StoreSupportMessage
        fields = [
            "id",
            "store_id",
            "store_name",
            "sender_id",
            "sender_name",
            "sender_email",
            "is_from_admin",
            "body",
            "is_read",
            "created_at",
        ]


class StoreSupportMessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=4000)

    def validate_body(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("نص الرسالة مطلوب.")
        return cleaned


class AdminStoreSupportLastMessageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    sender_id = serializers.IntegerField()
    sender_name = serializers.CharField()
    is_from_admin = serializers.BooleanField()
    body = serializers.CharField()
    is_read = serializers.BooleanField()
    created_at = serializers.DateTimeField()


class AdminStoreSupportChatSummarySerializer(serializers.Serializer):
    store_id = serializers.IntegerField()
    store_name = serializers.CharField()
    store_username = serializers.CharField(allow_null=True)
    owner_id = serializers.IntegerField()
    owner_name = serializers.CharField()
    owner_email = serializers.EmailField()
    last_message = AdminStoreSupportLastMessageSerializer(allow_null=True)
    unread_count = serializers.IntegerField()
    messages_count = serializers.IntegerField()
    last_message_at = serializers.DateTimeField(allow_null=True)
