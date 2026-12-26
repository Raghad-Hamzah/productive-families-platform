from django.db import transaction
from django.db.models import Count, OuterRef, Subquery
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import NotAuthenticated, PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Product

from .gateway import (
    check_coordinator_health,
    request_coordinator_chat,
    request_coordinator_plan,
    request_coordinator_speak,
    request_coordinator_swap,
    request_coordinator_transcribe,
)
from .models import CoordinatorMessage, CoordinatorSession
from .serializers import (
    CoordinatorChatRequestSerializer,
    CoordinatorChatResponseSerializer,
    CoordinatorHealthResponseSerializer,
    CoordinatorPlanRequestSerializer,
    CoordinatorPlanResponseSerializer,
    CoordinatorSessionDetailSerializer,
    CoordinatorSessionSummarySerializer,
    CoordinatorSpeakRequestSerializer,
    CoordinatorSwapRequestSerializer,
    CoordinatorSwapResponseSerializer,
    CoordinatorTranscribeRequestSerializer,
    CoordinatorTranscribeResponseSerializer,
)
from .services import (
    build_platform_live_snapshot,
    build_similar_products_payload,
    enrich_extracted_context,
    get_active_categories_payload,
    get_candidate_products,
    infer_currency_from_message,
    normalize_budget_options,
    parse_positive_decimal,
    parse_positive_int,
    parse_positive_int_list,
    persist_chat_turn,
    prepare_chat_image_payload,
    rebuild_session_messages,
    resolve_location_from_names,
    save_coordinator_plan_history,
    should_send_candidate_sample_for_cost_estimation,
    verify_and_build_plan_response,
    verify_and_build_swap_response,
)


class CoordinatorPlanView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Coordinator"],
        summary="تخطيط باقة مناسبة متكاملة عبر المنسق الذكي (مجاني ومفتوح للجميع)",
        request=CoordinatorPlanRequestSerializer,
        responses={200: CoordinatorPlanResponseSerializer},
    )
    def post(self, request):
        serializer = CoordinatorPlanRequestSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        candidates_payload, candidate_map = get_candidate_products(
            currency=data["currency"],
            governorate_id=data["resolved_governorate_id"],
            district_id=data["resolved_district_id"],
            excluded_product_ids=data["excluded_product_ids"],
        )

        ai_payload = {
            "occasion": data["occasion"],
            "message": data["message"],
            "budget": f"{data['budget']:.2f}",
            "currency": data["currency"],
            "target_location": data["target_location"],
            "preferences": data["preferences"],
            "active_categories": get_active_categories_payload(),
            "candidates": candidates_payload,
        }

        ai_response = request_coordinator_plan(ai_payload)
        result = verify_and_build_plan_response(
            ai_response=ai_response,
            candidate_map=candidate_map,
            budget=data["budget"],
            currency=data["currency"],
            request=request,
            occasion=data["occasion"],
        )

        save_coordinator_plan_history(
            user=request.user,
            request_data={
                "occasion": data["occasion"],
                "message": data["message"],
                "governorate_id": data["resolved_governorate_id"],
                "district_id": data["resolved_district_id"],
                "preferences": data["preferences"],
            },
            plan_response=result,
        )

        return Response(result, status=status.HTTP_200_OK)


class CoordinatorSwapView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Coordinator"],
        summary="استبدال عنصر داخل الباقة ببدائل حقيقية ضمن الميزانية المتبقية",
        request=CoordinatorSwapRequestSerializer,
        responses={200: CoordinatorSwapResponseSerializer},
    )
    def post(self, request):
        serializer = CoordinatorSwapRequestSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        candidates_payload, candidate_map = get_candidate_products(
            currency=data["currency"],
            governorate_id=data["resolved_governorate_id"],
            district_id=data["resolved_district_id"],
            excluded_product_ids=data["excluded_product_ids"],
            category_id=data.get("category_id"),
        )

        ai_payload = {
            "slot_key": data["slot_key"] or "general",
            "target_product_id": data["target_product_id"],
            "category_id": data.get("category_id"),
            "remaining_budget": f"{data['remaining_budget']:.2f}",
            "currency": data["currency"],
            "target_location": data["target_location"],
            "preferences": data["preferences"],
            "excluded_product_ids": data["excluded_product_ids"],
            "candidates": candidates_payload,
        }

        ai_response = request_coordinator_swap(ai_payload)
        result = verify_and_build_swap_response(
            ai_response=ai_response,
            candidate_map=candidate_map,
            slot_key=data["slot_key"],
            request=request,
        )
        return Response(result, status=status.HTTP_200_OK)


