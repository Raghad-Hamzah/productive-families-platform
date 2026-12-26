import base64
import logging
import os
import re
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import (
    Case,
    Count,
    Exists,
    F,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    Subquery,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import serializers

from catalog.ai_gateway import search_similar_product_images
from catalog.models import Category, Product
from catalog.permissions import get_public_products_queryset_filter
from catalog.serializers import ProductSerializer
from catalog.thumbnails import sanitize_product_image
from interactions.models import ProductLike, StoreFollow
from locations.models import District, Governorate
from promotions.models import CampaignProduct, Offer, SeasonalCampaign
from stores.models import Store, VerificationDocument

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


def parse_positive_int(value):
    if isinstance(value, bool) or value in (None, ""):
        return None
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


def parse_positive_int_list(raw_values):
    if not isinstance(raw_values, (list, tuple, set)):
        return []
    parsed_ids = []
    for item in raw_values:
        parsed = parse_positive_int(item)
        if parsed is not None:
            parsed_ids.append(parsed)
    return list(dict.fromkeys(parsed_ids))


COST_ESTIMATION_REGEX = re.compile(
    r"(?:^|[\s،؟?!.])(?:"
    r"تقدير|التكلفة|تكلفة|تكلفت|تكلف|يكلف|السعر|الاسعار|الأسعار|اسعار|أسعار"
    r"|كم\s+(?:يكلف|تكلف|سعر|تكلفت|السعر|الاسعار|الأسعار|الميزانية|الميزانيه)"
    r"|خيارات\s*(?:الميزانية|الميزانيه|التكلفة|الأسعار|الاسعار)"
    r"|ضيوف|اشخاص|أشخاص|نفر"
    r"|estimate|cost|how\s+much|budget\s+options?|price\s+range|guests?"
    r")(?:$|[\s،؟?!.])",
    re.IGNORECASE,
)


def should_send_candidate_sample_for_cost_estimation(
    message,
    ctx,
    has_image=False,
):
    if has_image:
        return True
    if isinstance(ctx, dict) and parse_positive_decimal(ctx.get("budget")) is None:
        if (ctx.get("occasion") or "").strip():
            return True
        if parse_positive_int(ctx.get("guest_count")) is not None:
            return True
    return bool(COST_ESTIMATION_REGEX.search(message or ""))


def normalize_budget_options(raw_options):
    if isinstance(raw_options, (list, dict)):
        return raw_options
    return None


def prepare_chat_image_payload(uploaded_image):
    """Sanitize uploaded image, base64 encode, and fetch safe visual matches."""
    clean_image = sanitize_product_image(uploaded_image)
    ext = os.path.splitext(clean_image.name or "")[1].lower()
    mime_map = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }
    image_mime_type = mime_map.get(ext, "image/jpeg")

    clean_image.seek(0)
    image_bytes = clean_image.read()
    clean_image.seek(0)
    image_base64 = base64.b64encode(image_bytes).decode("ascii")

    visually_matched_product_ids = []
    score_map = {}
    try:
        raw_matches = search_similar_product_images(
            clean_image,
            top_k=10,
            score_threshold=0.30,
        )
        raw_score_by_pid = {}
        for match in raw_matches or []:
            if not isinstance(match, dict):
                continue
            pid = parse_positive_int(match.get("product_id"))
            if pid is None:
                continue
            raw_score = match.get("similarity_score", match.get("score"))
            try:
                score_val = float(raw_score) if raw_score is not None else 0.0
            except (TypeError, ValueError):
                score_val = 0.0
            if pid not in raw_score_by_pid or score_val > raw_score_by_pid[pid]:
                raw_score_by_pid[pid] = score_val

        ordered_candidate_ids = sorted(
            raw_score_by_pid.keys(),
            key=lambda pid: raw_score_by_pid[pid],
            reverse=True,
        )
        if ordered_candidate_ids:
            valid_ids = set(
                Product.objects.filter(
                    get_public_products_queryset_filter(),
                    pk__in=ordered_candidate_ids,
                    availability_status=Product.AvailabilityStatus.ACTIVE,
                    quantity__gt=0,
                ).values_list("id", flat=True)
            )
            visually_matched_product_ids = [
                pid for pid in ordered_candidate_ids if pid in valid_ids
            ]
            score_map = {
                pid: round(raw_score_by_pid[pid], 6)
                for pid in visually_matched_product_ids
            }
    except Exception as exc:
        logger.warning(
            "Coordinator visual search fallback triggered: %s",
            type(exc).__name__,
        )

    clean_image.seek(0)
    return (
        image_base64,
        image_mime_type,
        visually_matched_product_ids,
        score_map,
        clean_image.name,
    )


