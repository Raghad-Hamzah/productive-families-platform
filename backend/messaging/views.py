from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Exists, OuterRef, Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.thumbnails import sanitize_product_image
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
    can_start_store_conversation,
)
from .serializers import (
    ConversationCreateSerializer,
    ConversationMessageCreateSerializer,
    ConversationMessageSerializer,
    ConversationOrderListResponseSerializer,
    ConversationReadResponseSerializer,
    ConversationSerializer,
    StoreConversationCreateSerializer,
)

User = get_user_model()


def _get_or_create_store_side_conversation(
    *,
    request,
    store,
    customer_id,
    order_id=None,
    allow_manage_orders=False,
):
    allowed = (
        can_start_store_conversation(request.user, store)
        if allow_manage_orders
        else can_reply_store_conversations(request.user, store)
    )
    if not allowed:
        raise PermissionDenied(
            "ليس لديك صلاحية بدء محادثة من طرف هذا المتجر."
        )

    target_customer = User.objects.filter(
        pk=customer_id,
        is_active=True,
    ).first()
    if target_customer is None:
        raise serializers.ValidationError(
            {"customer_id": "العميل المحدد غير موجود أو غير فعّال."}
        )

    if target_customer.id == store.owner_id:
        raise PermissionDenied(
            "لا يمكن فتح محادثة مع مالك المتجر بصفته عميلاً."
        )

    if StoreBlockedUser.objects.filter(
        store=store,
        user=target_customer,
    ).exists():
        raise PermissionDenied(
            "لا يمكن بدء محادثة لأن العميل محظور من هذا المتجر."
        )

    order_obj = None
    if order_id is not None:
        order_obj = Order.objects.filter(
            pk=order_id,
            customer=target_customer,
            store=store,
        ).first()
        if order_obj is None:
            raise serializers.ValidationError(
                {
                    "order_id": (
                        "الطلب المحدد غير موجود أو لا يرتبط بهذا العميل والمتجر."
                    )
                }
            )
    else:
        has_relationship = (
            Order.objects.filter(
                store=store,
                customer=target_customer,
            ).exists()
            or Conversation.objects.filter(
                store=store,
                customer=target_customer,
            ).exists()
        )
        if not has_relationship:
            raise PermissionDenied(
                "لا يمكن للتاجر بدء محادثة إلا مع عميل لديه طلب أو تعامل سابق مع المتجر."
            )

    existing = (
        _base_conversations_queryset()
        .filter(customer=target_customer, store=store, order=order_obj)
        .order_by("-updated_at", "-id")
        .first()
    )
    if existing is not None:
        return existing, False

    conversation = Conversation.objects.create(
        customer=target_customer,
        store=store,
        order=order_obj,
    )
    reloaded = _base_conversations_queryset().get(pk=conversation.pk)
    return reloaded, True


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
        summary="بدء أو استرجاع محادثة (للعميل أو من طرف التاجر/الموظف عبر customer_id)",
        request=ConversationCreateSerializer,
        responses={200: ConversationSerializer, 201: ConversationSerializer},
    )
    def post(self, request, *args, **kwargs):
        serializer = ConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        customer_id = serializer.validated_data.get("customer_id")
        order_id = serializer.validated_data.get("order_id")

        if customer_id is not None:
            store = get_object_or_404(
                Store,
                pk=serializer.validated_data["store_id"],
            )
            conversation, created = _get_or_create_store_side_conversation(
                request=request,
                store=store,
                customer_id=customer_id,
                order_id=order_id,
            )
            return Response(
                ConversationSerializer(
                    conversation,
                    context={"request": request, "view_mode": "store"},
                ).data,
                status=(
                    status.HTTP_201_CREATED
                    if created
                    else status.HTTP_200_OK
                ),
            )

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


