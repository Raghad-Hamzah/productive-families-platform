
from .models import AuditLog


def get_client_ip(request):
    if request is None:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR") or None


def record_audit_log(
    *,
    actor,
    action,
    target_type,
    target_id=None,
    metadata=None,
    request=None,
):
    user_agent = (
        request.META.get("HTTP_USER_AGENT", "")
        if request is not None
        else ""
    )
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        target_type=target_type,
        target_id=target_id,
        metadata=metadata,
        ip_address=get_client_ip(request),
        user_agent=user_agent,
    )