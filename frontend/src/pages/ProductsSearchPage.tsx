import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useFavorites } from '../app/useFavorites';
import { CameraIcon, SearchIcon } from '../components/AppIcons';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFilterPopover } from '../components/LocationFilterPopover';
import { ProductCard } from '../components/ProductCard';
import { SmartSearchAutocomplete } from '../components/SmartSearchAutocomplete';
import { listCategories, listPublicProducts } from '../services/catalogService';
import type { Product } from '../types/catalog';
import './catalogPages.css';

export function ProductsSearchPage() {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(
    undefined,
  );
  const [locFilter, setLocFilter] = useState<{
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }>({});
  const { isFavorited, toggleFavorite } = useFavorites();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', 'public'],
    queryFn: () => listCategories({ is_active: true }),
    staleTime: 5 * 60 * 1000,
  });

  const productsQuery = useQuery({
    queryKey: [
      'catalog',
      'public-products',
      selectedCategoryId ?? null,
      locFilter.governorateId ?? null,
      locFilter.districtId ?? null,
      appliedSearch,
    ],
    queryFn: () =>
      listPublicProducts({
        category_id: selectedCategoryId,
        governorate_id: locFilter.governorateId,
        district_id: locFilter.districtId,
        search: appliedSearch || undefined,
      }),
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = searchInput.trim();
    if (!cleaned) {
      setAppliedSearch('');
      return;
    }
    navigate(`/search?q=${encodeURIComponent(cleaned)}`);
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

  function handleToggleFavorite(product: Product) {
    void toggleFavorite(product);
  }

  function resetAllFilters() {
    setSearchInput('');
    setAppliedSearch('');
    setSelectedCategoryId(undefined);
    setLocFilter({});
  }

  const products = productsQuery.data?.results ?? [];
  const totalCount = productsQuery.data?.count ?? products.length;
  const categories = categoriesQuery.data?.results ?? [];
  const selectedCategoryName = categories.find(
    (c) => c.id === selectedCategoryId,
  )?.name;

  const hasFilters = Boolean(
    appliedSearch || selectedCategoryId || locFilter.governorateId,
  );

  const headingParts = ['جميع المنتجات'];
  if (locFilter.governorateName) {
    headingParts.push(
      locFilter.districtName
        ? `في ${locFilter.governorateName} - ${locFilter.districtName}`
        : `في ${locFilter.governorateName}`,
    );
  }
  if (selectedCategoryName) {
    headingParts.push(`• ${selectedCategoryName}`);
  }

  return (
    <div className="nataj-subpage-shell nataj-discover-shell">
      <BotanicalCornerDecor />

      <div className="nataj-subpage-container">
        <section
          aria-label="البحث وتصفية الموقع"
          className="nataj-top-search-row"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="nataj-pill-search-bar"
            style={{ position: 'relative' }}
          >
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
              value={searchInput}
              onFocus={() => setAcOpen(true)}
              onBlur={() => window.setTimeout(() => setAcOpen(false), 180)}
              onChange={(event) => {
                setSearchInput(event.target.value);
                setAcOpen(true);
              }}
            />

            <SmartSearchAutocomplete
              query={searchInput}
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

          <LocationFilterPopover
            align="end"
            governorateId={locFilter.governorateId}
            governorateName={locFilter.governorateName}
            districtId={locFilter.districtId}
            districtName={locFilter.districtName}
            onChange={setLocFilter}
          />
        </section>

        <nav
          aria-label="تصنيفات المنتجات"
          className="nataj-category-strip"
        >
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
          <h1>
            {headingParts.join(' ')} ({totalCount})
          </h1>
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

        {productsQuery.isPending ? (
          <LoadingState label="جاري تحميل المنتجات..." />
        ) : productsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة المنتجات."
            onRetry={() => void productsQuery.refetch()}
          />
        ) : products.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="لا توجد منتجات مطابقة لخيارات البحث الحالية"
              description="يمكنك إعادة ضبط الفلاتر لاستعراض جميع المنتجات المتوفرة."
            />
            {hasFilters ? (
              <div className="nataj-empty-action-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={resetAllFilters}
                >
                  عرض جميع المنتجات
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <section aria-label="شبكة المنتجات" className="nataj-product-grid-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorited={isFavorited(product.id)}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
