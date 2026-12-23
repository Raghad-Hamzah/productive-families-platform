import logging
import re
from decimal import Decimal, InvalidOperation

from django.db.models import (
    Case,
    Count,
    Exists,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    Value,
    When,
)
from django.utils import timezone
from rest_framework import serializers

from catalog.models import Category, Product
from catalog.permissions import get_public_products_queryset_filter
from catalog.serializers import ProductSerializer
from locations.models import District, Governorate
from promotions.models import Offer
from stores.models import VerificationDocument

from .models import CoordinatorMessage, CoordinatorSession

logger = logging.getLogger(__name__)
TWO_PLACES = Decimal("0.01")


def _quantize(amount):
    return Decimal(amount).quantize(TWO_PLACES)


def resolve_target_location(
    governorate_id=None,
    district_id=None,
    user=None,
    allow_user_default=True,
):
    """Validate governorate/district consistency and default to user's district."""
    governorate = None
    district = None

    if district_id is not None:
        district = (
            District.objects.select_related("governorate")
            .filter(
                pk=district_id,
                is_active=True,
                governorate__is_active=True,
            )
            .first()
        )
        if district is None:
            raise serializers.ValidationError(
                {"district_id": "المديرية المحددة غير موجودة أو غير فعّالة."}
            )

    if governorate_id is not None:
        governorate = Governorate.objects.filter(
            pk=governorate_id,
            is_active=True,
        ).first()
        if governorate is None:
            raise serializers.ValidationError(
                {"governorate_id": "المحافظة المحددة غير موجودة أو غير فعّالة."}
            )

    if district is not None and governorate is not None:
        if district.governorate_id != governorate.id:
            raise serializers.ValidationError(
                {"district_id": "المديرية المحددة لا تتبع المحافظة المختارة."}
            )

    if district is None and governorate is None and allow_user_default:
        if user is not None and user.is_authenticated and user.district_id:
            fallback_district = (
                District.objects.select_related("governorate")
                .filter(
                    pk=user.district_id,
                    is_active=True,
                    governorate__is_active=True,
                )
                .first()
            )
            if fallback_district is not None:
                district = fallback_district
                governorate = fallback_district.governorate

    if district is not None and governorate is None:
        governorate = district.governorate

    resolved_gov_id = governorate.id if governorate is not None else None
    resolved_dist_id = district.id if district is not None else None

    if governorate is None and district is None:
        return None, None, None

    target_location = {
        "governorate_id": resolved_gov_id,
        "governorate_name": governorate.name if governorate else None,
        "district_id": resolved_dist_id,
        "district_name": district.name if district else None,
    }
    return target_location, resolved_gov_id, resolved_dist_id


_SAR_PATTERNS = re.compile(
    r"(?:^|[\s،,.؛:!؟()\-])(?:sar|ريال\s*سعودي|ريالاً\s*سعودياً|بالسعودي|سعودي|سعودية)(?=$|[\s،,.؛:!؟()\-])"
    r"|(?:^|[\s،,.؛:!؟()\-0-9])ر\.\s*س(?=$|[\s،,.؛:!؟()\-])",
    re.IGNORECASE,
)
_YER_PATTERNS = re.compile(
    r"(?:^|[\s،,.؛:!؟()\-])(?:yer|ريال\s*يمني|ريالاً\s*يمنياً|باليمني|يمني|يمنية)(?=$|[\s،,.؛:!؟()\-])"
    r"|(?:^|[\s،,.؛:!؟()\-0-9])ر\.\s*ي(?=$|[\s،,.؛:!؟()\-])",
    re.IGNORECASE,
)


def _normalize_arabic_name(value):
    text = " ".join((value or "").strip().split())
    text = re.sub(r"[\u064B-\u0652\u0670]", "", text)
    text = (
        text.replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("ى", "ي")
        .replace("ة", "ه")
    )
    for prefix in ("محافظه ", "مديريه "):
        if text.startswith(prefix):
            text = text[len(prefix) :].strip()
    return text.lower()


def infer_currency_from_message(message):
    """Detect unambiguous SAR or YER currency mentions in message text."""
    text = (message or "").strip()
    if not text:
        return None
    has_sar = bool(_SAR_PATTERNS.search(text))
    has_yer = bool(_YER_PATTERNS.search(text))
    if has_sar and not has_yer:
        return Product.Currency.SAR
    if has_yer and not has_sar:
        return Product.Currency.YER
    return None


