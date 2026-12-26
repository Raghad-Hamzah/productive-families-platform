from django.db import transaction
from django.db.models import Exists, OuterRef, Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from config.exceptions import ConflictError
from notifications.models import Notification
from notifications.services import (
    create_notification,
    get_store_notification_recipients,
)
from orders.models import Order
from stores.models import Store, StoreBlockedUser

from .models import Conversation, ConversationMessage
from .permissions import (
    can_access_conversation,
    can_reply_store_conversations,
)
from .serializers import (
    ConversationCreateSerializer,
    ConversationMessageCreateSerializer,
    ConversationMessageSerializer,
    ConversationReadResponseSerializer,
    ConversationSerializer,
)


def _base_conversations_queryset():
    blocked_subquery = StoreBlockedUser.objects.filter(
        store_id=OuterRef("store_id"),
        user_id=OuterRef("customer_id"),
    )
    latest_messages_prefetch = Prefetch(
        "messages",
        queryset=ConversationMessage.objects.order_by("-created_at", "-id"),
        to_attr="_prefetched_messages_desc",
    )
    return (
        Conversation.objects.select_related("store", "customer", "order")
        .prefetch_related(latest_messages_prefetch)
        .annotate(_is_customer_blocked=Exists(blocked_subquery))
    )


class CustomerConversationListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ConversationCreateSerializer
        return ConversationSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["view_mode"] = "customer"
        return ctx

    def get_queryset(self):
        return _base_conversations_queryset().filter(
            customer=self.request.user
        ).order_by("-updated_at", "-id")

    @extend_schema(
        tags=["Messaging"],
        summary="عرض محادثات العميل الحالي",
        responses={200: ConversationSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Messaging"],
        summary="بدء أو استرجاع محادثة بين العميل والمتجر",
        request=ConversationCreateSerializer,
        responses={200: ConversationSerializer, 201: ConversationSerializer},
    )
    def post(self, request, *args, **kwargs):
        serializer = ConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        store = get_object_or_404(
            Store,
            pk=serializer.validated_data["store_id"],
            status=Store.Status.APPROVED,
            is_active=True,
        )
        if store.owner_id == request.user.id:
            raise PermissionDenied(
                "لا يمكن لمالك المتجر بدء محادثة مع متجره بصفته عميلاً."
            )

        if StoreBlockedUser.objects.filter(
            store=store,
            user=request.user,
        ).exists():
            raise PermissionDenied(
                "لا يمكنك مراسلة هذا المتجر لأن حسابك محظور لديه."
            )

        order_obj = None
        order_id = serializer.validated_data.get("order_id")
        if order_id is not None:
            order_obj = Order.objects.filter(
                pk=order_id,
                customer=request.user,
                store=store,
            ).first()
            if order_obj is None:
                raise serializers.ValidationError(
                    {
                        "order_id": (
                            "الطلب المحدد غير موجود أو لا يرتبط بك وبالمتجر المحدد."
                        )
                    }
                )

        existing = (
            _base_conversations_queryset()
            .filter(customer=request.user, store=store, order=order_obj)
            .order_by("-updated_at", "-id")
            .first()
        )
        if existing is not None:
            return Response(
                ConversationSerializer(
                    existing,
                    context={"request": request, "view_mode": "customer"},
                ).data,
                status=status.HTTP_200_OK,
            )

        conversation = Conversation.objects.create(
            customer=request.user,
            store=store,
            order=order_obj,
        )
        reloaded = _base_conversations_queryset().get(pk=conversation.pk)
        return Response(
            ConversationSerializer(
                reloaded,
                context={"request": request, "view_mode": "customer"},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class StoreConversationListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ConversationSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["view_mode"] = "store"
        return ctx

    def get_queryset(self):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        if not can_reply_store_conversations(self.request.user, store):
            raise PermissionDenied(
                "ليس لديك صلاحية الاطلاع على محادثات هذا المتجر."
            )
        return _base_conversations_queryset().filter(store=store).order_by(
            "-updated_at", "-id"
        )

    @extend_schema(
        tags=["Store Messaging"],
        summary="عرض محادثات المتجر (للمالك أو الموظف بصلاحية reply_to_conversations)",
        responses={200: ConversationSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class ConversationMessageListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def _get_authorized_conversation(self):
        conversation = get_object_or_404(
            Conversation.objects.select_related("customer", "store__owner"),
            pk=self.kwargs["conversation_id"],
        )
        if not can_access_conversation(self.request.user, conversation):
            raise PermissionDenied(
                "ليس لديك صلاحية الوصول إلى هذه المحادثة."
            )
        return conversation

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ConversationMessageCreateSerializer
        return ConversationMessageSerializer

    def get_queryset(self):
        conversation = self._get_authorized_conversation()
        return (
            ConversationMessage.objects.filter(conversation=conversation)
            .select_related("sender", "conversation")
            .order_by("created_at", "id")
        )

    @extend_schema(
        tags=["Messaging"],
        summary="عرض رسائل المحادثة",
        responses={200: ConversationMessageSerializer(many=True)},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        tags=["Messaging"],
        summary="إرسال رسالة جديدة داخل المحادثة",
        request=ConversationMessageCreateSerializer,
        responses={201: ConversationMessageSerializer},
    )
    def post(self, request, *args, **kwargs):
        conversation = self._get_authorized_conversation()

        if StoreBlockedUser.objects.filter(
            store=conversation.store,
            user=conversation.customer,
        ).exists():
            raise PermissionDenied(
                "لا يمكن إرسال الرسائل لأن العميل محظور من هذا المتجر."
            )

        if conversation.status != Conversation.Status.OPEN:
            raise ConflictError(
                "لا يمكن إرسال رسائل في محادثة مغلقة أو مؤرشفة."
            )

        serializer = ConversationMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            message = ConversationMessage.objects.create(
                conversation=conversation,
                sender=request.user,
                body=serializer.validated_data["body"],
                message_type=ConversationMessage.MessageType.TEXT,
            )
            Conversation.objects.filter(pk=conversation.pk).update(
                updated_at=timezone.now()
            )

            preview = message.body[:120]
            if request.user.id == conversation.customer_id:
                for recipient in get_store_notification_recipients(
                    conversation.store,
                    required_permission="reply_to_conversations",
                    exclude_user_id=request.user.id,
                ):
                    create_notification(
                        recipient=recipient,
                        notification_type=Notification.NotificationType.NEW_MESSAGE,
                        title=f"رسالة جديدة في متجر «{conversation.store.name}»",
                        body=f"{conversation.customer.full_name}: {preview}",
                        related_object_type="Conversation",
                        related_object_id=conversation.id,
                    )
            else:
                create_notification(
                    recipient=conversation.customer,
                    notification_type=Notification.NotificationType.NEW_MESSAGE,
                    title=f"رسالة جديدة من متجر «{conversation.store.name}»",
                    body=preview,
                    related_object_type="Conversation",
                    related_object_id=conversation.id,
                )

        reloaded = ConversationMessage.objects.select_related(
            "sender",
            "conversation",
        ).get(pk=message.pk)
        return Response(
            ConversationMessageSerializer(reloaded).data,
            status=status.HTTP_201_CREATED,
        )


class ConversationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Messaging"],
        summary="تحديد رسائل الطرف الآخر في المحادثة كمقروءة",
        request=None,
        responses={200: ConversationReadResponseSerializer},
    )
    def post(self, request, conversation_id):
        conversation = get_object_or_404(
            Conversation.objects.select_related("customer", "store"),
            pk=conversation_id,
        )
        if not can_access_conversation(request.user, conversation):
            raise PermissionDenied(
                "ليس لديك صلاحية الوصول إلى هذه المحادثة."
            )

        unread_qs = ConversationMessage.objects.filter(
            conversation=conversation,
            is_read=False,
        )
        if request.user.id == conversation.customer_id:
            unread_qs = unread_qs.exclude(sender_id=conversation.customer_id)
        else:
            unread_qs = unread_qs.filter(sender_id=conversation.customer_id)

        updated_count = unread_qs.update(is_read=True)
        return Response(
            {"updated_count": updated_count},
            status=status.HTTP_200_OK,
        )
