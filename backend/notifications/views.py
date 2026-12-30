from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from audit.services import record_audit_log
from security.permissions import (
    has_admin_permission,
    is_admin_panel_verified_for_request,
)
from stores.models import Store

from .models import Notification, NotificationPreference
from .serializers import (
    AdminNotificationSendResponseSerializer,
    AdminNotificationSendSerializer,
    NotificationPreferenceSerializer,
    NotificationReadAllResponseSerializer,
    NotificationSerializer,
    NotificationUnreadCountSerializer,
)
from .services import create_notification, get_store_notification_recipients


class NotificationListPagination(PageNumberPagination):
    page_size = 20

    def get_paginated_response(self, data):
        unread_count = getattr(self, "_unread_count", 0)
        return Response(
            {
                "count": self.page.paginator.count,
                "next": self.get_next_link(),
                "previous": self.get_previous_link(),
                "unread_count": unread_count,
                "results": data,
            }
        )

    def get_paginated_response_schema(self, schema):
        base = super().get_paginated_response_schema(schema)
        base["properties"]["unread_count"] = {"type": "integer"}
        return base


class NotificationListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationSerializer
    pagination_class = NotificationListPagination

    def get_queryset(self):
        queryset = Notification.objects.filter(recipient=self.request.user)
        is_read = self.request.query_params.get("is_read", "").strip().lower()
        if is_read in {"true", "false"}:
            queryset = queryset.filter(is_read=(is_read == "true"))
        notification_type = self.request.query_params.get(
            "notification_type", ""
        ).strip()
        if notification_type:
            queryset = queryset.filter(notification_type=notification_type)
        return queryset.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        page = self.paginate_queryset(queryset)
        if page is not None:
            self.paginator._unread_count = unread_count
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(queryset, many=True)
        return Response(
            {
                "unread_count": unread_count,
                "results": serializer.data,
            }
        )

    @extend_schema(
        tags=["Notifications"],
        summary="عرض إشعارات المستخدم مرتبة بالأحدث مع عدد غير المقروء",
        parameters=[
            OpenApiParameter(name="is_read", type=bool, required=False),
            OpenApiParameter(name="notification_type", type=str, required=False),
        ],
        responses={200: NotificationSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="عرض عدد الإشعارات غير المقروءة للمستخدم الحالي",
        responses={200: NotificationUnreadCountSerializer},
    )
    def get(self, request):
        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        return Response(
            {"unread_count": unread_count},
            status=status.HTTP_200_OK,
        )


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="تحديد إشعار واحد كمقروء",
        request=None,
        responses={200: NotificationSerializer},
    )
    def post(self, request, notification_id):
        notification = get_object_or_404(
            Notification,
            pk=notification_id,
            recipient=request.user,
        )
        if not notification.is_read:
            notification.is_read = True
            notification.read_at = timezone.now()
            notification.save(update_fields=["is_read", "read_at"])
        return Response(
            NotificationSerializer(notification).data,
            status=status.HTTP_200_OK,
        )


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="تحديد جميع إشعارات المستخدم كمقروءة",
        request=None,
        responses={200: NotificationReadAllResponseSerializer},
    )
    def post(self, request):
        updated_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).update(
            is_read=True,
            read_at=timezone.now(),
        )
        return Response(
            {"updated_count": updated_count, "unread_count": 0},
            status=status.HTTP_200_OK,
        )


class NotificationPreferenceView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="عرض إعدادات وتفضيلات الإشعارات للمستخدم الحالي",
        responses={200: NotificationPreferenceSerializer},
    )
    def get(self, request):
        pref, _ = NotificationPreference.objects.get_or_create(user=request.user)
        return Response(
            NotificationPreferenceSerializer(pref).data,
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        tags=["Notifications"],
        summary="تحديث تفضيلات الإشعارات للمستخدم الحالي",
        request=NotificationPreferenceSerializer,
        responses={200: NotificationPreferenceSerializer},
    )
    def patch(self, request):
        pref, _ = NotificationPreference.objects.get_or_create(user=request.user)
        serializer = NotificationPreferenceSerializer(
            instance=pref,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_pref = serializer.save()
        return Response(
            NotificationPreferenceSerializer(updated_pref).data,
            status=status.HTTP_200_OK,
        )


class AdminNotificationSendView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Admin Notifications"],
        summary="إرسال إشعار إداري مباشر لمستخدم أو متجر (يتطلب صلاحية إدارية + 2FA)",
        request=AdminNotificationSendSerializer,
        responses={201: AdminNotificationSendResponseSerializer},
    )
    def post(self, request):
        if not has_admin_permission(request.user):
            raise PermissionDenied(
                "هذا المسار مخصص للمدير الرئيسي أو المشرفين ذوي الصلاحيات الإدارية الفعالة فقط."
            )
        if not is_admin_panel_verified_for_request(request):
            raise PermissionDenied(
                "يتطلب هذا المسار التحقق من كلمة سر لوحة الإدارة أولاً."
            )

        serializer = AdminNotificationSendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        recipients = {}
        target_user_id = data.get("user_id")
        target_store_id = data.get("store_id")
        if target_user_id is not None:
            target_user = get_object_or_404(
                User,
                pk=target_user_id,
                is_active=True,
            )
            recipients[target_user.id] = target_user
        if target_store_id is not None:
            target_store = get_object_or_404(Store, pk=target_store_id)
            for member in get_store_notification_recipients(target_store):
                recipients[member.id] = member

        resolved_type = (data.get("related_object_type") or "").strip()
        resolved_id = data.get("related_object_id")
        context_val = data.get("context")

        if context_val and not resolved_type:
            resolved_type = f"admin_notice:{context_val}"
        elif (
            not resolved_type
            and data["notification_type"] == Notification.NotificationType.ADMIN_NOTICE
            and target_store_id is not None
        ):
            resolved_type = "admin_notice:general"

        if resolved_id is None and target_store_id is not None:
            resolved_id = target_store_id

        created_notifications = []
        with transaction.atomic():
            for recipient in recipients.values():
                notif = create_notification(
                    recipient=recipient,
                    notification_type=data["notification_type"],
                    title=data["title"],
                    body=data["body"],
                    related_object_type=resolved_type,
                    related_object_id=resolved_id,
                )
                if notif is not None:
                    created_notifications.append(notif)

            record_audit_log(
                actor=request.user,
                action="send_admin_notification",
                target_type="Store" if target_store_id and not target_user_id else "User",
                target_id=target_store_id or target_user_id,
                metadata={
                    "title": data["title"],
                    "notification_type": data["notification_type"],
                    "context": context_val,
                    "store_id": target_store_id,
                    "recipient_ids": list(recipients.keys()),
                },
                request=request,
            )

        return Response(
            {
                "sent_count": len(created_notifications),
                "recipient_ids": [n.recipient_id for n in created_notifications],
                "notifications": NotificationSerializer(
                    created_notifications,
                    many=True,
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )
