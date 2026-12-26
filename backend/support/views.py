from django.db import transaction
from django.db.models import Q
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

from .models import SupportTicket
from .serializers import (
    AdminSupportTicketUpdateSerializer,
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