class CoordinatorHealthView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Coordinator"],
        summary="فحص جاهزية خدمة المنسق الذكي (coordinator-service)",
        responses={200: CoordinatorHealthResponseSerializer},
    )
    def get(self, request):
        health_data = check_coordinator_health()
        safe_payload = {
            "healthy": bool(health_data.get("healthy", True)),
            "service": health_data.get("service", "coordinator-service"),
            "engine": health_data.get("engine", ""),
            "llm_ready": health_data.get("llm_ready"),
            "agent_ready": health_data.get("agent_ready"),
            "provider": health_data.get("provider"),
            "model": health_data.get("model"),
        }
        return Response(safe_payload, status=status.HTTP_200_OK)


class CoordinatorTranscribeView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=["Coordinator"],
        summary="تفريغ الصوت إلى نص للمنسق الذكي عبر خدمة الذكاء الاصطناعي",
        request=CoordinatorTranscribeRequestSerializer,
        responses={200: CoordinatorTranscribeResponseSerializer},
    )
    def post(self, request):
        serializer = CoordinatorTranscribeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ai_response = request_coordinator_transcribe(
            serializer.validated_data["audio"]
        )
        return Response(
            {
                "text": str(ai_response.get("text") or "").strip(),
                "source": str(ai_response.get("source") or "gemini").strip()
                or "gemini",
            },
            status=status.HTTP_200_OK,
        )


class CoordinatorSpeakView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        tags=["Coordinator"],
        summary="تحويل نص المنسق الذكي إلى صوت عبر خدمة الذكاء الاصطناعي",
        request=CoordinatorSpeakRequestSerializer,
        responses={(200, "audio/mpeg"): OpenApiTypes.BINARY},
    )
    def post(self, request):
        serializer = CoordinatorSpeakRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        audio_bytes, content_type, tts_engine = request_coordinator_speak(
            serializer.validated_data["text"],
            voice=serializer.validated_data.get("voice"),
        )
        http_response = HttpResponse(
            audio_bytes,
            content_type=content_type,
            status=status.HTTP_200_OK,
        )
        if tts_engine:
            http_response["X-TTS-Engine"] = tts_engine
        return http_response


