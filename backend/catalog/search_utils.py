from difflib import SequenceMatcher
import re

from django.db.models import Case, IntegerField, Value, When

_ARABIC_DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u0640]")
_NON_WORD_RE = re.compile(r"[^\w\s\u0600-\u06FF]")
_WHITESPACE_RE = re.compile(r"\s+")

_ARABIC_CHAR_MAP = str.maketrans(
    {
        "أ": "ا",
        "إ": "ا",
        "آ": "ا",
        "ٱ": "ا",
        "ة": "ه",
        "ى": "ي",
        "ؤ": "و",
        "ئ": "ي",
    }
)


def normalize_arabic_text(value):
    """Normalize Arabic and Latin text for smart non-literal search."""
    if not value:
        return ""
    text = str(value).strip().lower()
    text = _ARABIC_DIACRITICS_RE.sub("", text)
    text = text.translate(_ARABIC_CHAR_MAP)
    text = _NON_WORD_RE.sub(" ", text)
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return text


def _char_ngrams(text, n=3):
    compact = text.replace(" ", "")
    if len(compact) < n:
        return {compact} if compact else set()
    return {compact[i : i + n] for i in range(len(compact) - n + 1)}


def _trigram_similarity(a, b):
    grams_a = _char_ngrams(a, 3)
    grams_b = _char_ngrams(b, 3)
    if not grams_a or not grams_b:
        return 0.0
    union = grams_a | grams_b
    if not union:
        return 0.0
    return len(grams_a & grams_b) / len(union)


def score_text_match(query, primary_text="", secondary_text="", extra_text=""):
    """
    Score how closely candidate text matches query.
    Returns 0.0 if there is no meaningful match.
    """
    norm_query = normalize_arabic_text(query)
    if not norm_query:
        return 0.0

    norm_primary = normalize_arabic_text(primary_text)
    norm_secondary = normalize_arabic_text(secondary_text)
    norm_extra = normalize_arabic_text(extra_text)

    if norm_primary == norm_query:
        return 100.0

    score = 0.0

    if norm_query in norm_primary:
        score = max(
            score,
            90.0 if norm_primary.startswith(norm_query) else 80.0,
        )
    if norm_extra and (norm_query == norm_extra or norm_query in norm_extra):
        score = max(score, 78.0 if norm_extra == norm_query else 70.0)
    if norm_secondary and norm_query in norm_secondary:
        score = max(score, 60.0)

    query_tokens = [tok for tok in norm_query.split(" ") if tok]
    combined = " ".join(
        part for part in (norm_primary, norm_secondary, norm_extra) if part
    )
    combined_words = [w for w in combined.split(" ") if w]
    primary_words = [w for w in norm_primary.split(" ") if w]

    if query_tokens and combined:
        matched_in_primary = sum(
            1 for tok in query_tokens if tok in norm_primary
        )
        matched_in_combined = sum(1 for tok in query_tokens if tok in combined)
        if matched_in_combined == len(query_tokens):
            token_score = 55.0 + (
                15.0 * (matched_in_primary / len(query_tokens))
            )
            score = max(score, token_score)
        elif len(query_tokens) > 1 and matched_in_combined > 0:
            ratio = matched_in_combined / len(query_tokens)
            if ratio >= 0.5:
                score = max(score, 32.0 + 20.0 * ratio)

    # Fuzzy / typo similarity for queries of length >= 3
    compact_query = norm_query.replace(" ", "")
    if len(compact_query) >= 3 and (norm_primary or combined_words):
        best_sim = 0.0
        for candidate in ([norm_primary] if norm_primary else []) + primary_words:
            if len(candidate) < 3:
                continue
            seq = SequenceMatcher(None, norm_query, candidate).ratio()
            tri = _trigram_similarity(norm_query, candidate)
            best_sim = max(best_sim, (seq * 0.65) + (tri * 0.35), seq, tri)

        # Also check multi-token fuzzy matching against words in combined text
        if len(query_tokens) > 1 and combined_words:
            fuzzy_token_hits = 0
            for tok in query_tokens:
                if len(tok) < 2:
                    continue
                if tok in combined:
                    fuzzy_token_hits += 1
                    continue
                if len(tok) >= 3 and any(
                    SequenceMatcher(None, tok, w).ratio() >= 0.72
                    for w in combined_words
                ):
                    fuzzy_token_hits += 1
            if fuzzy_token_hits == len(query_tokens):
                score = max(score, 48.0)

        if best_sim >= 0.52:
            score = max(score, round(best_sim * 50.0, 4))

    return score


def rank_queryset_by_text(
    queryset,
    query,
    field_names=("name", "description"),
    extra_id_scores=None,
    tie_breaker_map=None,
):
    """
    Filter and order queryset by smart Arabic/fuzzy relevance score.
    Preserves QuerySet interface for DRF pagination.
    """
    norm_query = normalize_arabic_text(query)
    if not norm_query:
        return queryset

    extra_id_scores = extra_id_scores or {}
    tie_breaker_map = tie_breaker_map or {}
    rows = queryset.values_list("id", *field_names)
    scored_ids = []
    for row in rows:
        obj_id = row[0]
        primary = row[1] if len(row) > 1 else ""
        secondary = row[2] if len(row) > 2 else ""
        extra = row[3] if len(row) > 3 else ""
        text_score = score_text_match(query, primary, secondary, extra)
        bonus_score = float(extra_id_scores.get(obj_id, 0.0))
        total_score = max(text_score, bonus_score)
        if text_score > 0 and bonus_score > 0:
            total_score = text_score + (bonus_score * 0.5)
        if total_score > 0:
            tie_rank = tie_breaker_map.get(obj_id, 999999)
            scored_ids.append((total_score, tie_rank, obj_id))

    if not scored_ids:
        return queryset.none()

    scored_ids.sort(key=lambda item: (-item[0], item[1], -item[2]))
    ordered_ids = [item[2] for item in scored_ids]
    rank_case = Case(
        *[When(pk=pk, then=Value(idx)) for idx, pk in enumerate(ordered_ids)],
        output_field=IntegerField(),
    )
    return queryset.filter(pk__in=ordered_ids).order_by(rank_case)