def resolve_location_from_names(governorate_name=None, district_name=None):
    """Match extracted Arabic location names against active DB records."""
    matched_gov = None
    matched_dist = None

    norm_gov = _normalize_arabic_name(governorate_name)
    norm_dist = _normalize_arabic_name(district_name)

    if norm_gov:
        for gov in Governorate.objects.filter(is_active=True):
            if _normalize_arabic_name(gov.name) == norm_gov:
                matched_gov = gov
                break

    if norm_dist:
        districts_qs = District.objects.select_related("governorate").filter(
            is_active=True,
            governorate__is_active=True,
        )
        if matched_gov is not None:
            districts_qs = districts_qs.filter(governorate=matched_gov)
        for dist in districts_qs:
            if _normalize_arabic_name(dist.name) == norm_dist:
                matched_dist = dist
                break

    if matched_dist is not None and matched_gov is None:
        matched_gov = matched_dist.governorate

    gov_id = matched_gov.id if matched_gov is not None else None
    dist_id = matched_dist.id if matched_dist is not None else None

    if matched_gov is None and matched_dist is None:
        return None, None, None

    target_location = {
        "governorate_id": gov_id,
        "governorate_name": matched_gov.name if matched_gov else None,
        "district_id": dist_id,
        "district_name": matched_dist.name if matched_dist else None,
    }
    return gov_id, dist_id, target_location


def parse_positive_decimal(value):
    if value in (None, ""):
        return None
    try:
        parsed = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None
    if parsed <= 0:
        return None
    return _quantize(parsed)


def enrich_extracted_context(raw_extracted):
    """Normalize AI extracted_context and resolve governorate_id/district_id."""
    data = raw_extracted if isinstance(raw_extracted, dict) else {}
    gov_name = data.get("governorate_name")
    dist_name = data.get("district_name")
    gov_id, dist_id, _ = resolve_location_from_names(
        governorate_name=gov_name,
        district_name=dist_name,
    )
    raw_prefs = data.get("preferences")
    preferences = (
        [str(item).strip() for item in raw_prefs if str(item).strip()]
        if isinstance(raw_prefs, list)
        else []
    )
    raw_budget = data.get("budget")
    budget_value = None
    if raw_budget not in (None, ""):
        parsed_budget = parse_positive_decimal(raw_budget)
        if parsed_budget is not None:
            budget_value = f"{parsed_budget}"

    raw_currency = data.get("currency")
    currency_value = (
        raw_currency if raw_currency in {Product.Currency.SAR, Product.Currency.YER} else None
    )
    occasion_raw = data.get("occasion")
    occasion_value = (
        str(occasion_raw).strip() or None
        if occasion_raw is not None
        else None
    )

    return {
        "occasion": occasion_value,
        "budget": budget_value,
        "currency": currency_value,
        "preferences": preferences,
        "governorate_name": str(gov_name).strip() if gov_name else None,
        "district_name": str(dist_name).strip() if dist_name else None,
        "governorate_id": gov_id,
        "district_id": dist_id,
        "wants_reset_occasion": bool(data.get("wants_reset_occasion", False)),
    }


def compute_geo_priority(store, target_governorate_id, target_district_id):
    if target_district_id and store.district_id == target_district_id:
        return "same_district"
    if (
        target_governorate_id
        and store.district.governorate_id == target_governorate_id
    ):
        return "same_governorate"
    return "other"


def get_active_categories_payload():
    return [
        {"id": cat.id, "name": cat.name}
        for cat in Category.objects.filter(is_active=True).order_by("name", "id")
    ]