def build_similar_products_payload(matched_ids, request, score_map=None):
    """Fetch active real PostgreSQL products for visual matches."""
    ordered_ids = parse_positive_int_list(matched_ids)
    if not ordered_ids:
        return []

    products = (
        Product.objects.filter(
            get_public_products_queryset_filter(),
            pk__in=ordered_ids,
            availability_status=Product.AvailabilityStatus.ACTIVE,
            quantity__gt=0,
        )
        .select_related(
            "category",
            "store",
            "store__district",
            "store__district__governorate",
        )
        .prefetch_related(
            "images",
            "store__verification_documents",
        )
    )
    product_map = {product.id: product for product in products}

    results = []
    for pid in ordered_ids:
        product = product_map.get(pid)
        if product is None:
            continue
        item_data = ProductSerializer(
            product,
            context={"request": request},
        ).data
        if score_map and pid in score_map and score_map[pid] is not None:
            item_data["similarity_score"] = round(float(score_map[pid]), 6)
        results.append(item_data)
    return results


def _extract_message_tokens(message):
    cleaned = re.sub(r"[^\w\u0600-\u06FF@]+", " ", (message or "").strip())
    tokens = []
    for raw in cleaned.split():
        token = raw.lstrip("@").strip()
        if len(token) >= 2:
            tokens.append(token)
    return list(dict.fromkeys(tokens))[:8]


