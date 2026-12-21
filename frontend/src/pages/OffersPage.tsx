import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useFavorites } from '../app/useFavorites';
import {
  CameraIcon,
  ChevronDownIcon,
  DiscoverGridIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { ProductCard } from '../components/ProductCard';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';
import { listPublicOffers } from '../services/promotionsService';
import type { Product } from '../types/catalog';
import type { Offer } from '../types/promotions';
import './catalogPages.css';
import './promotionsPages.css';

function LayersFilterIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4L3.5 8.5L12 13L20.5 8.5L12 4Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M3.5 12.5L12 17L20.5 12.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.5 16.5L12 21L20.5 16.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function OffersHeroDecorations() {
  return (
    <>
      {/* Wavy pink & soft cream background layers */}
      <svg
        className="nataj-offers-hero-waves"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="offersPinkBase" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fdf6f2" />
            <stop offset="50%" stopColor="#fae2dc" />
            <stop offset="100%" stopColor="#f5cbc2" />
          </linearGradient>
        </defs>
        <rect width="1200" height="220" fill="url(#offersPinkBase)" />
        <path
          d="M0 155 C200 65 420 205 680 95 C900 5 1060 120 1200 60 L1200 220 L0 220 Z"
          fill="#ffffff"
          fillOpacity="0.62"
        />
        <path
          d="M0 45 C240 130 470 5 745 88 C955 150 1090 48 1200 96 L1200 0 L0 0 Z"
          fill="#f4c3ba"
          fillOpacity="0.52"
        />
        <path
          d="M0 192 C310 115 595 218 910 142 C1050 108 1140 142 1200 125 L1200 220 L0 220 Z"
          fill="#f3beb4"
          fillOpacity="0.6"
        />
      </svg>

      {/* Olive branches on bottom-right edge */}
      <svg
        className="nataj-offers-hero-leaves is-right"
        viewBox="0 0 190 175"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M178 175 C154 128 122 86 78 44"
          stroke="#7f936d"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path d="M150 134 C122 132 106 112 114 96 C140 100 154 116 150 134 Z" fill="#92a780" fillOpacity="0.88" />
        <path d="M158 140 C184 124 188 100 172 90 C154 102 152 122 158 140 Z" fill="#a7ba96" fillOpacity="0.86" />
        <path d="M124 98 C96 96 80 76 88 60 C114 64 128 80 124 98 Z" fill="#899e77" fillOpacity="0.9" />
        <path d="M132 104 C156 88 160 66 144 56 C126 68 124 88 132 104 Z" fill="#a3b792" fillOpacity="0.85" />
        <path d="M98 66 C74 62 60 44 68 30 C92 34 104 50 98 66 Z" fill="#96ab84" fillOpacity="0.9" />
        <path d="M104 70 C124 54 126 34 112 26 C96 36 96 54 104 70 Z" fill="#b0c39e" fillOpacity="0.85" />
        <path d="M174 175 C166 152 154 134 136 116" stroke="#8ea27c" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M142 152 C116 158 98 146 100 130 C124 126 138 138 142 152 Z" fill="#a3b792" fillOpacity="0.78" />
      </svg>

      {/* Olive branch on bottom-left edge */}
      <svg
        className="nataj-offers-hero-leaves is-left"
        viewBox="0 0 150 140"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M12 140 C34 104 62 72 102 40"
          stroke="#7f936d"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M34 112 C58 112 72 96 66 82 C44 86 30 98 34 112 Z" fill="#92a780" fillOpacity="0.85" />
        <path d="M26 114 C6 100 4 80 18 72 C34 82 34 98 26 114 Z" fill="#a9bc98" fillOpacity="0.84" />
        <path d="M62 82 C86 82 98 66 92 52 C70 56 58 68 62 82 Z" fill="#899e77" fillOpacity="0.88" />
        <path d="M54 84 C36 72 34 54 48 46 C62 56 62 70 54 84 Z" fill="#a3b792" fillOpacity="0.82" />
        <path d="M88 54 C108 52 118 38 110 26 C92 30 82 42 88 54 Z" fill="#9cb089" fillOpacity="0.85" />
      </svg>

      {/* Red % price tag illustration on the left side */}
      <svg
        className="nataj-offers-price-tag"
        viewBox="0 0 210 150"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="redTagGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2433b" />
            <stop offset="100%" stopColor="#c4241e" />
          </linearGradient>
        </defs>
        <ellipse cx="102" cy="134" rx="44" ry="8" fill="#8e2824" fillOpacity="0.14" />
        {/* Twine loop */}
        <path
          d="M72 44 C48 34 30 48 32 66 C34 82 54 86 68 70"
          stroke="#c8a88c"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M68 42 C54 14 26 6 12 24 C0 38 14 66 42 64 C56 62 64 54 68 42 Z"
          stroke="#b89477"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Tilted tag body */}
        <g transform="rotate(20 104 78)">
          <rect x="66" y="28" width="76" height="98" rx="14" fill="url(#redTagGrad)" />
          <rect x="69" y="31" width="70" height="92" rx="11" stroke="#ee6a63" strokeOpacity="0.4" strokeWidth="1.5" />
          <circle cx="84" cy="46" r="6" fill="#faf0ec" stroke="#b0221c" strokeWidth="1.5" />
          {/* % icon */}
          <circle cx="93" cy="70" r="7.5" stroke="#ffffff" strokeWidth="4" />
          <circle cx="115" cy="94" r="7.5" stroke="#ffffff" strokeWidth="4" />
          <path d="M118 65 L90 99" stroke="#ffffff" strokeWidth="4.4" strokeLinecap="round" />
        </g>
        {/* Radiating red accent lines */}
        <path d="M150 44 L166 32" stroke="#b92924" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M158 60 L179 56" stroke="#b92924" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M156 76 L174 84" stroke="#b92924" strokeWidth="3.4" strokeLinecap="round" />
      </svg>
    </>
  );
}

