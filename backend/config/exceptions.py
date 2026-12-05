
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.views import exception_handler


class ConflictError(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "يوجد تعارض مع البيانات الحالية."
    default_code = "conflict"


STATUS_ERROR_CODES = {
    status.HTTP_400_BAD_REQUEST: "validation_error",
    status.HTTP_401_UNAUTHORIZED: "authentication_required",
    status.HTTP_403_FORBIDDEN: "permission_denied",
    status.HTTP_404_NOT_FOUND: "not_found",
    status.HTTP_409_CONFLICT: "conflict",
    status.HTTP_429_TOO_MANY_REQUESTS: "rate_limited",
    status.HTTP_503_SERVICE_UNAVAILABLE: "service_unavailable",
    status.HTTP_504_GATEWAY_TIMEOUT: "timeout",
}

DEFAULT_MESSAGES = {
    "validation_error": "البيانات المدخلة غير صالحة.",
    "authentication_required": "يجب تسجيل الدخول للمتابعة.",
    "permission_denied": "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
    "not_found": "المورد المطلوب غير موجود.",
    "conflict": "يوجد تعارض مع البيانات الحالية.",
    "rate_limited": "تم تجاوز الحد المسموح من الطلبات.",
    "service_unavailable": "الخدمة غير متاحة حالياً.",
    "timeout": "انتهت المهلة الزمنية للطلب.",
    "internal_error": "حدث خطأ داخلي في الخادم.",
}


def _resolve_error_code(status_code):
    if status_code in STATUS_ERROR_CODES:
        return STATUS_ERROR_CODES[status_code]
    if 400 <= status_code < 500:
        return "validation_error"
    return "internal_error"


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None

    code = _resolve_error_code(response.status_code)
    raw_data = response.data
    message = DEFAULT_MESSAGES.get(code, "حدث خطأ في الطلب.")
    details = {}

    if isinstance(raw_data, dict):
        if "detail" in raw_data and len(raw_data) == 1:
            message = str(raw_data["detail"])
        else:
            details = raw_data
            if "detail" in raw_data:
                message = str(raw_data["detail"])
    elif isinstance(raw_data, list):
        if raw_data:
            message = str(raw_data[0])
        details = {"non_field_errors": raw_data}
    elif raw_data is not None:
        message = str(raw_data)

    response.data = {
        "code": code,
        "message": message,
        "details": details,
    }
    return response