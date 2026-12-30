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
import { useFavorites } from '../app/useFavorites';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
} from '../utils/formErrors';
import {
  CameraIcon,
  ChevronDownIcon,
  CloseIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFilterPopover } from '../components/LocationFilterPopover';
import { ProductCard } from '../components/ProductCard';
import { SmartSearchAutocomplete } from '../components/SmartSearchAutocomplete';
import {
  imageSearchSchema,
  productSearchFilterSchema,
} from '../schemas/catalogSchemas';
import {
  searchProducts,
  searchProductsByImage,
} from '../services/catalogService';
import type { ImageSearchResultItem, Product } from '../types/catalog';
import type { Currency } from '../types/common';
import './catalogPages.css';

const IMAGE_SIMILARITY_THRESHOLD = 0.3;

type SearchLocationState = {
  imageFile?: File;
  previewUrl?: string;
} | null;

type CachedImageSearch = {
  fileName: string;
  previewUrl: string | null;
  results: ImageSearchResultItem[];
};

let lastImageSearchCache: CachedImageSearch | null = null;

function parsePositiveIntParam(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseCurrencyParam(raw: string | null): Currency | undefined {
  if (raw === 'SAR' || raw === 'YER') return raw;
  return undefined;
}

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const stateData = (location.state as SearchLocationState) ?? null;

  const submittedQuery = (
    searchParams.get('q') ??
    searchParams.get('search') ??
    ''
  ).trim();

  const locFilter = useMemo(
    () => ({
      governorateId: parsePositiveIntParam(searchParams.get('governorate_id')),
      governorateName: searchParams.get('governorate_name') || undefined,
      districtId: parsePositiveIntParam(searchParams.get('district_id')),
      districtName: searchParams.get('district_name') || undefined,
    }),
    [searchParams],
  );

  const appliedPrice = useMemo(
    () => ({
      currency: parseCurrencyParam(searchParams.get('currency')),
      minPrice: searchParams.get('min_price') || undefined,
      maxPrice: searchParams.get('max_price') || undefined,
    }),
    [searchParams],
  );

  const isUrlImageMode = searchParams.get('mode') === 'image';

  const [queryInputState, setQueryInputState] = useState<{
    syncedWith: string;
    value: string;
  }>({ syncedWith: submittedQuery, value: submittedQuery });
  const queryInput =
    queryInputState.syncedWith === submittedQuery
      ? queryInputState.value
      : submittedQuery;

  const [priceOpen, setPriceOpen] = useState(false);
  const [acOpen, setAcOpen] = useState(false);
  const [draftCurrency, setDraftCurrency] = useState<Currency | ''>(
    appliedPrice.currency ?? '',
  );
  const [draftMinPrice, setDraftMinPrice] = useState(
    appliedPrice.minPrice ?? '',
  );
  const [draftMaxPrice, setDraftMaxPrice] = useState(
    appliedPrice.maxPrice ?? '',
  );
  const [priceError, setPriceError] = useState<string | null>(null);

  const { isFavorited, toggleFavorite } = useFavorites();

  const initialImageValidation = stateData?.imageFile
    ? imageSearchSchema.safeParse({ image: stateData.imageFile })
    : null;

  const [activeImageFile, setActiveImageFile] = useState<File | null>(
    stateData?.imageFile ?? null,
  );
  const [cachedImageSession, setCachedImageSession] =
    useState<CachedImageSearch | null>(() =>
      isUrlImageMode && !stateData?.imageFile ? lastImageSearchCache : null,
    );
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(
    stateData?.previewUrl ??
      (isUrlImageMode ? lastImageSearchCache?.previewUrl ?? null : null),
  );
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

  function updateSearchParams(updates: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value.trim()) {
        next.set(key, value.trim());
      } else {
        next.delete(key);
      }
    }
    next.delete('search');
    setSearchParams(next);
  }

  const imageSearchMutation = useMutation({
    mutationFn: (vars: { file: File }) =>
      searchProductsByImage({
        image: vars.file,
        score_threshold: IMAGE_SIMILARITY_THRESHOLD,
      }),
    onSuccess: (data, vars) => {
      const nextCache: CachedImageSearch = {
        fileName: vars.file.name,
        previewUrl: imagePreviewUrl,
        results: data.results,
      };
      lastImageSearchCache = nextCache;
      setCachedImageSession(nextCache);
    },
  });

  useEffect(() => {
    if (
      stateData?.imageFile &&
      !autoTriggeredRef.current &&
      initialImageValidation?.success
    ) {
      autoTriggeredRef.current = true;
      updateSearchParams({ mode: 'image' });
      imageSearchMutation.mutate({ file: stateData.imageFile });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateData, initialImageValidation?.success]);

  const isImageMode = Boolean(
    activeImageFile || (isUrlImageMode && cachedImageSession),
  );
  const hasActiveTextSearch = Boolean(
    submittedQuery || locFilter.governorateId || appliedPrice.currency,
  );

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
    enabled: !isImageMode && hasActiveTextSearch,
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = queryInput.trim();
    setActiveImageFile(null);
    setCachedImageSession(null);
    setImagePreviewUrl(null);
    setImageValidationError(null);
    updateSearchParams({
      q: cleaned || undefined,
      mode: undefined,
    });
  }

  function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const parsed = imageSearchSchema.safeParse({
      image: file,
    });

    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setImageValidationError(errors.image ?? 'تعذر قبول الصورة المختارة.');
      return;
    }

    setImageValidationError(null);
    setActiveImageFile(file);
    setCachedImageSession(null);
    const preview =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : null;
    setImagePreviewUrl(preview);
    updateSearchParams({ mode: 'image' });
    imageSearchMutation.mutate({ file });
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

    updateSearchParams({
      currency: draftCurrency || undefined,
      min_price: draftMinPrice.trim() || undefined,
      max_price: draftMaxPrice.trim() || undefined,
    });
    setPriceOpen(false);
  }

  function handleResetPrice() {
    setDraftCurrency('');
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setPriceError(null);
    updateSearchParams({
      currency: undefined,
      min_price: undefined,
      max_price: undefined,
    });
    setPriceOpen(false);
  }

  function handleToggleFavorite(product: Product) {
    void toggleFavorite(product);
  }

  // تصفية نتائج البحث بالصورة (نسبة تشابه فوق 30% + فلاتر الموقع والسعر إن اختارها المستخدم)
  const filteredImageResults = useMemo(() => {
    const rawResults =
      imageSearchMutation.data?.results ?? cachedImageSession?.results ?? [];

    return rawResults.filter((item) => {
      if (
        typeof item.similarity_score === 'number' &&
        item.similarity_score <= IMAGE_SIMILARITY_THRESHOLD
      ) {
        return false;
      }
      if (
        locFilter.governorateId &&
        item.store_governorate_id !== locFilter.governorateId
      ) {
        return false;
      }
      if (
        locFilter.districtId &&
        item.store_district_id !== locFilter.districtId
      ) {
        return false;
      }
      if (appliedPrice.currency && item.currency !== appliedPrice.currency) {
        return false;
      }
      const priceNum = Number(item.price);
      if (appliedPrice.minPrice && Number.isFinite(priceNum)) {
        if (priceNum < Number(appliedPrice.minPrice)) return false;
      }
      if (appliedPrice.maxPrice && Number.isFinite(priceNum)) {
        if (priceNum > Number(appliedPrice.maxPrice)) return false;
      }
      return true;
    });
  }, [
    imageSearchMutation.data?.results,
    cachedImageSession?.results,
    locFilter.governorateId,
    locFilter.districtId,
    appliedPrice.currency,
    appliedPrice.minPrice,
    appliedPrice.maxPrice,
  ]);

  const textResults = textSearchQuery.data?.results ?? [];
  const activeImageName =
    activeImageFile?.name ?? cachedImageSession?.fileName ?? 'الصورة المختارة';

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
              placeholder="ابحث عن منتج أو متجر..."
              className="nataj-pill-search-input"
              value={queryInput}
              onFocus={() => setAcOpen(true)}
              onBlur={() => window.setTimeout(() => setAcOpen(false), 180)}
              onChange={(event) => {
                setQueryInputState({
                  syncedWith: submittedQuery,
                  value: event.target.value,
                });
                setAcOpen(true);
              }}
            />

            <SmartSearchAutocomplete
              query={queryInput}
              open={acOpen}
              onClose={() => setAcOpen(false)}
            />

            <button
              type="button"
              aria-label="البحث بالصورة"
              title="البحث بالصورة"
              className="nataj-search-camera-btn"
              onClick={() => cameraInputRef.current?.click()}
            >
              <CameraIcon size={26} />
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

          <BackButton to="/" />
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
                updateSearchParams({
                  governorate_id: next.governorateId
                    ? String(next.governorateId)
                    : undefined,
                  governorate_name: next.governorateName,
                  district_id: next.districtId
                    ? String(next.districtId)
                    : undefined,
                  district_name: next.districtName,
                });
              }}
            />

            <div className="nataj-filter-wrap">
              <button
                type="button"
                aria-expanded={priceOpen}
                aria-haspopup="dialog"
                className={`nataj-filter-pill-btn${appliedPrice.currency ? ' is-active' : ''}`}
                onClick={() => {
                  setPriceOpen((prev) => {
                    if (!prev) {
                      setDraftCurrency(appliedPrice.currency ?? '');
                      setDraftMinPrice(appliedPrice.minPrice ?? '');
                      setDraftMaxPrice(appliedPrice.maxPrice ?? '');
                      setPriceError(null);
                    }
                    return !prev;
                  });
                }}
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
        </section>

        {imageValidationError ? (
          <div role="alert" className="nataj-inline-alert-error">
            {imageValidationError}
          </div>
        ) : null}

        {isImageMode ? (
          <section
            aria-label="نتائج البحث بالصورة"
            className="nataj-image-search-section"
          >
            <h1 className="visually-hidden">نتائج البحث بالصورة</h1>

            {imagePreviewUrl ? (
              <div className="nataj-image-search-only-preview">
                <img
                  src={imagePreviewUrl}
                  alt={activeImageName}
                  className="nataj-image-search-thumb-lg"
                />
              </div>
            ) : null}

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
                  if (activeImageFile) {
                    imageSearchMutation.mutate({ file: activeImageFile });
                  }
                }}
              />
            ) : filteredImageResults.length === 0 ? (
              <EmptyState
                title="لم يتم العثور على منتجات مشابهة"
                description="جرّبي صورة أوضح للمنتج أو عدّلي فلاتر الموقع والسعر."
              />
            ) : (
              <div className="nataj-product-grid-4">
                {filteredImageResults.map((item) => (
                  <ProductCard
                    key={item.id}
                    product={item}
                    similarityScore={item.similarity_score}
                    isFavorited={isFavorited(item.id)}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <section
            aria-label="نتائج البحث النصي"
            className="nataj-geo-results-stack"
          >
            <h1 className="visually-hidden">نتائج البحث عن المنتجات</h1>

            {submittedQuery ? (
              <p className="nataj-search-query-pill">
                نتائج البحث عن: «{submittedQuery}»
              </p>
            ) : null}

            {!hasActiveTextSearch ? (
              <EmptyState
                title="ابحث عن المنتجات"
                description="اكتب اسم المنتج في شريط البحث بالأعلى أو اختر صورة للبحث عن منتجات مشابهة."
              />
            ) : textSearchQuery.isPending ? (
              <LoadingState label="جاري البحث في المنتجات..." />
            ) : textSearchQuery.isError ? (
              <ErrorState
                message="تعذر تحميل نتائج البحث حاليًا."
                onRetry={() => void textSearchQuery.refetch()}
              />
            ) : textResults.length === 0 ? (
              <EmptyState
                title="لا توجد منتجات مطابقة"
                description="جرّب تعديل كلمات البحث أو تغيير المحافظة أو نطاق السعر لعرض المزيد من النتائج."
              />
            ) : (
              <div className="nataj-product-grid-4">
                {textResults.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isFavorited={isFavorited(product.id)}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
