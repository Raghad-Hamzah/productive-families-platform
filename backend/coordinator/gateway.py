import logging

import requests
from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException

from catalog.ai_gateway import get_ai_internal_headers

logger = logging.getLogger(__name__)


class ServiceUnavailableError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "خدمة المنسّق الذكي غير متاحة حالياً."
    default_code = "service_unavailable"


class GatewayTimeoutError(APIException):
    status_code = status.HTTP_504_GATEWAY_TIMEOUT
    default_detail = "انتهت المهلة الزمنية للاتصال بخدمة المنسّق الذكي."
    default_code = "timeout"


def _build_url(path):
    base_url = getattr(
        settings,
        "COORDINATOR_SERVICE_URL",
        "http://127.0.0.1:5002",
    ).rstrip("/")
    normalized_path = path if path.startswith("/") else f"/{path}"
    return f"{base_url}{normalized_path}"


def _get_request_timeout():
    connect_timeout = float(
        getattr(settings, "COORDINATOR_CONNECT_TIMEOUT", 5.0)
    )
    read_timeout = float(getattr(settings, "COORDINATOR_TIMEOUT", 20.0))
    return (connect_timeout, read_timeout)


def _handle_upstream_response(response):
    if response.status_code == status.HTTP_504_GATEWAY_TIMEOUT:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية لاستجابة خدمة المنسّق الذكي."
        )
    if response.status_code >= status.HTTP_400_BAD_REQUEST:
        raise ServiceUnavailableError(
            f"تعذرت معالجة الطلب في خدمة المنسّق الذكي (HTTP {response.status_code})."
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise ServiceUnavailableError(
            "استجابة JSON غير صالحة من خدمة المنسّق الذكي."
        ) from exc

    if not isinstance(payload, dict):
        raise ServiceUnavailableError(
            "تنسيق الاستجابة من خدمة المنسّق الذكي غير صالح."
        )

    return payload


def _post_coordinator(path, payload):
    request_kwargs = {
        "json": payload,
        "timeout": _get_request_timeout(),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.post(_build_url(path), **request_kwargs)
    except requests.Timeout as exc:
        logger.warning("Coordinator request timed out on path=%s", path)
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية أثناء انتظار رد خدمة المنسّق الذكي."
        ) from exc
    except requests.RequestException as exc:
        logger.warning("Coordinator request failed on path=%s", path)
        raise ServiceUnavailableError(
            "خدمة المنسّق الذكي غير متاحة حالياً."
        ) from exc

    return _handle_upstream_response(response)


def request_coordinator_plan(payload):
    """Send real candidate payload to coordinator-service /plan endpoint."""
    return _post_coordinator("/api/v1/coordinator/plan", payload)


def request_coordinator_swap(payload):
    """Send real swap candidates payload to coordinator-service /swap endpoint."""
    return _post_coordinator("/api/v1/coordinator/swap", payload)


def request_coordinator_chat(payload):
    """Send interactive chat message, context, and candidates to /chat."""
    return _post_coordinator("/api/v1/coordinator/chat", payload)


def check_coordinator_health():
    """Verify readiness of coordinator-service without exposing internal secrets."""
    request_kwargs = {
        "timeout": (3.0, 5.0),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.get(
            _build_url("/api/v1/coordinator/health"),
            **request_kwargs,
        )
    except requests.Timeout as exc:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية لفحص جاهزية خدمة المنسّق الذكي."
        ) from exc
    except requests.RequestException as exc:
        raise ServiceUnavailableError(
            "تعذر الاتصال بخدمة المنسّق الذكي."
        ) from exc

    data = _handle_upstream_response(response)
    if not data.get("healthy", False):
        raise ServiceUnavailableError(
            "خدمة المنسّق الذكي غير جاهزة حالياً."
        )
    return data
