from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated

from security.permissions import is_admin_panel_verified_for_request

from .models import AuditLog
from .serializers import AuditLogSerializer


class AdminAuditLogListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        if not self.request.user.is_superuser:
            raise PermissionDenied(
                "الاطلاع على سجل التدقيق مقتصر على المدير الرئيسي فقط."
            )
        if not is_admin_panel_verified_for_request(self.request):
            raise PermissionDenied(
                "يتطلب الاطلاع على سجل التدقيق التحقق من كلمة سر لوحة الإدارة أولاً."
            )

        queryset = AuditLog.objects.select_related("actor")

        action = self.request.query_params.get("action", "").strip()
        if action:
            queryset = queryset.filter(action=action)

        target_type = self.request.query_params.get("target_type", "").strip()
        if target_type:
            queryset = queryset.filter(target_type=target_type)

        actor_id = self.request.query_params.get("actor_id", "").strip()
        if actor_id:
            try:
                parsed_actor_id = int(actor_id)
            except ValueError as exc:
                raise serializers.ValidationError(
                    {"actor_id": "يجب أن يكون actor_id رقماً صحيحاً."}
                ) from exc
            queryset = queryset.filter(actor_id=parsed_actor_id)

        return queryset.order_by("-created_at")

    @extend_schema(
        tags=["Admin Audit Logs"],
        summary="عرض سجل التدقيق الأمني (للمدير الرئيسي + 2FA فقط)",
        parameters=[
            OpenApiParameter(name="action", type=str, required=False),
            OpenApiParameter(name="target_type", type=str, required=False),
            OpenApiParameter(name="actor_id", type=int, required=False),
        ],
        responses={200: AuditLogSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)