from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .gateway import (
    check_coordinator_health,
    request_coordinator_plan,
    request_coordinator_swap,
)
from .serializers import (
    CoordinatorHealthResponseSerializer,
    CoordinatorPlanRequestSerializer,
    CoordinatorPlanResponseSerializer,
    CoordinatorSwapRequestSerializer,
    CoordinatorSwapResponseSerializer,
)
from .services import (
    get_active_categories_payload,
    get_candidate_products,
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
