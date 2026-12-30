from django.db import transaction
from django.db.models import Count, Max, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record_audit_log
from notifications.models import Notification
from notifications.services import create_notification
from security.permissions import has_admin_permission_with_2fa
from stores.models import Store, StoreEmployee

from .models import StoreSupportMessage, SupportTicket
from .serializers import (
    AdminStoreSupportChatSummarySerializer,
    AdminSupportTicketUpdateSerializer,
    StoreSupportMessageCreateSerializer,
    StoreSupportMessageSerializer,
    SupportTicketCreateSerializer,
    SupportTicketSerializer,
)


def _require_support_admin(request):
    if not has_admin_permission_with_2fa(request, "manage_reports"):
        raise PermissionDenied(
            "يتطلب هذا المسار صلاحية manage_reports مع التحقق من كلمة سر لوحة الإدارة."
        )


class SupportTicketListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return SupportTicketCreateSerializer
        return SupportTicketSerializer

    def get_queryset(self):
        queryset = SupportTicket.objects.select_related(
            "user",
            "store",
            "replied_by",
        ).filter(user=self.request.user)
        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(SupportTicket.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة التذكرة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)
        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Support"],
        summary="عرض تذاكر الدعم الخاصة بالمستخدم الحالي",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
        ],
        responses={200: SupportTicketSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Support"],
        summary="إرسال تذكرة دعم ومساعدة جديدة",
        request=SupportTicketCreateSerializer,
        responses={201: SupportTicketSerializer},
    )
    def post(self, request, *args, **kwargs):
        serializer = SupportTicketCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        ticket = serializer.save()
        return Response(
            SupportTicketSerializer(ticket).data,
            status=status.HTTP_201_CREATED,
        )


class AdminSupportTicketListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SupportTicketSerializer

    def get_queryset(self):
        _require_support_admin(self.request)
        queryset = SupportTicket.objects.select_related(
            "user",
            "store",
            "replied_by",
        )

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter:
            if status_filter not in set(SupportTicket.Status.values):
                raise serializers.ValidationError(
                    {"status": "حالة التذكرة غير صالحة."}
                )
            queryset = queryset.filter(status=status_filter)

        category_filter = self.request.query_params.get("category", "").strip()
        if category_filter:
            if category_filter not in set(SupportTicket.Category.values):
                raise serializers.ValidationError(
                    {"category": "تصنيف التذكرة غير صالح."}
                )
            queryset = queryset.filter(category=category_filter)

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(subject__icontains=search)
                | Q(message__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__full_name__icontains=search)
            )

        return queryset.order_by("-created_at", "-id")

    @extend_schema(
        tags=["Admin Support"],
        summary="عرض تذاكر الدعم والمساعدة في لوحة الإدارة (manage_reports)",
        parameters=[
            OpenApiParameter(name="status", type=str, required=False),
            OpenApiParameter(name="category", type=str, required=False),
            OpenApiParameter(name="search", type=str, required=False),
        ],
        responses={200: SupportTicketSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AdminSupportTicketUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Support"],
        summary="الرد على تذكرة دعم أو تحديث حالتها مع إشعار المستخدم وAuditLog",
        request=AdminSupportTicketUpdateSerializer,
        responses={200: SupportTicketSerializer},
    )
    def patch(self, request, ticket_id):
        _require_support_admin(request)

        ticket = get_object_or_404(
            SupportTicket.objects.select_related("user", "store", "replied_by"),
            pk=ticket_id,
        )
        serializer = AdminSupportTicketUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        previous_status = ticket.status
        new_status = serializer.validated_data.get("status", ticket.status)
        has_reply_field = "admin_reply" in serializer.validated_data
        new_reply = (
            serializer.validated_data["admin_reply"]
            if has_reply_field
            else ticket.admin_reply
        )

        with transaction.atomic():
            update_fields = ["status", "updated_at"]
            ticket.status = new_status
            if has_reply_field:
                ticket.admin_reply = new_reply
                update_fields.append("admin_reply")
                if new_reply:
                    ticket.replied_by = request.user
                    ticket.replied_at = timezone.now()
                    update_fields.extend(["replied_by", "replied_at"])
            elif new_status != previous_status and ticket.replied_by is None:
                ticket.replied_by = request.user
                ticket.replied_at = timezone.now()
                update_fields.extend(["replied_by", "replied_at"])

            ticket.save(update_fields=update_fields)

            record_audit_log(
                actor=request.user,
                action="reply_support_ticket",
                target_type="SupportTicket",
                target_id=ticket.id,
                metadata={
                    "previous_status": previous_status,
                    "new_status": ticket.status,
                    "has_reply": bool(ticket.admin_reply),
                },
                request=request,
            )

            notif_body = (
                f"تم تحديث تذكرتك «{ticket.subject}» إلى الحالة: {ticket.status}."
            )
            if ticket.admin_reply:
                notif_body += f"\nرد الدعم: {ticket.admin_reply}"

            create_notification(
                recipient=ticket.user,
                notification_type=Notification.NotificationType.ADMIN_NOTICE,
                title=f"تحديث تذكرة الدعم #{ticket.id}",
                body=notif_body,
                related_object_type="SupportTicket",
                related_object_id=ticket.id,
                actor=request.user,
            )

        reloaded = SupportTicket.objects.select_related(
            "user",
            "store",
            "replied_by",
        ).get(pk=ticket.pk)
        return Response(
            SupportTicketSerializer(reloaded).data,
            status=status.HTTP_200_OK,
        )


def _can_access_store_support_chat(user, store):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if store.owner_id == user.id:
        return True
    return StoreEmployee.objects.filter(
        store=store,
        user=user,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
    ).exists()


def _get_store_support_member_recipients(store, exclude_user_id=None):
    recipients = {}
    if (
        store.owner_id
        and store.owner.is_active
        and store.owner_id != exclude_user_id
    ):
        recipients[store.owner_id] = store.owner
    for emp in StoreEmployee.objects.select_related("user").filter(
        store=store,
        employment_status=StoreEmployee.EmploymentStatus.ACTIVE,
        user__is_active=True,
    ):
        if emp.user_id != exclude_user_id:
            recipients[emp.user_id] = emp.user
    return list(recipients.values())


class StoreSupportChatListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def _get_authorized_store(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if not _can_access_store_support_chat(self.request.user, store):
            raise PermissionDenied(
                "فقط مالك المتجر أو موظفوه النشطون يمكنهم الوصول لمحادثة الدعم."
            )
        return store

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreSupportMessageCreateSerializer
        return StoreSupportMessageSerializer

    def get_queryset(self):
        store = self._get_authorized_store()
        StoreSupportMessage.objects.filter(
            store=store,
            is_from_admin=True,
            is_read=False,
        ).update(is_read=True)
        return (
            StoreSupportMessage.objects.filter(store=store)
            .select_related("store", "sender")
            .order_by("created_at", "id")
        )

    @extend_schema(
        tags=["Support"],
        summary="عرض رسائل محادثة الدعم المباشرة للمتجر مع الإدارة",
        responses={200: StoreSupportMessageSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Support"],
        summary="إرسال رسالة جديدة من المتجر إلى الإدارة في محادثة الدعم المباشرة",
        request=StoreSupportMessageCreateSerializer,
        responses={201: StoreSupportMessageSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = self._get_authorized_store()
        serializer = StoreSupportMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = StoreSupportMessage.objects.create(
            store=store,
            sender=request.user,
            is_from_admin=False,
            body=serializer.validated_data["body"],
            is_read=False,
        )
        reloaded = StoreSupportMessage.objects.select_related(
            "store", "sender"
        ).get(pk=message.pk)
        return Response(
            StoreSupportMessageSerializer(reloaded).data,
            status=status.HTTP_201_CREATED,
        )


class AdminStoreSupportChatListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AdminStoreSupportChatSummarySerializer

    def get_queryset(self):
        _require_support_admin(self.request)
        latest_prefetch = Prefetch(
            "support_messages",
            queryset=StoreSupportMessage.objects.select_related("sender").order_by(
                "-created_at", "-id"
            ),
            to_attr="_support_messages_desc",
        )
        queryset = (
            Store.objects.filter(support_messages__isnull=False)
            .select_related("owner")
            .prefetch_related(latest_prefetch)
            .annotate(
                last_message_at=Max("support_messages__created_at"),
                messages_count=Count("support_messages", distinct=True),
                unread_count=Count(
                    "support_messages",
                    filter=Q(
                        support_messages__is_from_admin=False,
                        support_messages__is_read=False,
                    ),
                    distinct=True,
                ),
            )
        )
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(username__icontains=search.lstrip("@"))
                | Q(owner__full_name__icontains=search)
                | Q(owner__email__icontains=search)
            )
        return queryset.order_by("-last_message_at", "-id")

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        stores = page if page is not None else queryset

        payload = []
        for store in stores:
            msgs = getattr(store, "_support_messages_desc", [])
            last_msg = msgs[0] if msgs else None
            payload.append(
                {
                    "store_id": store.id,
                    "store_name": store.name,
                    "store_username": store.username,
                    "owner_id": store.owner_id,
                    "owner_name": store.owner.full_name,
                    "owner_email": store.owner.email,
                    "last_message": (
                        {
                            "id": last_msg.id,
                            "sender_id": last_msg.sender_id,
                            "sender_name": last_msg.sender.full_name,
                            "is_from_admin": last_msg.is_from_admin,
                            "body": last_msg.body,
                            "is_read": last_msg.is_read,
                            "created_at": last_msg.created_at,
                        }
                        if last_msg is not None
                        else None
                    ),
                    "unread_count": int(store.unread_count or 0),
                    "messages_count": int(store.messages_count or 0),
                    "last_message_at": store.last_message_at,
                }
            )

        serializer = self.get_serializer(payload, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @extend_schema(
        tags=["Admin Support"],
        summary="قائمة محادثات دعم المتاجر مع الإدارة (manage_reports)",
        parameters=[
            OpenApiParameter(name="search", type=str, required=False),
        ],
        responses={200: AdminStoreSupportChatSummarySerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class AdminStoreSupportMessageListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreSupportMessageCreateSerializer
        return StoreSupportMessageSerializer

    def _get_store(self):
        return get_object_or_404(
            Store.objects.select_related("owner"),
            pk=self.kwargs["store_id"],
        )

    def get_queryset(self):
        _require_support_admin(self.request)
        store = self._get_store()
        StoreSupportMessage.objects.filter(
            store=store,
            is_from_admin=False,
            is_read=False,
        ).update(is_read=True)
        return (
            StoreSupportMessage.objects.filter(store=store)
            .select_related("store", "sender")
            .order_by("created_at", "id")
        )

    @extend_schema(
        tags=["Admin Support"],
        summary="عرض رسائل محادثة دعم متجر معين للإدارة (manage_reports)",
        responses={200: StoreSupportMessageSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Admin Support"],
        summary="رد الإدارة على محادثة دعم المتجر مع إرسال إشعار لأعضاء المتجر وAuditLog",
        request=StoreSupportMessageCreateSerializer,
        responses={201: StoreSupportMessageSerializer},
    )
    def post(self, request, *args, **kwargs):
        _require_support_admin(request)
        store = self._get_store()
        serializer = StoreSupportMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            StoreSupportMessage.objects.filter(
                store=store,
                is_from_admin=False,
                is_read=False,
            ).update(is_read=True)

            message = StoreSupportMessage.objects.create(
                store=store,
                sender=request.user,
                is_from_admin=True,
                body=serializer.validated_data["body"],
                is_read=False,
            )
            record_audit_log(
                actor=request.user,
                action="reply_store_support_chat",
                target_type="StoreSupportMessage",
                target_id=message.id,
                metadata={"store_id": store.id},
                request=request,
            )
            preview = message.body[:120]
            for recipient in _get_store_support_member_recipients(
                store,
                exclude_user_id=request.user.id,
            ):
                create_notification(
                    recipient=recipient,
                    notification_type=Notification.NotificationType.ADMIN_NOTICE,
                    title=f"رد من الإدارة لمتجر «{store.name}»",
                    body=preview,
                    related_object_type="StoreSupportMessage",
                    related_object_id=message.id,
                )

        reloaded = StoreSupportMessage.objects.select_related(
            "store", "sender"
        ).get(pk=message.pk)
        return Response(
            StoreSupportMessageSerializer(reloaded).data,
            status=status.HTTP_201_CREATED,
        )