class CoordinatorChatView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        tags=["Coordinator"],
        summary="المحادثة التفاعلية الحرة مع المنسق الذكي والتخطيط التلقائي عند الجاهزية",
        request=CoordinatorChatRequestSerializer,
        responses={200: CoordinatorChatResponseSerializer},
    )
    def post(self, request):
        serializer = CoordinatorChatRequestSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        session_id = data.get("session_id")
        session_obj = None
        if session_id is not None:
            if not request.user or not request.user.is_authenticated:
                raise NotAuthenticated(
                    "يجب تسجيل الدخول لاستكمال جلسة محادثة محفوظة."
                )
            session_obj = get_object_or_404(CoordinatorSession, pk=session_id)
            if session_obj.user_id != request.user.id:
                raise PermissionDenied(
                    "ليس لديك صلاحية الوصول إلى جلسة المنسق هذه."
                )

        message = data["message"]
        history = data["history"]
        ctx = data["context"]
        resolved_gov_id = data["resolved_governorate_id"]
        resolved_dist_id = data["resolved_district_id"]
        target_location = data["target_location"]
        req_locked_ids = list(dict.fromkeys(ctx.get("locked_product_ids") or []))
        current_plan_items = ctx.get("current_plan_items") or []
        req_single_store = bool(ctx.get("single_store_preferred", False))
        req_price_mode = ctx.get("price_mode") or "balanced"
        locked_set = set(req_locked_ids)
        req_excluded_ids = [
            pid
            for pid in dict.fromkeys(ctx.get("excluded_product_ids") or [])
            if pid not in locked_set
        ]

        known_currency = ctx.get("currency") or infer_currency_from_message(
            message
        )
        active_categories = get_active_categories_payload()

        uploaded_image = data.get("image")
        has_image = uploaded_image is not None
        image_base64 = None
        image_mime_type = None
        visually_matched_product_ids = []
        visual_score_map = {}
        image_note = None
        if has_image:
            (
                image_base64,
                image_mime_type,
                visually_matched_product_ids,
                visual_score_map,
                cleaned_filename,
            ) = prepare_chat_image_payload(uploaded_image)
            image_note = cleaned_filename or "تم إرفاق صورة للبحث والاستشارة."

        candidates_payload = []
        candidate_map = {}
        candidates_currency = None
        if (
            known_currency is not None
            or should_send_candidate_sample_for_cost_estimation(
                message,
                ctx,
                has_image=has_image,
            )
        ):
            candidates_currency = known_currency or Product.Currency.YER
            candidates_payload, candidate_map = get_candidate_products(
                currency=candidates_currency,
                governorate_id=resolved_gov_id,
                district_id=resolved_dist_id,
                excluded_product_ids=req_excluded_ids,
            )

        ctx_budget = parse_positive_decimal(ctx.get("budget"))
        req_guest_count = parse_positive_int(ctx.get("guest_count"))
        voice_mode = data.get("voice_mode")
        saved_session_matched_ids = (
            parse_positive_int_list(
                session_obj.context.get("visually_matched_product_ids")
            )
            if session_obj and isinstance(session_obj.context, dict)
            else []
        )
        ctx_matched_ids = parse_positive_int_list(
            ctx.get("visually_matched_product_ids")
        )
        session_visually_matched_ids = (
            visually_matched_product_ids
            if has_image
            else list(
                dict.fromkeys(
                    [*saved_session_matched_ids, *ctx_matched_ids]
                )
            )
        )
        ai_context = {
            "occasion": ctx.get("occasion"),
            "budget": f"{ctx_budget}" if ctx_budget is not None else None,
            "currency": ctx.get("currency"),
            "target_location": target_location,
            "preferences": ctx.get("preferences") or [],
            "excluded_product_ids": req_excluded_ids,
            "locked_product_ids": req_locked_ids,
            "current_plan_items": current_plan_items,
            "single_store_preferred": req_single_store,
            "price_mode": req_price_mode,
            "visually_matched_product_ids": session_visually_matched_ids,
        }
        if req_guest_count is not None:
            ai_context["guest_count"] = req_guest_count

        chat_request_payload = {
            "message": message,
            "history": history,
            "context": ai_context,
            "active_categories": active_categories,
            "candidates": candidates_payload,
            "platform_snapshot": build_platform_live_snapshot(message),
        }
        if voice_mode is not None:
            chat_request_payload["voice_mode"] = voice_mode
        if has_image:
            chat_request_payload["image_base64"] = image_base64
            chat_request_payload["image_mime_type"] = image_mime_type
            chat_request_payload["visually_matched_product_ids"] = (
                visually_matched_product_ids
            )
        elif session_visually_matched_ids:
            chat_request_payload["visually_matched_product_ids"] = (
                session_visually_matched_ids
            )

        ai_response = request_coordinator_chat(chat_request_payload)

        raw_matched_ids = ai_response.get("matched_product_ids")
        effective_matched_ids = (
            parse_positive_int_list(raw_matched_ids)
            if isinstance(raw_matched_ids, list) and raw_matched_ids
            else visually_matched_product_ids
        )
        similar_products = build_similar_products_payload(
            effective_matched_ids,
            request,
            score_map=visual_score_map,
        )
        image_match_mode = (
            str(ai_response.get("image_match_mode") or "none").strip() or "none"
        )

        extracted_context = enrich_extracted_context(
            ai_response.get("extracted_context")
        )
        action = (
            "plan" if ai_response.get("action") == "plan" else "chat"
        )
        reply = str(ai_response.get("reply") or "").strip()
        raw_source = ai_response.get("source")
        source = raw_source if raw_source in {"gemini", "fallback"} else "gemini"
        raw_suggestions = ai_response.get("suggested_replies")
        suggested_replies = (
            [str(item).strip() for item in raw_suggestions if str(item).strip()]
            if isinstance(raw_suggestions, list)
            else []
        )
        budget_options = normalize_budget_options(
            ai_response.get("budget_options")
        )
        guest_count = (
            parse_positive_int(ai_response.get("guest_count"))
            or extracted_context.get("guest_count")
            or req_guest_count
        )
        if ai_response.get("image_note"):
            image_note = str(ai_response["image_note"]).strip() or image_note

        plan_gov_id = resolved_gov_id
        plan_dist_id = resolved_dist_id
        plan_target_location = target_location
        if (
            extracted_context.get("governorate_id") is not None
            or extracted_context.get("district_id") is not None
        ):
            ext_gov_id, ext_dist_id, ext_loc = resolve_location_from_names(
                governorate_name=extracted_context.get("governorate_name"),
                district_name=extracted_context.get("district_name"),
            )
            if ext_gov_id is not None or ext_dist_id is not None:
                plan_gov_id = ext_gov_id
                plan_dist_id = ext_dist_id
                plan_target_location = ext_loc

        plan_currency = (
            extracted_context.get("currency")
            or ctx.get("currency")
            or known_currency
        )
        plan_budget = (
            parse_positive_decimal(extracted_context.get("budget"))
            or ctx_budget
        )
        plan_occasion = (
            extracted_context.get("occasion") or ctx.get("occasion") or ""
        )
        plan_preferences = (
            extracted_context.get("preferences")
            or ctx.get("preferences")
            or []
        )

        ext_locked_ids = extracted_context.get("locked_product_ids") or []
        ext_excluded_ids = extracted_context.get("excluded_product_ids") or []
        ext_excluded_set = set(ext_excluded_ids)
        merged_locked_ids = list(
            dict.fromkeys(
                [
                    *(pid for pid in req_locked_ids if pid not in ext_excluded_set),
                    *ext_locked_ids,
                ]
            )
        )
        merged_locked_set = set(merged_locked_ids)
        merged_excluded_ids = [
            pid
            for pid in dict.fromkeys([*req_excluded_ids, *ext_excluded_ids])
            if pid not in merged_locked_set
        ]
        ext_single_store = extracted_context.get("single_store_preferred")
        merged_single_store = (
            ext_single_store if ext_single_store is not None else req_single_store
        )
        ext_price_mode = extracted_context.get("price_mode")
        merged_price_mode = (
            ext_price_mode if ext_price_mode is not None else req_price_mode
        )

        verified_plan = None
        if action == "plan":
            if plan_currency in {"SAR", "YER"} and plan_budget is not None:
                needs_plan_call = (
                    not candidates_payload
                    or ai_response.get("plan") is None
                    or plan_currency != candidates_currency
                    or (plan_gov_id, plan_dist_id)
                    != (resolved_gov_id, resolved_dist_id)
                    or set(merged_excluded_ids) != set(req_excluded_ids)
                    or set(merged_locked_ids) != set(req_locked_ids)
                    or merged_single_store != req_single_store
                    or merged_price_mode != req_price_mode
                )
                if needs_plan_call:
                    candidates_payload, candidate_map = get_candidate_products(
                        currency=plan_currency,
                        governorate_id=plan_gov_id,
                        district_id=plan_dist_id,
                        excluded_product_ids=merged_excluded_ids,
                    )
                    plan_payload = {
                        "occasion": plan_occasion,
                        "message": message,
                        "budget": f"{plan_budget}",
                        "currency": plan_currency,
                        "target_location": plan_target_location,
                        "preferences": plan_preferences,
                        "excluded_product_ids": merged_excluded_ids,
                        "locked_product_ids": merged_locked_ids,
                        "current_plan_items": current_plan_items,
                        "single_store_preferred": merged_single_store,
                        "price_mode": merged_price_mode,
                        "active_categories": active_categories,
                        "candidates": candidates_payload,
                    }
                    plan_visual_ids = (
                        effective_matched_ids or session_visually_matched_ids
                    )
                    if has_image or plan_visual_ids:
                        plan_payload["visually_matched_product_ids"] = (
                            plan_visual_ids
                        )
                    if guest_count is not None:
                        plan_payload["guest_count"] = guest_count
                    raw_plan = request_coordinator_plan(plan_payload)
                else:
                    raw_plan = ai_response.get("plan") or {}

                verified_plan = verify_and_build_plan_response(
                    ai_response=raw_plan,
                    candidate_map=candidate_map,
                    budget=plan_budget,
                    currency=plan_currency,
                    request=request,
                    occasion=plan_occasion,
                    locked_product_ids=merged_locked_ids,
                    current_plan_items=current_plan_items,
                )
                if not reply:
                    reply = verified_plan.get("summary") or ""
            else:
                action = "chat"

        next_plan_items = (
            [
                {
                    "slot_key": item["slot_key"],
                    "product_id": item["product"]["id"],
                    "category_id": item["product"]["category_id"],
                }
                for item in verified_plan.get("items", [])
            ]
            if verified_plan is not None
            else current_plan_items
        )
        updated_session_context = {
            "occasion": plan_occasion or None,
            "budget": f"{plan_budget}" if plan_budget is not None else None,
            "currency": plan_currency,
            "governorate_id": plan_gov_id,
            "district_id": plan_dist_id,
            "governorate_name": (
                plan_target_location.get("governorate_name")
                if plan_target_location
                else extracted_context.get("governorate_name")
            ),
            "district_name": (
                plan_target_location.get("district_name")
                if plan_target_location
                else extracted_context.get("district_name")
            ),
            "preferences": plan_preferences,
            "excluded_product_ids": merged_excluded_ids,
            "locked_product_ids": merged_locked_ids,
            "current_plan_items": next_plan_items,
            "single_store_preferred": merged_single_store,
            "price_mode": merged_price_mode,
            "guest_count": guest_count,
            "visually_matched_product_ids": (
                effective_matched_ids
                if (has_image or effective_matched_ids)
                else session_visually_matched_ids
            ),
        }

        persisted_session_id = persist_chat_turn(
            user=request.user,
            session=session_obj,
            user_message=message,
            assistant_reply=reply,
            action=action,
            extracted_context=extracted_context,
            suggested_replies=suggested_replies,
            source=source,
            session_context=updated_session_context,
            verified_plan=verified_plan,
            budget_options=budget_options,
            guest_count=guest_count,
            has_image=has_image,
            image_note=image_note,
            similar_products=similar_products,
            image_match_mode=image_match_mode,
        )

        return Response(
            {
                "session_id": persisted_session_id,
                "action": action,
                "reply": reply,
                "extracted_context": extracted_context,
                "suggested_replies": suggested_replies,
                "budget_options": budget_options,
                "guest_count": guest_count,
                "similar_products": similar_products,
                "image_match_mode": image_match_mode,
                "plan": verified_plan,
                "source": source,
            },
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=["Coordinator Sessions"],
    summary="عرض قائمة جلسات المنسق الذكي المحفوظة للمستخدم الحالي",
)
class CoordinatorSessionListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CoordinatorSessionSummarySerializer

    def get_queryset(self):
        last_message_subquery = (
            CoordinatorMessage.objects.filter(session_id=OuterRef("pk"))
            .order_by("-created_at", "-id")
            .values("message")[:1]
        )
        return (
            CoordinatorSession.objects.filter(user=self.request.user)
            .annotate(
                messages_count=Count("messages"),
                _last_message_preview=Subquery(last_message_subquery),
            )
            .order_by("-updated_at", "-id")
        )


class CoordinatorSessionDetailDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_owned_session_or_403(self, request, session_id):
        session = get_object_or_404(CoordinatorSession, pk=session_id)
        if session.user_id != request.user.id:
            raise PermissionDenied(
                "ليس لديك صلاحية الوصول إلى جلسة المنسق هذه."
            )
        return session

    @extend_schema(
        tags=["Coordinator Sessions"],
        summary="عرض تفاصيل جلسة محفوظة ورسائلها مع إعادة بناء بيانات منتجات الباقات",
        responses={200: CoordinatorSessionDetailSerializer},
    )
    def get(self, request, session_id):
        session = self._get_owned_session_or_403(request, session_id)
        messages = rebuild_session_messages(session, request)
        latest_suggested_replies = []
        for msg in reversed(messages):
            if msg.get("sender_type") == "assistant":
                meta = msg.get("metadata")
                if isinstance(meta, dict) and isinstance(
                    meta.get("suggested_replies"), list
                ):
                    latest_suggested_replies = [
                        str(item).strip()
                        for item in meta["suggested_replies"]
                        if str(item).strip()
                    ]
                break
        session_ctx = session.context if isinstance(session.context, dict) else {}
        payload = {
            "id": session.id,
            "title": session.title,
            "context": session.context,
            "suggested_replies": latest_suggested_replies,
            "locked_product_ids": parse_positive_int_list(
                session_ctx.get("locked_product_ids")
            ),
            "excluded_product_ids": parse_positive_int_list(
                session_ctx.get("excluded_product_ids")
            ),
            "messages": messages,
            "created_at": session.created_at,
            "updated_at": session.updated_at,
        }
        return Response(payload, status=status.HTTP_200_OK)

    @extend_schema(
        tags=["Coordinator Sessions"],
        summary="حذف جلسة محفوظة مع رسائلها ذرياً",
        responses={204: None},
    )
    def delete(self, request, session_id):
        session = self._get_owned_session_or_403(request, session_id)
        with transaction.atomic():
            session.messages.all().delete()
            session.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
