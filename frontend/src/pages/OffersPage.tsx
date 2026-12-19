import {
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
  PercentBadgeIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFilterPopover } from '../components/LocationFilterPopover';
import { ProductCard } from '../components/ProductCard';
import { listCategories } from '../services/catalogService';
import { listPublicOffers } from '../services/promotionsService';
import type { Product } from '../types/catalog';
import type { Currency } from '../types/common';
import type { Offer } from '../types/promotions';
import './catalogPages.css';
import './promotionsPages.css';

function toProductFromOffer(offer: Offer): Product {
  if (offer.product) {
    return offer.product;
  }
  return {
    id: offer.product_id,
    store_id: offer.store_id ?? 0,
    store_name: offer.store_name ?? 'متجر في نتاج',
    store_governorate_id: 0,
    store_governorate_name: '',
    store_district_id: 0,
    store_district_name: '',
    category_id: 0,
    category_name: '',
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
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(
    undefined,
  );
  const [selectedCurrency, setSelectedCurrency] = useState<Currency | undefined>(
    undefined,
  );
  const [locFilter, setLocFilter] = useState<{
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }>({});
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', 'public'],
    queryFn: () => listCategories({ is_active: true }),
    staleTime: 5 * 60 * 1000,
  });

  const offersQuery = useQuery({
    queryKey: [
      'promotions',
      'public-offers',
      selectedCategoryId ?? null,
      locFilter.governorateId ?? null,
      locFilter.districtId ?? null,
      selectedCurrency ?? null,
      appliedSearch,
    ],
    queryFn: () =>
      listPublicOffers({
        category_id: selectedCategoryId,
        governorate_id: locFilter.governorateId,
        district_id: locFilter.districtId,
        currency: selectedCurrency,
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
    setSelectedCategoryId(undefined);
    setSelectedCurrency(undefined);
    setLocFilter({});
  }

  const offers = offersQuery.data?.results ?? [];
  const categories = categoriesQuery.data?.results ?? [];
  const hasFilters = Boolean(
    appliedSearch ||
      selectedCategoryId ||
      selectedCurrency ||
      locFilter.governorateId,
  );

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <div className="nataj-subpage-container">
        <section className="nataj-offers-hero-banner" aria-label="العروض والتخفيضات">
          <div className="nataj-offers-hero-copy">
            <h1>العروض والتخفيضات الخاصة</h1>
            <p>
              اكتشف أحدث العروض والخصومات من الأسر المنتجة في جميع المحافظات.
            </p>
          </div>
          <span className="nataj-offers-hero-pill">
            <PercentBadgeIcon size={20} />
            <span>عروض محدودة المدة</span>
          </span>
        </section>

        <section
          aria-label="البحث وتصفية العروض"
          className="nataj-top-search-row"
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
              aria-label="ابحث عن عرض أو منتج"
              placeholder="ابحث عن منتج مخفّض..."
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
              <CameraIcon size={22} />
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

          <LocationFilterPopover
            governorateId={locFilter.governorateId}
            governorateName={locFilter.governorateName}
            districtId={locFilter.districtId}
            districtName={locFilter.districtName}
            onChange={setLocFilter}
          />
        </section>

        <div className="nataj-filter-controls-row">
          <div className="nataj-mode-pills" role="group" aria-label="العملة">
            <button
              type="button"
              className={`nataj-choice-chip${selectedCurrency === undefined ? ' is-selected' : ''}`}
              onClick={() => setSelectedCurrency(undefined)}
            >
              جميع العملات
            </button>
            <button
              type="button"
              className={`nataj-choice-chip${selectedCurrency === 'YER' ? ' is-selected' : ''}`}
              onClick={() => setSelectedCurrency('YER')}
            >
              ريال يمني YER
            </button>
            <button
              type="button"
              className={`nataj-choice-chip${selectedCurrency === 'SAR' ? ' is-selected' : ''}`}
              onClick={() => setSelectedCurrency('SAR')}
            >
              ريال سعودي SAR
            </button>
          </div>
        </div>

        <nav aria-label="تصنيفات العروض" className="nataj-category-strip">
          <button
            type="button"
            className={`nataj-category-pill${selectedCategoryId === undefined ? ' is-active' : ''}`}
            onClick={() => setSelectedCategoryId(undefined)}
          >
            الكل
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`nataj-category-pill${selectedCategoryId === cat.id ? ' is-active' : ''}`}
              onClick={() => setSelectedCategoryId(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </nav>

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