class StoreConversationListView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StoreConversationCreateSerializer
        return ConversationSerializer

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

    @extend_schema(
        tags=["Store Messaging"],
        summary="بدء أو استرجاع محادثة من المتجر مع عميل (من صفحة الطلبات)",
        request=StoreConversationCreateSerializer,
        responses={200: ConversationSerializer, 201: ConversationSerializer},
    )
    def post(self, request, *args, **kwargs):
        store = get_object_or_404(Store, pk=self.kwargs["store_id"])
        serializer = StoreConversationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        conversation, created = _get_or_create_store_side_conversation(
            request=request,
            store=store,
            customer_id=serializer.validated_data["customer_id"],
            order_id=serializer.validated_data.get("order_id"),
            allow_manage_orders=True,
        )
        return Response(
            ConversationSerializer(
                conversation,
                context={"request": request, "view_mode": "store"},
            ).data,
            status=(
                status.HTTP_201_CREATED if created else status.HTTP_200_OK
            ),
        )


class ConversationMessageListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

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

        image_file = serializer.validated_data.get("image")
        clean_image = (
            sanitize_product_image(image_file)
            if image_file is not None
            else None
        )
        message_type = (
            ConversationMessage.MessageType.IMAGE
            if clean_image is not None
            else ConversationMessage.MessageType.TEXT
        )

        with transaction.atomic():
            message = ConversationMessage.objects.create(
                conversation=conversation,
                sender=request.user,
                body=serializer.validated_data["body"],
                image=clean_image,
                message_type=message_type,
            )
            Conversation.objects.filter(pk=conversation.pk).update(
                updated_at=timezone.now()
            )

            preview = (message.body or "").strip()[:120] or "صورة مرفقة"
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
                        actor=request.user,
                    )
            else:
                create_notification(
                    recipient=conversation.customer,
                    notification_type=Notification.NotificationType.NEW_MESSAGE,
                    title=f"رسالة جديدة من متجر «{conversation.store.name}»",
                    body=preview,
                    related_object_type="Conversation",
                    related_object_id=conversation.id,
                    actor=request.user,
                )

        reloaded = ConversationMessage.objects.select_related(
            "sender",
            "conversation",
        ).get(pk=message.pk)
        return Response(
            ConversationMessageSerializer(
                reloaded,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ConversationOrderListView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        tags=["Messaging"],
        summary="عرض ملخص طلبات العميل مع المتجر داخل المحادثة",
        responses={200: ConversationOrderListResponseSerializer},
    )
    def get(self, request, conversation_id):
        conversation = get_object_or_404(
            Conversation.objects.select_related("customer", "store"),
            pk=conversation_id,
        )
        if not can_access_conversation(request.user, conversation):
            raise PermissionDenied(
                "ليس لديك صلاحية الوصول إلى هذه المحادثة."
            )

        orders = (
            Order.objects.filter(
                store=conversation.store,
                customer=conversation.customer,
            )
            .prefetch_related("items__product__images")
            .order_by("-created_at", "-id")
        )
        results = []
        for order in orders:
            serialized_items = []
            for item in order.items.all():
                img_url = None
                if item.product is not None:
                    imgs = list(item.product.images.all())
                    primary = next(
                        (img for img in imgs if img.is_primary),
                        imgs[0] if imgs else None,
                    )
                    if primary is not None and primary.image:
                        raw = (
                            primary.thumbnail.url
                            if primary.thumbnail
                            else primary.image.url
                        )
                        img_url = request.build_absolute_uri(raw)
                serialized_items.append(
                    {
                        "order_id": order.id,
                        "status": order.status,
                        "product_id": item.product_id,
                        "product_name": item.product_name_snapshot,
                        "product_image": img_url,
                        "quantity": item.quantity,
                        "unit_price": f"{item.unit_price:.2f}",
                        "subtotal": f"{item.subtotal:.2f}",
                    }
                )
            first_item = serialized_items[0] if serialized_items else None
            results.append(
                {
                    "id": order.id,
                    "order_id": order.id,
                    "order_number": order.order_number,
                    "status": order.status,
                    "currency": order.currency,
                    "total_amount": f"{order.total_amount:.2f}",
                    "product_name": (
                        first_item["product_name"] if first_item else None
                    ),
                    "product_image": (
                        first_item["product_image"] if first_item else None
                    ),
                    "items": serialized_items,
                    "created_at": order.created_at,
                }
            )

        return Response(
            {
                "count": len(results),
                "results": results,
            },
            status=status.HTTP_200_OK,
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
