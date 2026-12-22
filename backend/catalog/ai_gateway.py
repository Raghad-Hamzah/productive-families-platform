import logging
import mimetypes
import os

import requests
from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)


class ServiceUnavailableError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "خدمة البحث بالصورة غير متاحة حالياً."
    default_code = "service_unavailable"


class GatewayTimeoutError(APIException):
    status_code = status.HTTP_504_GATEWAY_TIMEOUT
    default_detail = "انتهت المهلة الزمنية للاتصال بخدمة البحث بالصورة."
    default_code = "timeout"


def _build_url(path):
    base_url = settings.IMAGE_SEARCH_SERVICE_URL.rstrip("/")
    normalized_path = path if path.startswith("/") else f"/{path}"
    return f"{base_url}{normalized_path}"


def _get_request_timeout():
    connect_timeout = float(
        getattr(settings, "IMAGE_SEARCH_CONNECT_TIMEOUT", 5.0)
    )
    read_timeout = float(getattr(settings, "IMAGE_SEARCH_TIMEOUT", 35.0))
    return (connect_timeout, read_timeout)


def get_ai_internal_headers():
    token = (getattr(settings, "AI_INTERNAL_TOKEN", "") or "").strip()
    if not token:
        return {}
    return {"X-Internal-Service-Key": token}


def _guess_content_type(filename):
    content_type, _ = mimetypes.guess_type(filename)
    return content_type or "image/jpeg"


def _handle_upstream_response(response):
    if response.status_code == status.HTTP_504_GATEWAY_TIMEOUT:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية لاستجابة خدمة البحث بالصورة."
        )
    if response.status_code >= status.HTTP_400_BAD_REQUEST:
        raise ServiceUnavailableError(
            f"تعذرت معالجة الطلب في خدمة البحث بالصورة (HTTP {response.status_code})."
        )


def upload_product_image_vector(product_image):
    filename = (
        os.path.basename(product_image.image.name)
        or f"image_{product_image.id}.jpg"
    )
    content_type = _guess_content_type(filename)

    with product_image.image.open("rb") as img_file:
        image_bytes = img_file.read()

    request_kwargs = {
        "files": {"image": (filename, image_bytes, content_type)},
        "data": {
            "product_image_id": str(product_image.id),
            "product_id": str(product_image.product_id),
        },
        "timeout": _get_request_timeout(),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.post(
            _build_url("/api/v1/image-search/upload"),
            **request_kwargs,
        )
    except requests.Timeout as exc:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية أثناء فهرسة الصورة في خدمة الذكاء الاصطناعي."
        ) from exc
    except requests.RequestException as exc:
        raise ServiceUnavailableError(
            "تعذر الاتصال بخدمة البحث بالصورة أثناء الفهرسة."
        ) from exc

    _handle_upstream_response(response)
    try:
        return response.json()
    except ValueError:
        return {"status": "indexed"}


def try_index_product_image(product_image):
    try:
        upload_product_image_vector(product_image)
        return True, None
    except (ServiceUnavailableError, GatewayTimeoutError) as exc:
        warning = str(exc.detail)
        logger.warning(
            "Image indexing failed for product_image_id=%s: %s",
            product_image.id,
            warning,
        )
        return False, warning


def delete_product_image_vector(product_image_id):
    request_kwargs = {"timeout": _get_request_timeout()}
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.delete(
            _build_url(f"/api/v1/image-search/images/{product_image_id}"),
            **request_kwargs,
        )
    except requests.Timeout as exc:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية أثناء حذف متجه الصورة من خدمة الذكاء الاصطناعي."
        ) from exc
    except requests.RequestException as exc:
        raise ServiceUnavailableError(
            "تعذر الاتصال بخدمة البحث بالصورة أثناء حذف المتجه."
        ) from exc

    if response.status_code == status.HTTP_404_NOT_FOUND:
        return False

    _handle_upstream_response(response)
    return True


def try_delete_product_image_vector(product_image_id):
    try:
        return delete_product_image_vector(product_image_id)
    except (ServiceUnavailableError, GatewayTimeoutError) as exc:
        logger.warning(
            "Image vector deletion failed for product_image_id=%s: %s",
            product_image_id,
            exc.detail,
        )
        return False


def _extract_raw_matches(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("results", "matches", "items"):
            if isinstance(payload.get(key), list):
                return payload[key]
    raise ServiceUnavailableError(
        "استجابة غير صالحة من خدمة البحث بالصورة."
    )


def search_similar_product_images(
    image_file,
    top_k=20,
    score_threshold=None,
):
    filename = os.path.basename(getattr(image_file, "name", "") or "query.jpg")
    content_type = getattr(
        image_file, "content_type", None
    ) or _guess_content_type(filename)

    image_file.seek(0)
    image_bytes = image_file.read()
    image_file.seek(0)

    form_data = {"top_k": str(top_k)}
    if score_threshold is not None:
        form_data["score_threshold"] = str(score_threshold)

    request_kwargs = {
        "files": {"image": (filename, image_bytes, content_type)},
        "data": form_data,
        "timeout": _get_request_timeout(),
    }
    headers = get_ai_internal_headers()
    if headers:
        request_kwargs["headers"] = headers

    try:
        response = requests.post(
            _build_url("/api/v1/image-search/search"),
            **request_kwargs,
        )
    except requests.Timeout as exc:
        raise GatewayTimeoutError(
            "انتهت المهلة الزمنية أثناء البحث بالصورة في خدمة الذكاء الاصطناعي."
        ) from exc
    except requests.RequestException as exc:
        raise ServiceUnavailableError(
            "خدمة البحث بالصورة غير متاحة حالياً."
        ) from exc

    _handle_upstream_response(response)

    try:
        payload = response.json()
    except ValueError as exc:
        raise ServiceUnavailableError(
            "استجابة JSON غير صالحة من خدمة البحث بالصورة."
        ) from exc

    raw_matches = _extract_raw_matches(payload)
    normalized = []
    for item in raw_matches:
        if not isinstance(item, dict):
            continue
        raw_product_id = item.get("product_id")
        raw_image_id = item.get(
            "product_image_id",
            item.get("matched_image_id"),
        )
        raw_score = item.get("score", item.get("similarity_score"))
        if raw_product_id is None or raw_score is None:
            continue
        try:
            product_id = int(raw_product_id)
            matched_image_id = (
                int(raw_image_id) if raw_image_id is not None else None
            )
            similarity_score = float(raw_score)
        except (TypeError, ValueError):
            continue

        normalized.append(
            {
                "product_id": product_id,
                "matched_image_id": matched_image_id,
                "similarity_score": similarity_score,
            }
        )

    return normalized