from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .gateway import (
    check_coordinator_health,
    request_coordinator_chat,
    request_coordinator_plan,
    request_coordinator_swap,
)
from .serializers import (
    CoordinatorChatRequestSerializer,
    CoordinatorChatResponseSerializer,
    CoordinatorHealthResponseSerializer,
    CoordinatorPlanRequestSerializer,
    CoordinatorPlanResponseSerializer,
    CoordinatorSwapRequestSerializer,
    CoordinatorSwapResponseSerializer,
)
from .services import (
    enrich_extracted_context,
    get_active_categories_payload,
    get_candidate_products,
    infer_currency_from_message,
    parse_positive_decimal,
    resolve_location_from_names,
    save_coordinator_plan_history,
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


class CoordinatorChatView(APIView):
    permission_classes = [AllowAny]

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

        message = data["message"]
        history = data["history"]
        ctx = data["context"]
        resolved_gov_id = data["resolved_governorate_id"]
        resolved_dist_id = data["resolved_district_id"]
        target_location = data["target_location"]
        excluded_ids = ctx.get("excluded_product_ids") or []

        known_currency = ctx.get("currency") or infer_currency_from_message(
            message
        )
        active_categories = get_active_categories_payload()

        candidates_payload = []
        candidate_map = {}
        if known_currency is not None:
            candidates_payload, candidate_map = get_candidate_products(
                currency=known_currency,
                governorate_id=resolved_gov_id,
                district_id=resolved_dist_id,
                excluded_product_ids=excluded_ids,
            )

        ctx_budget = parse_positive_decimal(ctx.get("budget"))
        ai_context = {
            "occasion": ctx.get("occasion"),
            "budget": f"{ctx_budget}" if ctx_budget is not None else None,
            "currency": ctx.get("currency"),
            "target_location": target_location,
            "preferences": ctx.get("preferences") or [],
            "excluded_product_ids": excluded_ids,
        }

        ai_response = request_coordinator_chat(
            {
                "message": message,
                "history": history,
                "context": ai_context,
                "active_categories": active_categories,
                "candidates": candidates_payload,
            }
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

        verified_plan = None
        if action == "plan":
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

            if plan_currency in {"SAR", "YER"} and plan_budget is not None:
                needs_plan_call = (
                    not candidates_payload
                    or ai_response.get("plan") is None
                    or plan_currency != known_currency
                    or (plan_gov_id, plan_dist_id)
                    != (resolved_gov_id, resolved_dist_id)
                )
                if needs_plan_call:
                    candidates_payload, candidate_map = get_candidate_products(
                        currency=plan_currency,
                        governorate_id=plan_gov_id,
                        district_id=plan_dist_id,
                        excluded_product_ids=excluded_ids,
                    )
                    raw_plan = request_coordinator_plan(
                        {
                            "occasion": plan_occasion,
                            "message": message,
                            "budget": f"{plan_budget}",
                            "currency": plan_currency,
                            "target_location": plan_target_location,
                            "preferences": plan_preferences,
                            "active_categories": active_categories,
                            "candidates": candidates_payload,
                        }
                    )
                else:
                    raw_plan = ai_response.get("plan") or {}

                verified_plan = verify_and_build_plan_response(
                    ai_response=raw_plan,
                    candidate_map=candidate_map,
                    budget=plan_budget,
                    currency=plan_currency,
                    request=request,
                    occasion=plan_occasion,
                )
                if not reply:
                    reply = verified_plan.get("summary") or ""

                save_coordinator_plan_history(
                    user=request.user,
                    request_data={
                        "occasion": plan_occasion,
                        "message": message,
                        "governorate_id": plan_gov_id,
                        "district_id": plan_dist_id,
                        "preferences": plan_preferences,
                    },
                    plan_response=verified_plan,
                )
            else:
                action = "chat"

        return Response(
            {
                "action": action,
                "reply": reply,
                "extracted_context": extracted_context,
                "plan": verified_plan,
                "source": source,
            },
            status=status.HTTP_200_OK,
        )
