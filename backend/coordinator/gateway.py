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


def _send_coordinator_request(method, path, *, timeout=None, timeout_msg=None, fail_msg=None, **kwargs):
    request_kwargs = {
        "timeout": timeout or _get_request_timeout(),
        **kwargs,
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = {
            **headers,
            **(request_kwargs.get("headers") or {}),
        }

    try:
        http_func = requests.post if method.upper() == "POST" else requests.get
        response = http_func(_build_url(path), **request_kwargs)
    except requests.Timeout as exc:
        logger.warning("Coordinator request timed out on path=%s", path)
        raise GatewayTimeoutError(
            timeout_msg
            or "انتهت المهلة الزمنية أثناء انتظار رد خدمة المنسّق الذكي."
        ) from exc
    except requests.RequestException as exc:
        logger.warning("Coordinator request failed on path=%s", path)
        raise ServiceUnavailableError(
            fail_msg or "خدمة المنسّق الذكي غير متاحة حالياً."
        ) from exc

    return _handle_upstream_response(response)


def _post_coordinator(path, payload):
    return _send_coordinator_request("POST", path, json=payload)


def request_coordinator_plan(payload):
    """Send real candidate payload to coordinator-service /plan endpoint."""
    return _post_coordinator("/api/v1/coordinator/plan", payload)


def request_coordinator_swap(payload):
    """Send real swap candidates payload to coordinator-service /swap endpoint."""
    return _post_coordinator("/api/v1/coordinator/swap", payload)


def request_coordinator_chat(payload):
    """Send interactive chat message, context, and candidates to /chat."""
    return _post_coordinator("/api/v1/coordinator/chat", payload)


def request_coordinator_transcribe(audio_file):
    """Forward uploaded audio file to coordinator-service /transcribe."""
    filename = getattr(audio_file, "name", "") or "recording.webm"
    content_type = getattr(audio_file, "content_type", None) or "audio/webm"
    audio_file.seek(0)
    audio_bytes = audio_file.read()
    audio_file.seek(0)
    return _send_coordinator_request(
        "POST",
        "/api/v1/coordinator/transcribe",
        files={"audio": (filename, audio_bytes, content_type)},
    )


def request_coordinator_speak(text, voice=None):
    """Forward text-to-speech synthesis request to coordinator-service /speak."""
    speak_payload = {"text": text}
    if voice:
        speak_payload["voice"] = voice

    request_kwargs = {
        "json": speak_payload,
        "timeout": _get_request_timeout(),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    path = "/api/v1/coordinator/speak"
    try:
        response = requests.post(_build_url(path), **request_kwargs)
    except requests.Timeout as exc:
        logger.warning("Coordinator request timed out on path=%s", path)
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية أثناء توليد الصوت في خدمة المنسّق الذكي."
        ) from exc
    except requests.RequestException as exc:
        logger.warning("Coordinator request failed on path=%s", path)
        raise ServiceUnavailableError(
            "خدمة المنسّق الذكي غير متاحة حالياً لتوليد الصوت."
        ) from exc

    if response.status_code == status.HTTP_504_GATEWAY_TIMEOUT:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية لاستجابة توليد الصوت من خدمة المنسّق الذكي."
        )
    if response.status_code >= status.HTTP_400_BAD_REQUEST:
        raise ServiceUnavailableError(
            f"تعذرت معالجة طلب الصوت في خدمة المنسّق الذكي (HTTP {response.status_code})."
        )
    if not response.content:
        raise ServiceUnavailableError(
            "استجابة صوتية فارغة من خدمة المنسّق الذكي."
        )

    raw_content_type = (
        response.headers.get("Content-Type") or "audio/mpeg"
    ).split(";")[0].strip()
    content_type = (
        raw_content_type
        if raw_content_type.lower().startswith("audio/")
        else "audio/mpeg"
    )
    tts_engine = (response.headers.get("X-TTS-Engine") or "").strip() or None
    return response.content, content_type, tts_engine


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