def get_candidate_products(
    *,
    currency,
    governorate_id=None,
    district_id=None,
    excluded_product_ids=None,
    category_id=None,
    max_candidates=150,
):
    """Fetch real eligible catalog products and build AI-service payload."""
    now = timezone.now()
    active_offer_filter = Q(
        status=Offer.Status.ACTIVE,
        starts_at__lte=now,
        ends_at__gte=now,
    ) & (Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))

    active_offers_qs = Offer.objects.filter(active_offer_filter).order_by(
        "discount_price",
        "-created_at",
    )

    geo_whens = []
    if district_id is not None:
        geo_whens.append(
            When(store__district_id=district_id, then=Value(0))
        )
    if governorate_id is not None:
        geo_whens.append(
            When(
                store__district__governorate_id=governorate_id,
                then=Value(1),
            )
        )

    geo_rank_expr = (
        Case(*geo_whens, default=Value(2), output_field=IntegerField())
        if geo_whens
        else Value(2, output_field=IntegerField())
    )

    cat_rank_expr = (
        Case(
            When(category_id=category_id, then=Value(0)),
            default=Value(1),
            output_field=IntegerField(),
        )
        if category_id is not None
        else Value(0, output_field=IntegerField())
    )

    queryset = Product.objects.filter(
        get_public_products_queryset_filter(),
        availability_status=Product.AvailabilityStatus.ACTIVE,
        quantity__gt=0,
        currency=currency,
    )

    if excluded_product_ids:
        queryset = queryset.exclude(id__in=excluded_product_ids)

    queryset = (
        queryset.select_related(
            "category",
            "store",
            "store__district",
            "store__district__governorate",
        )
        .prefetch_related(
            "images",
            Prefetch(
                "offers",
                queryset=active_offers_qs,
                to_attr="_active_offers",
            ),
        )
        .annotate(
            geo_rank=geo_rank_expr,
            category_rank=cat_rank_expr,
            has_offer_rank=Exists(
                Offer.objects.filter(
                    active_offer_filter,
                    product_id=OuterRef("pk"),
                )
            ),
            likes_count=Count("likes", distinct=True),
            is_verified_store=Exists(
                VerificationDocument.objects.filter(
                    store_id=OuterRef("store_id"),
                    status=VerificationDocument.Status.APPROVED,
                )
            ),
        )
        .order_by(
            "category_rank",
            "geo_rank",
            "-has_offer_rank",
            "-likes_count",
            "-id",
        )[:max_candidates]
    )

    candidates_payload = []
    candidate_map = {}

    for product in queryset:
        active_offers = getattr(product, "_active_offers", [])
        active_offer = active_offers[0] if active_offers else None
        original_price = _quantize(product.price)
        if active_offer is not None:
            effective_price = _quantize(active_offer.discount_price)
            has_active_offer = True
            offer_ends_at = active_offer.ends_at.isoformat()
            offer_remaining_quantity = active_offer.remaining_quantity
        else:
            effective_price = original_price
            has_active_offer = False
            offer_ends_at = None
            offer_remaining_quantity = None

        savings = _quantize(
            max(Decimal("0.00"), original_price - effective_price)
        )
        geo_priority = compute_geo_priority(
            product.store,
            governorate_id,
            district_id,
        )

        candidates_payload.append(
            {
                "product_id": product.id,
                "name": product.name,
                "description": product.description or "",
                "category_id": product.category_id,
                "category_name": product.category.name,
                "store_id": product.store_id,
                "store_name": product.store.name,
                "store_district_id": product.store.district_id,
                "store_district_name": product.store.district.name,
                "store_governorate_id": product.store.district.governorate_id,
                "store_governorate_name": (
                    product.store.district.governorate.name
                ),
                "store_latitude": (
                    str(product.store.latitude)
                    if product.store.latitude is not None
                    else None
                ),
                "store_longitude": (
                    str(product.store.longitude)
                    if product.store.longitude is not None
                    else None
                ),
                "original_price": f"{original_price}",
                "effective_price": f"{effective_price}",
                "currency": product.currency,
                "quantity": product.quantity,
                "has_active_offer": has_active_offer,
                "offer_ends_at": offer_ends_at,
                "offer_remaining_quantity": offer_remaining_quantity,
                "likes_count": product.likes_count,
                "is_verified_store": bool(product.is_verified_store),
            }
        )

        candidate_map[product.id] = {
            "product": product,
            "original_price": original_price,
            "effective_price": effective_price,
            "has_active_offer": has_active_offer,
            "savings": savings,
            "geo_priority": geo_priority,
        }

    return candidates_payload, candidate_map