function toProductFromOffer(offer: Offer): Product {
  if (offer.product) {
    return offer.product;
  }
  return {
    id: offer.product_id,
    store_id: offer.store_id ?? 0,
    store_name: offer.store_name ?? 'متجر في نتاج',
    store_governorate_id: offer.store_governorate_id ?? 0,
    store_governorate_name: offer.store_governorate_name ?? '',
    store_district_id: offer.store_district_id ?? 0,
    store_district_name: offer.store_district_name ?? '',
    store_is_verified: Boolean(offer.store_is_verified),
    category_id: offer.category_id ?? 0,
    category_name: offer.category_name ?? '',
    name: offer.product_name ?? 'عرض خاص',
    description: offer.description ?? '',
    price: offer.original_price,
    currency: offer.currency ?? 'YER',
    quantity: offer.remaining_quantity ?? 1,
    availability_status: 'active',
    is_active: true,
    primary_image: offer.product_image ?? null,
    primary_thumbnail: offer.product_image ?? null,
    created_at: offer.created_at,
    updated_at: offer.updated_at,
  };
}

export function OffersPage() {
  const navigate = useNavigate();
  const { isFavorited, toggleFavorite } = useFavorites();
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'gov' | 'dist' | null>(null);
  const [locFilter, setLocFilter] = useState<{
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }>({});
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const filterBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        filterBarRef.current &&
        !filterBarRef.current.contains(event.target as Node)
      ) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  const governoratesQuery = useQuery({
    queryKey: ['locations', 'governorates'],
    queryFn: getGovernorates,
    staleTime: 5 * 60 * 1000,
  });

  const districtsQuery = useQuery({
    queryKey: ['locations', 'districts', locFilter.governorateId],
    queryFn: () => getDistrictsByGovernorate(locFilter.governorateId as number),
    enabled: Boolean(locFilter.governorateId),
    staleTime: 5 * 60 * 1000,
  });

  const offersQuery = useQuery({
    queryKey: [
      'promotions',
      'public-offers',
      locFilter.governorateId ?? null,
      locFilter.districtId ?? null,
      appliedSearch,
    ],
    queryFn: () =>
      listPublicOffers({
        governorate_id: locFilter.governorateId,
        district_id: locFilter.districtId,
        search: appliedSearch || undefined,
      }),
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedSearch(searchInput.trim());
  }

  function handleCameraFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    const previewUrl =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : undefined;
    navigate('/search', { state: { imageFile: file, previewUrl } });
  }

  function resetAllFilters() {
    setSearchInput('');
    setAppliedSearch('');
    setLocFilter({});
    setOpenDropdown(null);
  }

  const offers = offersQuery.data?.results ?? [];
  const hasFilters = Boolean(appliedSearch || locFilter.governorateId);
  const isAllActive = !locFilter.governorateId && !locFilter.districtId;

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <div className="nataj-subpage-container">
        <section className="nataj-offers-hero-banner" aria-label="العروض الخاصة">
          <OffersHeroDecorations />
          <div className="nataj-offers-hero-copy">
            <h1>العروض الخاصة</h1>
            <div className="nataj-offers-hero-subtitle">
              <span className="nataj-offers-subline" aria-hidden="true" />
              <p>فرصتك للتسوق بأفضل الأسعار</p>
              <span className="nataj-offers-subline" aria-hidden="true" />
            </div>
          </div>
        </section>

        <section
          aria-label="البحث في العروض"
          className="nataj-offers-search-row"
        >
          <form onSubmit={handleSearchSubmit} className="nataj-pill-search-bar">
            <button
              type="submit"
              aria-label="بحث في العروض"
              className="nataj-search-submit-circle"
            >
              <SearchIcon size={20} />
            </button>

            <input
              type="search"
              aria-label="ابحث عن عرض"
              placeholder="ابحث عن عرض..."
              className="nataj-pill-search-input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />

            <button
              type="button"
              aria-label="البحث بالصورة"
              title="البحث بالصورة"
              className="nataj-search-camera-btn"
              onClick={() => cameraInputRef.current?.click()}
            >
              <CameraIcon size={25} />
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              aria-label="اختيار صورة للبحث"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              onChange={handleCameraFile}
            />
          </form>
        </section>

        <div
          ref={filterBarRef}
          className="nataj-offers-filter-bar"
          aria-label="تصفية العروض"
        >
          <button
            type="button"
            className={`nataj-offers-filter-pill${isAllActive ? ' is-active' : ''}`}
            onClick={() => {
              setLocFilter({});
              setOpenDropdown(null);
            }}
          >
            <DiscoverGridIcon size={17} />
            <span>الكل</span>
          </button>

          <div className="nataj-offers-dropdown-wrap">
            <button
              type="button"
              aria-expanded={openDropdown === 'gov'}
              aria-haspopup="listbox"
              className={`nataj-offers-filter-pill${locFilter.governorateId ? ' is-active' : ''}`}
              onClick={() =>
                setOpenDropdown((prev) => (prev === 'gov' ? null : 'gov'))
              }
            >
              <LayersFilterIcon size={17} />
              <span>{locFilter.governorateName ?? 'المحافظة'}</span>
              <ChevronDownIcon size={16} />
            </button>

            {openDropdown === 'gov' ? (
              <div
                role="listbox"
                aria-label="اختيار المحافظة"
                className="nataj-offers-dropdown-menu"
              >
                <button
                  type="button"
                  className={`nataj-choice-chip is-vertical${!locFilter.governorateId ? ' is-selected' : ''}`}
                  onClick={() => {
                    setLocFilter({});
                    setOpenDropdown(null);
                  }}
                >
                  جميع المحافظات
                </button>
                {(governoratesQuery.data ?? []).map((gov) => (
                  <button
                    key={gov.id}
                    type="button"
                    className={`nataj-choice-chip is-vertical${locFilter.governorateId === gov.id ? ' is-selected' : ''}`}
                    onClick={() => {
                      setLocFilter({
                        governorateId: gov.id,
                        governorateName: gov.name,
                      });
                      setOpenDropdown(null);
                    }}
                  >
                    {gov.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="nataj-offers-dropdown-wrap">
            <button
              type="button"
              aria-expanded={openDropdown === 'dist'}
              aria-haspopup="listbox"
              className={`nataj-offers-filter-pill${locFilter.districtId ? ' is-active' : ''}`}
              onClick={() =>
                setOpenDropdown((prev) => (prev === 'dist' ? null : 'dist'))
              }
            >
              <span>{locFilter.districtName ?? 'المديرية'}</span>
              <ChevronDownIcon size={16} />
            </button>

            {openDropdown === 'dist' ? (
              <div
                role="listbox"
                aria-label="اختيار المديرية"
                className="nataj-offers-dropdown-menu"
              >
                {!locFilter.governorateId ? (
                  <p className="nataj-offers-dropdown-hint">
                    اختر المحافظة أولاً لعرض المديريات
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`nataj-choice-chip is-vertical${!locFilter.districtId ? ' is-selected' : ''}`}
                      onClick={() => {
                        setLocFilter({
                          governorateId: locFilter.governorateId,
                          governorateName: locFilter.governorateName,
                        });
                        setOpenDropdown(null);
                      }}
                    >
                      جميع المديريات
                    </button>
                    {(districtsQuery.data ?? []).map((dist) => (
                      <button
                        key={dist.id}
                        type="button"
                        className={`nataj-choice-chip is-vertical${locFilter.districtId === dist.id ? ' is-selected' : ''}`}
                        onClick={() => {
                          setLocFilter({
                            governorateId: locFilter.governorateId,
                            governorateName: locFilter.governorateName,
                            districtId: dist.id,
                            districtName: dist.name,
                          });
                          setOpenDropdown(null);
                        }}
                      >
                        {dist.name}
                      </button>
                    ))}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="nataj-discover-heading-bar">
          <h2>العروض المتاحة ({offers.length})</h2>
          {hasFilters ? (
            <button
              type="button"
              className="nataj-text-link-btn"
              onClick={resetAllFilters}
            >
              إعادة ضبط الفلاتر
            </button>
          ) : null}
        </div>

        {offersQuery.isPending ? (
          <LoadingState label="جاري تحميل العروض الحالية..." />
        ) : offersQuery.isError ? (
          <ErrorState
            message="تعذر تحميل العروض حاليًا."
            onRetry={() => void offersQuery.refetch()}
          />
        ) : offers.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="لا توجد عروض متاحة حاليًا"
              description="جرّب تغيير الفلاتر أو العودة لاحقًا لمتابعة أحدث تخفيضات المتاجر."
            />
            {hasFilters ? (
              <div className="nataj-empty-action-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={resetAllFilters}
                >
                  عرض كل العروض
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <section aria-label="شبكة العروض" className="nataj-product-grid-4">
            {offers.map((offer) => {
              const product = toProductFromOffer(offer);
              const endsLabel = `ينتهي ${new Date(offer.ends_at).toLocaleDateString('ar-YE')}`;
              return (
                <ProductCard
                  key={offer.id}
                  product={product}
                  isFavorited={isFavorited(product.id)}
                  onToggleFavorite={(item) => void toggleFavorite(item)}
                  offerBadge={{
                    discountPrice: offer.discount_price,
                    originalPrice: offer.original_price,
                    endsAtLabel: endsLabel,
                    remainingQuantity: offer.remaining_quantity ?? null,
                  }}
                />
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
