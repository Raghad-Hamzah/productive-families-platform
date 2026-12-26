from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification, NotificationPreference
from .serializers import (
    NotificationPreferenceSerializer,
    NotificationReadAllResponseSerializer,
    NotificationSerializer,
    NotificationUnreadCountSerializer,
)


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