def _get_cached_platform_snapshot_stats(now):
    cache_ttl = int(getattr(settings, "COORDINATOR_SNAPSHOT_CACHE_TTL", 30))
    cache_key = "coordinator:platform_snapshot_stats:v1"
    if cache_ttl > 0:
        cached = cache.get(cache_key)
        if isinstance(cached, dict):
            return cached

    approved_stores = Store.objects.filter(
        status=Store.Status.APPROVED,
        is_active=True,
    ).count()
    active_products = Product.objects.filter(
        get_public_products_queryset_filter(),
        availability_status=Product.AvailabilityStatus.ACTIVE,
    ).count()
    active_offers = (
        Offer.objects.filter(
            status=Offer.Status.ACTIVE,
            starts_at__lte=now,
            ends_at__gte=now,
            product__is_active=True,
            product__availability_status=Product.AvailabilityStatus.ACTIVE,
            product__store__status=Store.Status.APPROVED,
            product__store__is_active=True,
            product__category__is_active=True,
        )
        .filter(Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        .count()
    )
    active_campaigns = SeasonalCampaign.objects.filter(
        status=SeasonalCampaign.Status.ACTIVE,
        starts_at__lte=now,
        ends_at__gte=now,
    ).count()

    stats = {
        "approved_stores": approved_stores,
        "active_products": active_products,
        "active_offers": active_offers,
        "active_campaigns": active_campaigns,
    }
    if cache_ttl > 0:
        cache.set(cache_key, stats, timeout=cache_ttl)
    return stats


def _serialize_snapshot_store(store):
    is_verified = (
        any(
            doc.status == VerificationDocument.Status.APPROVED
            for doc in store.verification_documents.all()
        )
        if hasattr(store, "verification_documents")
        else False
    )
    return {
        "id": store.id,
        "name": store.name,
        "username": store.username,
        "owner_name": store.owner.full_name,
        "governorate_name": store.district.governorate.name,
        "district_name": store.district.name,
        "is_verified_store": is_verified,
        "followers_count": getattr(store, "_followers_count", 0),
        "likes_count": getattr(store, "_likes_count", 0),
        "active_products_count": getattr(store, "_active_products_count", 0),
        "active_offers_count": getattr(store, "_active_offers_count", 0),
    }


def build_platform_live_snapshot(message=""):
    """Build live database snapshot of platform stats, campaigns, stores, and products."""
    now = timezone.now()
    stats = _get_cached_platform_snapshot_stats(now)
    tokens = _extract_message_tokens(message)

    active_campaigns_qs = SeasonalCampaign.objects.filter(
        status=SeasonalCampaign.Status.ACTIVE,
        starts_at__lte=now,
        ends_at__gte=now,
    ).annotate(
        _products_count=Count(
            "campaign_products",
            filter=Q(
                campaign_products__product__is_active=True,
                campaign_products__product__availability_status=Product.AvailabilityStatus.ACTIVE,
                campaign_products__product__store__status=Store.Status.APPROVED,
                campaign_products__product__store__is_active=True,
                campaign_products__product__category__is_active=True,
            ),
            distinct=True,
        )
    )
    active_campaigns = [
        {
            "id": camp.id,
            "name": camp.name,
            "starts_at": camp.starts_at.isoformat(),
            "ends_at": camp.ends_at.isoformat(),
            "products_count": camp._products_count,
        }
        for camp in active_campaigns_qs.order_by("-starts_at", "-id")[:10]
    ]

    followers_subquery = (
        StoreFollow.objects.filter(store_id=OuterRef("pk"))
        .order_by()
        .values("store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    likes_subquery = (
        ProductLike.objects.filter(product__store_id=OuterRef("pk"))
        .order_by()
        .values("product__store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    active_products_subquery = (
        Product.objects.filter(
            store_id=OuterRef("pk"),
            is_active=True,
            availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .order_by()
        .values("store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )
    active_offers_subquery = (
        Offer.objects.filter(
            product__store_id=OuterRef("pk"),
            status=Offer.Status.ACTIVE,
            starts_at__lte=now,
            ends_at__gte=now,
            product__is_active=True,
            product__availability_status=Product.AvailabilityStatus.ACTIVE,
        )
        .filter(Q(remaining_quantity__isnull=True) | Q(remaining_quantity__gt=0))
        .order_by()
        .values("product__store_id")
        .annotate(total=Count("id"))
        .values("total")[:1]
    )

    stores_base = (
        Store.objects.filter(
            status=Store.Status.APPROVED,
            is_active=True,
        )
        .select_related("owner", "district__governorate")
        .prefetch_related("verification_documents")
        .annotate(
            _followers_count=Coalesce(Subquery(followers_subquery), 0),
            _likes_count=Coalesce(Subquery(likes_subquery), 0),
            _active_products_count=Coalesce(Subquery(active_products_subquery), 0),
            _active_offers_count=Coalesce(Subquery(active_offers_subquery), 0),
            _popularity=F("_followers_count") + F("_likes_count"),
        )
    )

    matched_stores = []
    if tokens:
        store_query = Q()
        for token in tokens:
            store_query |= (
                Q(name__icontains=token)
                | Q(username__icontains=token)
                | Q(owner__full_name__icontains=token)
                | Q(district__name__icontains=token)
                | Q(district__governorate__name__icontains=token)
            )
        matched_stores = list(
            stores_base.filter(store_query).order_by("-_popularity", "-id")[:25]
        )

    matched_store_ids = {s.id for s in matched_stores}
    remaining_store_slots = 25 - len(matched_stores)
    popular_stores = (
        list(
            stores_base.exclude(id__in=matched_store_ids).order_by(
                "-_popularity", "-id"
            )[:remaining_store_slots]
        )
        if remaining_store_slots > 0
        else []
    )
    stores_payload = [
        _serialize_snapshot_store(store)
        for store in [*matched_stores, *popular_stores]
    ]

    products_base = (
        Product.objects.filter(
            get_public_products_queryset_filter(),
            availability_status=Product.AvailabilityStatus.ACTIVE,
            quantity__gt=0,
        )
        .select_related("store", "category")
        .annotate(_likes_count=Count("likes", distinct=True))
    )
    matched_products = []
    if tokens:
        prod_query = Q()
        for token in tokens:
            prod_query |= (
                Q(name__icontains=token)
                | Q(description__icontains=token)
                | Q(category__name__icontains=token)
                | Q(store__name__icontains=token)
            )
        matched_products = list(
            products_base.filter(prod_query).order_by("-_likes_count", "-id")[:15]
        )

    matched_prod_ids = {p.id for p in matched_products}
    remaining_prod_slots = 15 - len(matched_products)
    popular_products = (
        list(
            products_base.exclude(id__in=matched_prod_ids).order_by(
                "-_likes_count", "-id"
            )[:remaining_prod_slots]
        )
        if remaining_prod_slots > 0
        else []
    )
    products_payload = [
        {
            "id": prod.id,
            "name": prod.name,
            "store_id": prod.store_id,
            "store_name": prod.store.name,
            "category_name": prod.category.name,
            "price": f"{_quantize(prod.price)}",
            "currency": prod.currency,
            "likes_count": prod._likes_count,
        }
        for prod in [*matched_products, *popular_products]
    ]

    return {
        "stats": stats,
        "active_campaigns": active_campaigns,
        "stores": stores_payload,
        "products": products_payload,
    }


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
    raw_single_store = data.get("single_store_preferred")
    if isinstance(raw_single_store, bool):
        single_store_value = raw_single_store
    elif isinstance(raw_single_store, str):
        lowered = raw_single_store.strip().lower()
        if lowered in {"true", "1", "yes"}:
            single_store_value = True
        elif lowered in {"false", "0", "no"}:
            single_store_value = False
        else:
            single_store_value = None
    else:
        single_store_value = None

    raw_price_mode = data.get("price_mode")
    price_mode_value = (
        raw_price_mode
        if raw_price_mode in {"balanced", "cheaper", "premium"}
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
        "locked_product_ids": parse_positive_int_list(data.get("locked_product_ids")),
        "excluded_product_ids": parse_positive_int_list(
            data.get("excluded_product_ids")
        ),
        "single_store_preferred": single_store_value,
        "price_mode": price_mode_value,
        "guest_count": parse_positive_int(data.get("guest_count")),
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
            "store__verification_documents",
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


def _build_verified_item_entry(raw_item, entry, request):
    product = entry["product"]
    return {
        "slot_key": str(raw_item.get("slot_key") or "item"),
        "slot_label": str(raw_item.get("slot_label") or product.category.name),
        "product": ProductSerializer(
            product,
            context={"request": request},
        ).data,
        "effective_price": f"{entry['effective_price']}",
        "original_price": f"{entry['original_price']}",
        "has_active_offer": entry["has_active_offer"],
        "savings": f"{entry['savings']}",
        "match_reason": str(raw_item.get("match_reason") or ""),
        "geo_priority": entry["geo_priority"],
    }


def verify_and_build_plan_response(
    *,
    ai_response,
    candidate_map,
    budget,
    currency,
    request,
    occasion="",
    locked_product_ids=None,
    current_plan_items=None,
):
    """Verify AI selected IDs, preserve locked products, and recalculate."""
    budget_dec = _quantize(budget)
    locked_ids = list(dict.fromkeys(locked_product_ids or []))
    locked_set = set(locked_ids)
    locked_slot_map = {
        int(item["product_id"]): str(item.get("slot_key") or "locked")
        for item in (current_plan_items or [])
        if isinstance(item, dict) and item.get("product_id") in locked_set
    }

    raw_selected = [
        raw_item
        for raw_item in (ai_response.get("selected_items") or [])
        if isinstance(raw_item, dict)
    ]

    selected_pairs = []
    seen_product_ids = set()
    ai_item_by_pid = {}
    for raw_item in raw_selected:
        try:
            pid = int(raw_item.get("product_id"))
        except (TypeError, ValueError):
            continue
        if pid not in ai_item_by_pid:
            ai_item_by_pid[pid] = raw_item

    locked_slots_protected = set()
    for pid in locked_ids:
        if pid in seen_product_ids:
            continue
        entry = candidate_map.get(pid)
        if entry is None:
            continue
        seen_product_ids.add(pid)
        if pid in ai_item_by_pid:
            raw_item = ai_item_by_pid[pid]
        else:
            slot_key = locked_slot_map.get(pid) or "locked"
            raw_item = {
                "slot_key": slot_key,
                "slot_label": entry["product"].category.name,
                "product_id": pid,
                "match_reason": "منتج مثبّت في الباقة بناءً على اختيارك.",
            }
            if slot_key != "locked":
                locked_slots_protected.add(slot_key)
        selected_pairs.append((raw_item, entry))

    for raw_item in raw_selected:
        try:
            pid = int(raw_item.get("product_id"))
        except (TypeError, ValueError):
            continue
        if pid in seen_product_ids:
            continue
        slot_key = str(raw_item.get("slot_key") or "item")
        if slot_key in locked_slots_protected:
            continue
        entry = candidate_map.get(pid)
        if entry is None:
            continue
        seen_product_ids.add(pid)
        selected_pairs.append((raw_item, entry))

    total_price = Decimal("0.00")
    total_original_price = Decimal("0.00")
    distinct_store_ids = set()
    same_district_count = 0
    verified_items = []

    for raw_item, entry in selected_pairs:
        product = entry["product"]
        total_price += entry["effective_price"]
        total_original_price += entry["original_price"]
        distinct_store_ids.add(product.store_id)
        if entry["geo_priority"] == "same_district":
            same_district_count += 1
        verified_items.append(
            _build_verified_item_entry(raw_item, entry, request)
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


def _compact_plan_snapshot(plan_response):
    if not isinstance(plan_response, dict):
        return None
    return {
        "occasion": plan_response.get("occasion") or "",
        "summary": plan_response.get("summary") or "",
        "budget": plan_response.get("budget") or "0.00",
        "currency": plan_response.get("currency") or "",
        "unfilled_slots": plan_response.get("unfilled_slots") or [],
        "source": plan_response.get("source") or "coordinator-service",
        "items": [
            {
                "slot_key": item.get("slot_key") or "item",
                "slot_label": item.get("slot_label") or "",
                "product_id": item["product"]["id"],
                "match_reason": item.get("match_reason") or "",
                "geo_priority": item.get("geo_priority") or "other",
            }
            for item in (plan_response.get("items") or [])
            if isinstance(item, dict)
            and isinstance(item.get("product"), dict)
            and item["product"].get("id")
        ],
    }


def persist_chat_turn(
    *,
    user,
    session,
    user_message,
    assistant_reply,
    action,
    extracted_context,
    suggested_replies,
    source,
    session_context,
    verified_plan=None,
    budget_options=None,
    guest_count=None,
    has_image=False,
    image_note=None,
    similar_products=None,
    image_match_mode="none",
):
    """Persist chat turn and updated context in an ongoing or new session."""
    if not user or not user.is_authenticated:
        return None

    occasion = (
        (session_context.get("occasion") or "").strip()
        or (extracted_context.get("occasion") or "").strip()
    )
    resolved_title = (occasion or (session.title if session else "") or user_message or "تنسيق مناسبة")[:255]

    product_ids = (
        [
            item["product"]["id"]
            for item in (verified_plan.get("items") or [])
            if isinstance(item, dict) and isinstance(item.get("product"), dict)
        ]
        if verified_plan is not None
        else []
    )
    similar_snapshot = [
        {
            "product_id": item["id"],
            **(
                {"similarity_score": item["similarity_score"]}
                if item.get("similarity_score") is not None
                else {}
            ),
        }
        for item in (similar_products or [])
        if isinstance(item, dict) and item.get("id")
    ]
    user_metadata = (
        {
            "has_image": bool(has_image),
            "image_note": image_note,
        }
        if (has_image or image_note)
        else None
    )
    assistant_metadata = {
        "action": action,
        "extracted_context": extracted_context,
        "suggested_replies": suggested_replies,
        "source": source,
        "product_ids": product_ids,
        "plan": _compact_plan_snapshot(verified_plan),
        "budget_options": budget_options,
        "guest_count": guest_count,
        "has_image": bool(has_image),
        "image_note": image_note,
        "similar_products": similar_snapshot,
        "image_match_mode": image_match_mode or "none",
    }

    with transaction.atomic():
        if session is None:
            session = CoordinatorSession.objects.create(
                user=user,
                subscription=None,
                title=resolved_title,
                context=session_context,
            )
        else:
            session.title = resolved_title
            session.context = session_context
            session.save(update_fields=["title", "context", "updated_at"])

        CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.USER,
            message=user_message,
            metadata=user_metadata,
        )
        CoordinatorMessage.objects.create(
            session=session,
            sender_type=CoordinatorMessage.SenderType.ASSISTANT,
            message=assistant_reply,
            metadata=assistant_metadata,
        )

    return session.id


def rebuild_session_messages(session, request):
    """Rebuild saved session messages with live DB products for stored plans."""
    messages = list(session.messages.all().order_by("created_at", "id"))
    session_ctx = session.context if isinstance(session.context, dict) else {}
    target_gov_id = session_ctx.get("governorate_id")
    target_dist_id = session_ctx.get("district_id")

    referenced_pids = set()
    for msg in messages:
        meta = msg.metadata if isinstance(msg.metadata, dict) else {}
        for pid in meta.get("product_ids") or []:
            if isinstance(pid, int):
                referenced_pids.add(pid)
        for sim_item in meta.get("similar_products") or []:
            if isinstance(sim_item, dict):
                sim_pid = parse_positive_int(
                    sim_item.get("product_id") or sim_item.get("id")
                )
                if sim_pid is not None:
                    referenced_pids.add(sim_pid)
            elif isinstance(sim_item, int):
                referenced_pids.add(sim_item)
        plan_snap = meta.get("plan")
        if isinstance(plan_snap, dict):
            for item in plan_snap.get("items") or []:
                if isinstance(item, dict) and isinstance(
                    item.get("product_id"), int
                ):
                    referenced_pids.add(item["product_id"])

    live_entries = {}
    if referenced_pids:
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
        live_products = (
            Product.objects.filter(
                get_public_products_queryset_filter(),
                pk__in=referenced_pids,
                availability_status=Product.AvailabilityStatus.ACTIVE,
                quantity__gt=0,
            )
            .select_related(
                "category",
                "store",
                "store__district",
                "store__district__governorate",
            )
            .prefetch_related(
                "images",
                "store__verification_documents",
                Prefetch(
                    "offers",
                    queryset=active_offers_qs,
                    to_attr="_active_offers",
                ),
            )
        )
        for product in live_products:
            active_offers = getattr(product, "_active_offers", [])
            active_offer = active_offers[0] if active_offers else None
            original_price = _quantize(product.price)
            effective_price = (
                _quantize(active_offer.discount_price)
                if active_offer is not None
                else original_price
            )
            savings = _quantize(
                max(Decimal("0.00"), original_price - effective_price)
            )
            live_entries[product.id] = {
                "product": product,
                "original_price": original_price,
                "effective_price": effective_price,
                "has_active_offer": active_offer is not None,
                "savings": savings,
                "geo_priority": compute_geo_priority(
                    product.store,
                    target_gov_id,
                    target_dist_id,
                ),
            }

    serialized_messages = []
    for msg in messages:
        raw_meta = dict(msg.metadata) if isinstance(msg.metadata, dict) else None
        if raw_meta is not None:
            if "budget_options" in raw_meta:
                raw_meta["budget_options"] = normalize_budget_options(
                    raw_meta.get("budget_options")
                )
            if "has_image" in raw_meta:
                raw_meta["has_image"] = bool(raw_meta.get("has_image"))
            if "similar_products" in raw_meta and isinstance(
                raw_meta.get("similar_products"), list
            ):
                rebuilt_similar = []
                for sim_item in raw_meta["similar_products"]:
                    if isinstance(sim_item, dict):
                        sim_pid = parse_positive_int(
                            sim_item.get("product_id") or sim_item.get("id")
                        )
                        sim_score = sim_item.get("similarity_score")
                    else:
                        sim_pid = parse_positive_int(sim_item)
                        sim_score = None
                    if sim_pid is not None and sim_pid in live_entries:
                        prod_data = ProductSerializer(
                            live_entries[sim_pid]["product"],
                            context={"request": request},
                        ).data
                        if sim_score is not None:
                            prod_data["similarity_score"] = round(
                                float(sim_score), 6
                            )
                        rebuilt_similar.append(prod_data)
                raw_meta["similar_products"] = rebuilt_similar
        rebuilt_plan = None
        if raw_meta and isinstance(raw_meta.get("plan"), dict):
            snap = raw_meta["plan"]
            snap_currency = snap.get("currency") or session_ctx.get("currency") or Product.Currency.SAR
            snap_budget = parse_positive_decimal(snap.get("budget")) or parse_positive_decimal(session_ctx.get("budget")) or Decimal("0.00")
            snap_items = snap.get("items") or []
        elif (
            raw_meta
            and isinstance(raw_meta.get("product_ids"), list)
            and raw_meta["product_ids"]
        ):
            snap = {}
            snap_currency = raw_meta.get("currency") or session_ctx.get("currency") or Product.Currency.SAR
            snap_budget = parse_positive_decimal(session_ctx.get("budget")) or Decimal("0.00")
            snap_items = [
                {"slot_key": "item", "product_id": pid}
                for pid in raw_meta["product_ids"]
                if isinstance(pid, int)
            ]
        else:
            snap = None
            snap_items = []

        if snap is not None:
            rebuilt_plan = verify_and_build_plan_response(
                ai_response={
                    "occasion": snap.get("occasion") or session.title,
                    "summary": snap.get("summary") or msg.message,
                    "selected_items": snap_items,
                    "unfilled_slots": snap.get("unfilled_slots") or [],
                    "source": snap.get("source") or raw_meta.get("source") or "coordinator-service",
                },
                candidate_map={
                    pid: entry
                    for pid, entry in live_entries.items()
                    if entry["product"].currency == snap_currency
                },
                budget=snap_budget,
                currency=snap_currency,
                request=request,
                occasion=snap.get("occasion") or session.title,
            )
            raw_meta["plan"] = rebuilt_plan

        serialized_messages.append(
            {
                "id": msg.id,
                "sender_type": msg.sender_type,
                "message": msg.message,
                "message_type": msg.message_type,
                "metadata": raw_meta,
                "plan": rebuilt_plan,
                "created_at": msg.created_at,
            }
        )

    return serialized_messages