def verify_and_build_plan_response(
    *,
    ai_response,
    candidate_map,
    budget,
    currency,
    request,
    occasion="",
):
    """Verify AI selected product IDs against real candidates and recalculate."""
    budget_dec = _quantize(budget)
    total_price = Decimal("0.00")
    total_original_price = Decimal("0.00")
    distinct_store_ids = set()
    same_district_count = 0
    seen_product_ids = set()
    verified_items = []

    raw_selected = ai_response.get("selected_items") or []
    for raw_item in raw_selected:
        if not isinstance(raw_item, dict):
            continue
        raw_pid = raw_item.get("product_id")
        try:
            product_id = int(raw_pid)
        except (TypeError, ValueError):
            continue

        if product_id in seen_product_ids:
            continue
        entry = candidate_map.get(product_id)
        if entry is None:
            continue

        seen_product_ids.add(product_id)
        product = entry["product"]
        effective_price = entry["effective_price"]
        original_price = entry["original_price"]
        savings = entry["savings"]
        geo_priority = entry["geo_priority"]

        total_price += effective_price
        total_original_price += original_price
        distinct_store_ids.add(product.store_id)
        if geo_priority == "same_district":
            same_district_count += 1

        verified_items.append(
            {
                "slot_key": str(raw_item.get("slot_key") or "item"),
                "slot_label": str(raw_item.get("slot_label") or "منتج مقترح"),
                "product": ProductSerializer(
                    product,
                    context={"request": request},
                ).data,
                "effective_price": f"{effective_price}",
                "original_price": f"{original_price}",
                "has_active_offer": entry["has_active_offer"],
                "savings": f"{savings}",
                "match_reason": str(raw_item.get("match_reason") or ""),
                "geo_priority": geo_priority,
            }
        )

    total_price = _quantize(total_price)
    total_original_price = _quantize(total_original_price)
    total_savings = _quantize(
        max(Decimal("0.00"), total_original_price - total_price)
    )
    remaining_budget = _quantize(budget_dec - total_price)
    within_budget = total_price <= budget_dec

    unfilled_slots = []
    for slot in ai_response.get("unfilled_slots") or []:
        if not isinstance(slot, dict):
            continue
        unfilled_slots.append(
            {
                "slot_key": str(slot.get("slot_key") or ""),
                "slot_label": str(slot.get("slot_label") or ""),
                "reason": str(slot.get("reason") or ""),
            }
        )

    return {
        "occasion": str(ai_response.get("occasion") or occasion or "").strip(),
        "summary": str(ai_response.get("summary") or "").strip(),
        "budget": f"{budget_dec}",
        "currency": currency,
        "total_price": f"{total_price}",
        "total_original_price": f"{total_original_price}",
        "total_savings": f"{total_savings}",
        "remaining_budget": f"{remaining_budget}",
        "within_budget": within_budget,
        "stores_count": len(distinct_store_ids),
        "same_district_count": same_district_count,
        "items": verified_items,
        "unfilled_slots": unfilled_slots,
        "source": str(ai_response.get("source") or "coordinator-service"),
    }


def verify_and_build_swap_response(
    *,
    ai_response,
    candidate_map,
    slot_key,
    request,
):
    """Verify AI swap alternatives against real candidate_map."""
    seen_product_ids = set()
    alternatives = []

    for raw_alt in ai_response.get("alternatives") or []:
        if not isinstance(raw_alt, dict):
            continue
        raw_pid = raw_alt.get("product_id")
        try:
            product_id = int(raw_pid)
        except (TypeError, ValueError):
            continue

        if product_id in seen_product_ids:
            continue
        entry = candidate_map.get(product_id)
        if entry is None:
            continue

        seen_product_ids.add(product_id)
        alternatives.append(
            {
                "product": ProductSerializer(
                    entry["product"],
                    context={"request": request},
                ).data,
                "effective_price": f"{entry['effective_price']}",
                "original_price": f"{entry['original_price']}",
                "has_active_offer": entry["has_active_offer"],
                "savings": f"{entry['savings']}",
                "match_reason": str(raw_alt.get("match_reason") or ""),
                "geo_priority": entry["geo_priority"],
            }
        )

    return {
        "slot_key": slot_key or None,
        "alternatives": alternatives,
        "source": str(ai_response.get("source") or "coordinator-service"),
    }


def save_coordinator_plan_history(
    *,
    user,
    request_data,
    plan_response,
):
    """Optionally persist free Phase 1 session/messages for logged-in users."""
    if not user or not user.is_authenticated:
        return

    try:
        occasion = plan_response.get("occasion") or request_data.get("occasion") or ""
        message = request_data.get("message") or ""
        title = (occasion or message or "تنسيق مناسبة")[:255]

        session = CoordinatorSession.objects.create(
            user=user,
            subscription=None,
            title=title,
            context={
                "occasion": occasion,
                "budget": plan_response.get("budget"),
                "currency": plan_response.get("currency"),
                "governorate_id": request_data.get("governorate_id"),
                "district_id": request_data.get("district_id"),
                "preferences": request_data.get("preferences") or [],
            },
        )
        CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.USER,
            message=message or occasion or "طلب تنسيق مناسبة",
        )
        CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.ASSISTANT,
            message=plan_response.get("summary") or "تم تجهيز الباقة.",
            metadata={
                "total_price": plan_response.get("total_price"),
                "currency": plan_response.get("currency"),
                "product_ids": [
                    item["product"]["id"]
                    for item in plan_response.get("items", [])
                ],
            },
        )
    except Exception:
        logger.warning(
            "Failed to persist optional CoordinatorSession history for user_id=%s",
            user.id,
        )
