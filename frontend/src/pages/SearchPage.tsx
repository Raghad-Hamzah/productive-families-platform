import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  getGuestFavoriteIds,
  toggleGuestFavoriteId,
} from '../app/favoritesStorage';
import { useAuth } from '../app/useAuth';
import { extractSubmissionError, mapZodErrorToFieldErrors } from '../utils/formErrors';
import {
  CameraIcon,
  ChevronDownIcon,
  CloseIcon,
  PinIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFilterPopover } from '../components/LocationFilterPopover';
import { ProductCard } from '../components/ProductCard';
import {
  imageSearchSchema,
  productSearchFilterSchema,
} from '../schemas/catalogSchemas';
import {
  searchProducts,
  searchProductsByImage,
} from '../services/catalogService';
import type { Product } from '../types/catalog';
import type { Currency } from '../types/common';
import './catalogPages.css';

type SearchLocationState = {
  imageFile?: File;
  previewUrl?: string;
} | null;

export function SearchPage() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const stateData = (location.state as SearchLocationState) ?? null;

  const initialQuery = searchParams.get('q') ?? searchParams.get('search') ?? '';
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery.trim());

  const [locFilter, setLocFilter] = useState<{
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }>({});

  const [priceOpen, setPriceOpen] = useState(false);
  const [draftCurrency, setDraftCurrency] = useState<Currency | ''>('');
  const [draftMinPrice, setDraftMinPrice] = useState('');
  const [draftMaxPrice, setDraftMaxPrice] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [appliedPrice, setAppliedPrice] = useState<{
    currency?: Currency;
    minPrice?: string;
    maxPrice?: string;
  }>({});

  const [guestFavIds, setGuestFavIds] = useState<number[]>(() =>
    getGuestFavoriteIds(),
  );

  const initialImageValidation = stateData?.imageFile
    ? imageSearchSchema.safeParse({ image: stateData.imageFile })
    : null;

  const [activeImageFile, setActiveImageFile] = useState<File | null>(
    stateData?.imageFile ?? null,
  );
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(
    stateData?.previewUrl ?? null,
  );
  const [scoreThreshold, setScoreThreshold] = useState<string>('');
  const [imageValidationError, setImageValidationError] = useState<string | null>(
    () => {
      if (initialImageValidation && !initialImageValidation.success) {
        const errors = mapZodErrorToFieldErrors(initialImageValidation.error);
        return errors.image ?? 'ملف الصورة غير صالح.';
      }
      return null;
    },
  );

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const autoTriggeredRef = useRef(false);

  const imageSearchMutation = useMutation({
    mutationFn: (vars: { file: File; threshold?: number | null }) =>
      searchProductsByImage({
        image: vars.file,
        score_threshold: vars.threshold,
      }),
  });

  useEffect(() => {
    if (
      stateData?.imageFile &&
      !autoTriggeredRef.current &&
      initialImageValidation?.success
    ) {
      autoTriggeredRef.current = true;
      imageSearchMutation.mutate({ file: stateData.imageFile });
    }
  }, [stateData, initialImageValidation?.success, imageSearchMutation]);

  const textSearchQuery = useQuery({
    queryKey: [
      'catalog',
      'search',
      submittedQuery,
      locFilter.governorateId ?? null,
      locFilter.districtId ?? null,
      appliedPrice.currency ?? null,
      appliedPrice.minPrice ?? null,
      appliedPrice.maxPrice ?? null,
    ],
    queryFn: () =>
      searchProducts({
        q: submittedQuery || undefined,
        governorate_id: locFilter.governorateId,
        district_id: locFilter.districtId,
        currency: appliedPrice.currency,
        min_price: appliedPrice.minPrice,
        max_price: appliedPrice.maxPrice,
      }),
    enabled: !activeImageFile,
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = queryInput.trim();
    setActiveImageFile(null);
    setImagePreviewUrl(null);
    setImageValidationError(null);
    setSubmittedQuery(cleaned);
    if (cleaned) {
      setSearchParams({ q: cleaned });
    } else {
      setSearchParams({});
    }
  }

  function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const thresholdVal = scoreThreshold.trim()
      ? Number(scoreThreshold.trim())
      : undefined;

    const parsed = imageSearchSchema.safeParse({
      image: file,
      score_threshold: thresholdVal,
    });

    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setImageValidationError(
        errors.image ?? errors.score_threshold ?? 'تعذر قبول الصورة المختارة.',
      );
      return;
    }

    setImageValidationError(null);
    setActiveImageFile(file);
    const preview =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : null;
    setImagePreviewUrl(preview);
    imageSearchMutation.mutate({
      file,
      threshold: thresholdVal ?? null,
    });
  }

  function handleApplyPrice() {
    setPriceError(null);
    const parsed = productSearchFilterSchema.safeParse({
      currency: draftCurrency || undefined,
      min_price: draftMinPrice.trim() || undefined,
      max_price: draftMaxPrice.trim() || undefined,
    });

    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setPriceError(
        errors.currency ??
          errors.min_price ??
          errors.max_price ??
          'بيانات نطاق السعر غير صحيحة.',
      );
      return;
    }

    setAppliedPrice({
      currency: (draftCurrency as Currency) || undefined,
      minPrice: draftMinPrice.trim() || undefined,
      maxPrice: draftMaxPrice.trim() || undefined,
    });
    setPriceOpen(false);
  }

  function handleResetPrice() {
    setDraftCurrency('');
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setPriceError(null);
    setAppliedPrice({});
    setPriceOpen(false);
  }

  function handleToggleFavorite(product: Product) {
    const next = toggleGuestFavoriteId(product.id);
    setGuestFavIds(next.ids);
  }

  const groupedResults = useMemo(() => {
    const items = textSearchQuery.data?.results ?? [];
    const userDistrictId = profile?.districtId ?? null;
    const userGovId = profile?.governorateId ?? null;

    const myDistrictItems: Product[] = [];
    const myGovItems: Product[] = [];
    const otherGovMap = new Map<string, Product[]>();

    for (const item of items) {
      if (userDistrictId && item.store_district_id === userDistrictId) {
        myDistrictItems.push(item);
      } else if (userGovId && item.store_governorate_id === userGovId) {
        myGovItems.push(item);
      } else {
        const govName = item.store_governorate_name || 'محافظات أخرى';
        const bucket = otherGovMap.get(govName) ?? [];
        bucket.push(item);
        otherGovMap.set(govName, bucket);
      }
    }

    return {
      total: items.length,
      myDistrictItems,
      myGovItems,
      otherGovGroups: Array.from(otherGovMap.entries()),
    };
  }, [textSearchQuery.data?.results, profile?.districtId, profile?.governorateId]);

  const priceTriggerLabel = appliedPrice.currency
    ? `نطاق السعر (${appliedPrice.currency})`
    : 'نطاق السعر';

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <section aria-label="شريط البحث" className="nataj-top-search-row">
          <form onSubmit={handleSearchSubmit} className="nataj-pill-search-bar">
            <button
              type="submit"
              aria-label="بحث"
              className="nataj-search-submit-circle"
            >
              <SearchIcon size={20} />
            </button>

            <input
              type="search"
              aria-label="ابحث عن منتج"
              placeholder="ابحث عن منتج..."
              className="nataj-pill-search-input"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
            />

            <button
              type="button"
              aria-label="البحث بالصورة"
              title="البحث بالصورة"
              className="nataj-search-camera-btn"
              onClick={() => cameraInputRef.current?.click()}
            >
              <CameraIcon size={22} />
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              aria-label="اختيار صورة للبحث"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              onChange={handleImageSelect}
            />
          </form>

          <BackButton fallbackTo="/" />
        </section>

        <section
          aria-label="فلاتر البحث والترتيب"
          className="nataj-filters-row"
        >
          <div className="nataj-filters-group">
            <LocationFilterPopover
              governorateId={locFilter.governorateId}
              governorateName={locFilter.governorateName}
              districtId={locFilter.districtId}
              districtName={locFilter.districtName}
              onChange={(next) => {
                setActiveImageFile(null);
                setImagePreviewUrl(null);
                setLocFilter(next);
              }}
            />

            <div className="nataj-filter-wrap">
              <button
                type="button"
                aria-expanded={priceOpen}
                aria-haspopup="dialog"
                className={`nataj-filter-pill-btn${appliedPrice.currency ? ' is-active' : ''}`}
                onClick={() => setPriceOpen((prev) => !prev)}
              >
                <span>{priceTriggerLabel}</span>
                <ChevronDownIcon size={18} />
              </button>

              {priceOpen ? (
                <div
                  role="dialog"
                  aria-label="تحديد نطاق السعر"
                  className="nataj-filter-popover"
                >
                  <div className="nataj-popover-header">
                    <span className="nataj-popover-title">تحديد نطاق السعر</span>
                    <button
                      type="button"
                      aria-label="إغلاق"
                      className="nataj-modal-close-btn"
                      onClick={() => setPriceOpen(false)}
                    >
                      <CloseIcon size={16} />
                    </button>
                  </div>

                  <div className="nataj-popover-step">
                    <span className="nataj-popover-step-label">
                      1. اختر العملة أولًا
                    </span>
                    <div className="nataj-v05-locked-group">
                      {(['SAR', 'YER'] as const).map((curr) => (
                        <button
                          key={curr}
                          type="button"
                          className={`nataj-choice-chip${draftCurrency === curr ? ' is-selected' : ''}`}
                          onClick={() => {
                            setDraftCurrency(curr);
                            setPriceError(null);
                          }}
                        >
                          {curr === 'SAR' ? 'ريال سعودي SAR' : 'ريال يمني YER'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="nataj-popover-step nataj-popover-divider-top">
                    <span className="nataj-popover-step-label">
                      2. أدخل النطاق {draftCurrency ? `(${draftCurrency})` : ''}
                    </span>
                    <div className="nataj-v05-locked-group">
                      <label className="nataj-field-mini">
                        <span>من</span>
                        <input
                          type="number"
                          min="0"
                          disabled={!draftCurrency}
                          placeholder="0"
                          value={draftMinPrice}
                          onChange={(event) => setDraftMinPrice(event.target.value)}
                        />
                      </label>
                      <label className="nataj-field-mini">
                        <span>إلى</span>
                        <input
                          type="number"
                          min="0"
                          disabled={!draftCurrency}
                          placeholder="5000"
                          value={draftMaxPrice}
                          onChange={(event) => setDraftMaxPrice(event.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  {priceError ? (
                    <p role="alert" className="nataj-inline-error">
                      {priceError}
                    </p>
                  ) : null}

                  <div className="nataj-popover-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleApplyPrice}
                    >
                      تطبيق
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleResetPrice}
                    >
                      مسح
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="nataj-geo-indicator-pill">
            <PinIcon size={18} />
            <span>مرتب حسب الأقرب لمحافظتك</span>
          </div>
        </section>

        {imageValidationError ? (
          <div role="alert" className="nataj-inline-alert-error">
            {imageValidationError}
          </div>
        ) : null}

        {activeImageFile ? (
          <section aria-label="نتائج البحث بالصورة" className="nataj-image-search-section">
            <div className="nataj-image-search-banner">
              <div className="nataj-image-search-preview-wrap">
                {imagePreviewUrl ? (
                  <img
                    src={imagePreviewUrl}
                    alt={activeImageFile.name}
                    className="nataj-image-search-thumb"
                  />
                ) : null}
                <div>
                  <h1 className="nataj-subpage-h1">نتائج البحث بالصورة</h1>
                  <p className="nataj-subpage-subtitle">
                    الصورة المختارة: {activeImageFile.name}
                  </p>
                </div>
              </div>

              <div className="nataj-image-search-controls">
                <label className="nataj-threshold-label">
                  <span>حد التطابق (0–1):</span>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    placeholder="تلقائي"
                    value={scoreThreshold}
                    onChange={(event) => setScoreThreshold(event.target.value)}
                  />
                </label>

                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => cameraInputRef.current?.click()}
                >
                  استبدال الصورة
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setActiveImageFile(null);
                    setImagePreviewUrl(null);
                    setImageValidationError(null);
                    imageSearchMutation.reset();
                  }}
                >
                  إلغاء البحث بالصورة
                </button>
              </div>
            </div>

            {imageSearchMutation.isPending ? (
              <LoadingState label="جاري تحليل الصورة والبحث عن منتجات مشابهة..." />
            ) : imageSearchMutation.isError ? (
              <ErrorState
                message={
                  extractSubmissionError(
                    imageSearchMutation.error,
                    'تعذر تنفيذ البحث بالصورة حاليًا.',
                  ).message
                }
                onRetry={() => {
                  const thresholdVal = scoreThreshold.trim()
                    ? Number(scoreThreshold.trim())
                    : null;
                  imageSearchMutation.mutate({
                    file: activeImageFile,
                    threshold: thresholdVal,
                  });
                }}
              />
            ) : (imageSearchMutation.data?.results.length ?? 0) === 0 ? (
              <EmptyState
                title="لم يتم العثور على منتجات متشابهة"
                description="جرّبي صورة أوضح للمنتج أو ابحثي بالكلمات المفتاحية."
              />
            ) : (
              <div className="nataj-product-grid-4">
                {(imageSearchMutation.data?.results ?? []).map((item) => (
                  <ProductCard
                    key={item.id}
                    product={item}
                    similarityScore={item.similarity_score}
                    isFavorited={guestFavIds.includes(item.id)}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <section aria-label="نتائج البحث النصي" className="nataj-geo-results-stack">
            <h1 className="visually-hidden">نتائج البحث عن المنتجات</h1>

            {submittedQuery ? (
              <p className="nataj-search-query-pill">
                نتائج البحث عن: «{submittedQuery}»
              </p>
            ) : null}

            {textSearchQuery.isPending ? (
              <LoadingState label="جاري البحث في المنتجات..." />
            ) : textSearchQuery.isError ? (
              <ErrorState
                message="تعذر تحميل نتائج البحث حاليًا."
                onRetry={() => void textSearchQuery.refetch()}
              />
            ) : groupedResults.total === 0 ? (
              <EmptyState
                title="لا توجد منتجات مطابقة"
                description="جرّب تعديل كلمات البحث أو تغيير المحافظة أو نطاق السعر لعرض المزيد من النتائج."
              />
            ) : (
              <>
                {groupedResults.myDistrictItems.length > 0 ? (
                  <div className="nataj-geo-section">
                    <div className="nataj-section-divider-heading">
                      <PinIcon size={20} />
                      <h2>مديرية {profile?.districtName}</h2>
                      <div className="nataj-divider-line" />
                    </div>
                    <div className="nataj-product-grid-4">
                      {groupedResults.myDistrictItems.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          isFavorited={guestFavIds.includes(product.id)}
                          onToggleFavorite={handleToggleFavorite}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {groupedResults.myGovItems.length > 0 ? (
                  <div className="nataj-geo-section">
                    <div className="nataj-section-divider-heading">
                      <PinIcon size={20} />
                      <h2>محافظة {profile?.governorateName}</h2>
                      <div className="nataj-divider-line" />
                    </div>
                    <div className="nataj-product-grid-4">
                      {groupedResults.myGovItems.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          isFavorited={guestFavIds.includes(product.id)}
                          onToggleFavorite={handleToggleFavorite}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {groupedResults.otherGovGroups.length > 0 &&
                (groupedResults.myDistrictItems.length > 0 ||
                  groupedResults.myGovItems.length > 0) ? (
                  <div className="nataj-other-gov-divider">
                    <div className="nataj-other-gov-divider-line" />
                    <span className="nataj-other-gov-label">
                      نتائج من محافظات أخرى
                    </span>
                    <div className="nataj-other-gov-divider-line" />
                  </div>
                ) : null}

                {groupedResults.otherGovGroups.map(([govName, list]) => (
                  <div key={govName} className="nataj-geo-section">
                    <div className="nataj-section-divider-heading">
                      <PinIcon size={20} />
                      <h2>محافظة {govName}</h2>
                      <div className="nataj-divider-line" />
                    </div>
                    <div className="nataj-product-grid-4">
                      {list.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          isFavorited={guestFavIds.includes(product.id)}
                          onToggleFavorite={handleToggleFavorite}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
