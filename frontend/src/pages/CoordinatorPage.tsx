import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useFavorites } from '../app/useFavorites';
import {
  CloseIcon,
  HeartIcon,
  LockIcon,
  PinIcon,
  StoreIcon,
  TagIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { LocationFields } from '../components/LocationFields';
import { coordinatorPlanSchema } from '../schemas/coordinatorSchemas';
import { formatCurrencyArabic } from '../services/catalogService';
import {
  planCoordinatorBundle,
  swapCoordinatorItem,
} from '../services/coordinatorService';
import type { Currency } from '../types/common';
import type {
  CoordinatorPlanItem,
  CoordinatorPlanResponse,
  CoordinatorSwapAlternative,
  GeoPriority,
} from '../types/coordinator';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import './catalogPages.css';
import './coordinatorPage.css';

const OCCASION_OPTIONS = [
  'خطوبة',
  'عيد ميلاد',
  'تخرج',
  'هدية',
  'مولود',
  'ضيافة',
  'أخرى',
] as const;

const GEO_PRIORITY_META: Record<
  GeoPriority,
  { label: string; className: string }
> = {
  same_district: { label: 'نفس المديرية', className: 'is-same-district' },
  same_governorate: { label: 'نفس المحافظة', className: 'is-same-governorate' },
  other: { label: 'منطقة مجاورة', className: 'is-other-area' },
};

type CoordinatorLocationState = {
  occasion?: string;
  message?: string;
} | null;

function formatNumericAmount(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return raw;
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(num);
}

function recalculatePlanAfterSwap(
  currentPlan: CoordinatorPlanResponse,
  slotIndex: number,
  alternative: CoordinatorSwapAlternative,
): CoordinatorPlanResponse {
  const updatedItems = currentPlan.items.map((item, idx) => {
    if (idx !== slotIndex) return item;
    return {
      ...item,
      product: alternative.product,
      effective_price: alternative.effective_price,
      original_price: alternative.original_price,
      has_active_offer: alternative.has_active_offer,
      savings: alternative.savings,
      match_reason: alternative.match_reason,
      geo_priority: alternative.geo_priority,
    };
  });

  const totalPriceNum = updatedItems.reduce(
    (sum, item) => sum + (Number(item.effective_price) || 0),
    0,
  );
  const totalOriginalNum = updatedItems.reduce(
    (sum, item) => sum + (Number(item.original_price) || 0),
    0,
  );
  const totalSavingsNum = Math.max(0, totalOriginalNum - totalPriceNum);
  const budgetNum = Number(currentPlan.budget) || 0;
  const remainingNum = budgetNum - totalPriceNum;
  const distinctStores = new Set(updatedItems.map((item) => item.product.store_id));
  const sameDistrictCount = updatedItems.filter(
    (item) => item.geo_priority === 'same_district',
  ).length;

  return {
    ...currentPlan,
    items: updatedItems,
    total_price: totalPriceNum.toFixed(2),
    total_original_price: totalOriginalNum.toFixed(2),
    total_savings: totalSavingsNum.toFixed(2),
    remaining_budget: remainingNum.toFixed(2),
    within_budget: remainingNum >= 0,
    stores_count: distinctStores.size,
    same_district_count: sameDistrictCount,
  };
}

export function CoordinatorPage() {
  const { profile } = useAuth();
  const { isFavorited, toggleFavorite } = useFavorites();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state as CoordinatorLocationState) ?? null;

  const initialOccasion =
    searchParams.get('occasion') ?? routeState?.occasion ?? '';
  const initialMessage =
    searchParams.get('q') ??
    searchParams.get('message') ??
    routeState?.message ??
    '';

  const [occasion, setOccasion] = useState(initialOccasion);
  const [message, setMessage] = useState(initialMessage);
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState<Currency>('YER');
  const [draftGovernorateId, setDraftGovernorateId] = useState<number | null>(
    null,
  );
  const [draftDistrictId, setDraftDistrictId] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<CoordinatorPlanResponse | null>(
    null,
  );

  const [swapState, setSwapState] = useState<{
    slotIndex: number;
    item: CoordinatorPlanItem;
    alternatives: CoordinatorSwapAlternative[];
    error: string | null;
  } | null>(null);

  const governorateId = draftGovernorateId ?? profile?.governorateId ?? 0;
  const districtId = draftDistrictId ?? profile?.districtId ?? 0;

  const planMutation = useMutation({
    mutationFn: planCoordinatorBundle,
  });

  const swapMutation = useMutation({
    mutationFn: swapCoordinatorItem,
  });

  async function executePlanSubmission() {
    setSubmitError(null);
    setSwapState(null);

    const parsed = coordinatorPlanSchema.safeParse({
      occasion,
      message,
      budget,
      currency,
      governorate_id: governorateId > 0 ? governorateId : undefined,
      district_id: districtId > 0 ? districtId : undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      const result = await planMutation.mutateAsync({
        ...(parsed.data.occasion ? { occasion: parsed.data.occasion } : {}),
        ...(parsed.data.message ? { message: parsed.data.message } : {}),
        budget: parsed.data.budget,
        currency: parsed.data.currency,
        ...(parsed.data.governorate_id
          ? { governorate_id: parsed.data.governorate_id }
          : {}),
        ...(parsed.data.district_id
          ? { district_id: parsed.data.district_id }
          : {}),
      });
      setPlanResult(result);
    } catch (error) {
      const parsedErr = extractSubmissionError(
        error,
        'تعذر تنسيق الباقة حاليًا، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedErr.message);
      setFieldErrors(parsedErr.fieldErrors);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executePlanSubmission();
  }

  async function handleRequestSwap(
    slotIndex: number,
    item: CoordinatorPlanItem,
  ) {
    if (!planResult) return;

    const availableBudget =
      (Number(planResult.remaining_budget) || 0) +
      (Number(item.effective_price) || 0);

    setSwapState({
      slotIndex,
      item,
      alternatives: [],
      error: null,
    });

    try {
      const response = await swapMutation.mutateAsync({
        slot_key: item.slot_key,
        target_product_id: item.product.id,
        ...(item.product.category_id
          ? { category_id: item.product.category_id }
          : {}),
        remaining_budget: String(Math.max(0, availableBudget)),
        currency: planResult.currency,
        ...(governorateId > 0 ? { governorate_id: governorateId } : {}),
        ...(districtId > 0 ? { district_id: districtId } : {}),
        excluded_product_ids: planResult.items.map((entry) => entry.product.id),
      });

      setSwapState({
        slotIndex,
        item,
        alternatives: response.alternatives.slice(0, 3),
        error: null,
      });
    } catch (error) {
      const parsedErr = extractSubmissionError(
        error,
        'تعذر جلب بدائل لهذا العنصر حاليًا.',
      );
      setSwapState({
        slotIndex,
        item,
        alternatives: [],
        error: parsedErr.message,
      });
    }
  }

  function handleChooseAlternative(alternative: CoordinatorSwapAlternative) {
    if (!planResult || !swapState) return;
    setPlanResult(
      recalculatePlanAfterSwap(planResult, swapState.slotIndex, alternative),
    );
    setSwapState(null);
  }

  const displayCurrency = planResult
    ? formatCurrencyArabic(planResult.currency)
    : formatCurrencyArabic(currency);
  const totalSavingsNum = planResult ? Number(planResult.total_savings) || 0 : 0;

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container nataj-coordinator-container">
        <header className="nataj-subpage-header nataj-coord-header">
          <div className="nataj-coord-heading-copy">
            <h1>المُنسّق الذكي للمناسبات</h1>
            <p>
              اختاري المناسبة والميزانية ومنطقتك، وسينسّق لك الذكاء باقة متكاملة من أسر منتجة قريبة
            </p>
          </div>
          <BackButton fallbackTo="/" label="العودة" />
        </header>

        <section aria-label="إعدادات تنسيق المناسبة" className="nataj-coord-input-card">
          <form className="nataj-coord-form" onSubmit={handleFormSubmit} noValidate>
            <div className="nataj-coord-field">
              <span className="nataj-coord-label">اختيار المناسبة</span>
              <div className="nataj-coord-chips" role="group" aria-label="المناسبات السريعة">
                {OCCASION_OPTIONS.map((opt) => {
                  const selected = occasion === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={selected}
                      className={`nataj-coord-chip${selected ? ' is-selected' : ''}`}
                      onClick={() => setOccasion((prev) => (prev === opt ? '' : opt))}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {fieldErrors.occasion ? (
                <p className="field-error" role="alert">
                  {fieldErrors.occasion}
                </p>
              ) : null}
            </div>

            <div className="nataj-coord-field">
              <label htmlFor="coord-message" className="nataj-coord-label">
                وصف إضافي أو تفضيلاتك (اختياري)
              </label>
              <textarea
                id="coord-message"
                rows={3}
                className="nataj-coord-textarea"
                placeholder="أو صِف مناسبتك وتفضيلاتك... (مثال: ضيافة وورق عنب وحلويات مع تغليف أنيق)"
                value={message}
                disabled={planMutation.isPending}
                onChange={(event) => setMessage(event.target.value)}
              />
              {fieldErrors.message ? (
                <p className="field-error" role="alert">
                  {fieldErrors.message}
                </p>
              ) : null}
            </div>

            <div className="nataj-coord-row-2">
              <div className="nataj-coord-field">
                <label htmlFor="coord-budget" className="nataj-coord-label">
                  الميزانية *
                </label>
                <input
                  id="coord-budget"
                  type="number"
                  min="1"
                  step="any"
                  dir="ltr"
                  className="nataj-coord-input"
                  placeholder="مثال: 25000"
                  value={budget}
                  disabled={planMutation.isPending}
                  onChange={(event) => setBudget(event.target.value)}
                />
                {fieldErrors.budget ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.budget}
                  </p>
                ) : null}
              </div>

              <div className="nataj-coord-field">
                <label htmlFor="coord-currency" className="nataj-coord-label">
                  العملة *
                </label>
                <select
                  id="coord-currency"
                  className="nataj-coord-input"
                  value={currency}
                  disabled={planMutation.isPending}
                  onChange={(event) => setCurrency(event.target.value as Currency)}
                >
                  <option value="YER">ريال يمني (YER)</option>
                  <option value="SAR">ريال سعودي (SAR)</option>
                </select>
                {fieldErrors.currency ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.currency}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="nataj-coord-location-box">
              <div className="nataj-coord-location-head">
                <span className="nataj-coord-label">الموقع الجغرافي (اختياري)</span>
                <span className="nataj-coord-helper">
                  يساعد في ترشيح الأسر المنتجة الأقرب لمديريتك أولًا
                </span>
              </div>
              <div className="nataj-coord-row-2">
                <LocationFields
                  governorateId={governorateId}
                  districtId={districtId}
                  disabled={planMutation.isPending}
                  onGovernorateChange={(nextGov) => {
                    setDraftGovernorateId(nextGov);
                    setDraftDistrictId(0);
                  }}
                  onDistrictChange={(nextDist) => setDraftDistrictId(nextDist)}
                />
              </div>
            </div>

            {submitError ? (
              <div className="nataj-coord-error-box" role="alert">
                <span>{submitError}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={planMutation.isPending}
                  onClick={() => void executePlanSubmission()}
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : null}

            <div className="nataj-coord-submit-row">
              <button
                type="submit"
                className="nataj-olive-pill nataj-coord-submit-btn"
                disabled={planMutation.isPending}
              >
                {planMutation.isPending
                  ? 'جارٍ تنسيق باقتك الذكية...'
                  : 'نسّق مناسبتي الآن'}
              </button>
            </div>
          </form>
        </section>

        {planResult ? (
          <section
            aria-label="الباقة المنسّقة لمناسبتك"
            className="nataj-coord-result-section"
          >
            <div className="nataj-coord-summary-card">
              <div className="nataj-coord-summary-head">
                <h2>باقتك المقترحة — {planResult.occasion}</h2>
                <p>{planResult.summary}</p>
              </div>

              <div className="nataj-coord-kpis">
                <article className="nataj-coord-kpi">
                  <span>إجمالي الباقة</span>
                  <strong>
                    {formatNumericAmount(planResult.total_price)} {displayCurrency}
                  </strong>
                </article>

                <article
                  className={`nataj-coord-kpi${planResult.within_budget ? '' : ' is-over-budget'}`}
                >
                  <span>المتبقي من الميزانية</span>
                  <strong>
                    {formatNumericAmount(planResult.remaining_budget)}{' '}
                    {displayCurrency}
                  </strong>
                </article>

                <article className="nataj-coord-kpi is-savings">
                  <span>التوفير من العروض</span>
                  <strong>
                    {totalSavingsNum > 0
                      ? `${formatNumericAmount(planResult.total_savings)} ${displayCurrency}`
                      : `0 ${displayCurrency}`}
                  </strong>
                </article>

                <article className="nataj-coord-kpi">
                  <span>الأسر المنتجة القريبة</span>
                  <strong>
                    {planResult.same_district_count} في مديريتك /{' '}
                    {planResult.stores_count} متجر
                  </strong>
                </article>
              </div>
            </div>

            {planResult.items.length === 0 ? (
              <div className="nataj-coord-unfilled-box" role="status">
                لم يتم العثور على أصناف مناسبة ضمن الميزانية الحالية. جرّبي زيادة الميزانية قليلًا أو تعديل الوصف.
              </div>
            ) : (
              <div className="nataj-coord-items-grid">
                {planResult.items.map((item, index) => {
                  const geoMeta =
                    GEO_PRIORITY_META[item.geo_priority] ??
                    GEO_PRIORITY_META.other;
                  const fav = isFavorited(item.product.id);
                  const storeLink = item.product.store_username
                    ? `/stores/@${item.product.store_username.replace(/^@/, '')}`
                    : `/stores/${item.product.store_id}`;
                  const imgUrl =
                    item.product.primary_thumbnail ||
                    item.product.primary_image ||
                    '/images/hero-banner.jpg';

                  return (
                    <article
                      key={`${item.slot_key}-${item.product.id}`}
                      className="nataj-coord-item-card"
                    >
                      <div className="nataj-coord-item-media">
                        <Link to={`/products/${item.product.id}`}>
                          <img src={imgUrl} alt={item.product.name} />
                        </Link>

                        <span className="nataj-coord-slot-badge">
                          {item.slot_label}
                        </span>

                        {item.has_active_offer ? (
                          <span className="nataj-product-badge is-offer">
                            عرض خاص
                          </span>
                        ) : null}

                        <button
                          type="button"
                          className={`nataj-fav-heart-btn${fav ? ' is-active' : ''}`}
                          aria-label={
                            fav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'
                          }
                          aria-pressed={fav}
                          onClick={() => void toggleFavorite(item.product)}
                        >
                          <HeartIcon size={19} filled={fav} />
                        </button>
                      </div>

                      <div className="nataj-coord-item-body">
                        <div className="nataj-coord-badges-line">
                          <span className={`nataj-coord-geo-pill ${geoMeta.className}`}>
                            <PinIcon size={13} />
                            <span>{geoMeta.label}</span>
                          </span>
                        </div>

                        <h3 className="nataj-coord-item-title">
                          <Link to={`/products/${item.product.id}`}>
                            {item.product.name}
                          </Link>
                        </h3>

                        <Link to={storeLink} className="nataj-coord-store-link">
                          <StoreIcon size={15} />
                          <span>{item.product.store_name}</span>
                          {item.product.store_is_verified ? (
                            <span
                              className="nataj-verified-inline"
                              title="متجر موثق"
                            >
                              <VerifiedBadgeIcon size={14} />
                            </span>
                          ) : null}
                        </Link>

                        {item.match_reason ? (
                          <p className="nataj-coord-match-reason">
                            {item.match_reason}
                          </p>
                        ) : null}

                        <div className="nataj-coord-price-box">
                          <strong className="nataj-coord-effective-price">
                            {formatNumericAmount(item.effective_price)}{' '}
                            {displayCurrency}
                          </strong>
                          {item.has_active_offer ? (
                            <span className="nataj-fav-old-price">
                              {formatNumericAmount(item.original_price)}{' '}
                              {displayCurrency}
                            </span>
                          ) : null}
                          {Number(item.savings) > 0 ? (
                            <span className="nataj-coord-saving-chip">
                              <TagIcon size={13} />
                              <span>
                                توفير {formatNumericAmount(item.savings)}{' '}
                                {displayCurrency}
                              </span>
                            </span>
                          ) : null}
                        </div>

                        <div className="nataj-coord-item-actions">
                          <button
                            type="button"
                            className="nataj-sage-pill"
                            disabled={swapMutation.isPending}
                            onClick={() => void handleRequestSwap(index, item)}
                          >
                            استبدال بديل
                          </button>
                          <Link
                            to={`/products/${item.product.id}`}
                            className="nataj-outline-pill"
                          >
                            عرض المنتج
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {planResult.unfilled_slots.length > 0 ? (
              <div className="nataj-coord-unfilled-box" role="status">
                <strong>فئات لم تكتمل في هذه الباقة:</strong>
                <ul>
                  {planResult.unfilled_slots.map((slot) => (
                    <li key={slot.slot_key}>
                      <strong>{slot.slot_label}:</strong> {slot.reason}
                    </li>
                  ))}
                </ul>
                <p>
                  يمكنك تعديل الميزانية أو تفضيلات البحث بالأعلى ثم إعادة التنسيق لإكمال جميع الفئات.
                </p>
              </div>
            ) : null}

            <div className="nataj-coord-order-footer">
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="nataj-coord-order-disabled-btn"
                title="يتاح إتمام الطلب الموحد في المرحلة القادمة"
              >
                <LockIcon size={18} />
                <span>إضافة للطلب</span>
              </button>
              <span className="nataj-coord-order-hint">
                يتاح إتمام الطلب الموحد في المرحلة القادمة
              </span>
            </div>
          </section>
        ) : null}
      </main>

      {swapState ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setSwapState(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="coord-swap-heading"
            className="nataj-inline-modal nataj-coord-swap-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="coord-swap-heading">
                بدائل مقترحة لـ «{swapState.item.slot_label}»
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setSwapState(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {swapMutation.isPending ? (
              <p className="nataj-coord-swap-status">
                جارٍ البحث عن أفضل البدائل المناسبة للميزانية...
              </p>
            ) : swapState.error ? (
              <div className="nataj-coord-error-box" role="alert">
                <span>{swapState.error}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    void handleRequestSwap(swapState.slotIndex, swapState.item)
                  }
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : swapState.alternatives.length === 0 ? (
              <p className="nataj-coord-swap-status">
                لا توجد بدائل إضافية مناسبة ضمن الميزانية المتبقية حاليًا.
              </p>
            ) : (
              <div className="nataj-coord-swap-list">
                {swapState.alternatives.map((alt) => {
                  const geoMeta =
                    GEO_PRIORITY_META[alt.geo_priority] ??
                    GEO_PRIORITY_META.other;
                  const altImg =
                    alt.product.primary_thumbnail ||
                    alt.product.primary_image ||
                    '/images/hero-banner.jpg';

                  return (
                    <article
                      key={alt.product.id}
                      className="nataj-coord-swap-card"
                    >
                      <img src={altImg} alt={alt.product.name} />
                      <div className="nataj-coord-swap-info">
                        <strong>{alt.product.name}</strong>
                        <span className="nataj-coord-swap-store">
                          {alt.product.store_name} • {geoMeta.label}
                        </span>
                        <span className="nataj-coord-swap-reason">
                          {alt.match_reason}
                        </span>
                        <strong className="nataj-coord-effective-price">
                          {formatNumericAmount(alt.effective_price)}{' '}
                          {displayCurrency}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="nataj-olive-pill"
                        onClick={() => handleChooseAlternative(alt)}
                      >
                        اختيار هذا البديل
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
