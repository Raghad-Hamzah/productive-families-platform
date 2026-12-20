import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  ArchiveIcon,
  CheckCircleIcon,
  DiscoverGridIcon,
  PackageIcon,
  PencilIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  archiveProduct,
  formatCurrencyArabic,
  listCategories,
  listMyProducts,
} from '../services/catalogService';
import { getStoreById } from '../services/storesService';
import type { Product, ProductAvailabilityStatus } from '../types/catalog';
import type { Currency } from '../types/common';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';

const STATUS_TABS: Array<{
  key: 'all' | ProductAvailabilityStatus;
  label: string;
}> = [
  { key: 'all', label: 'الكل' },
  { key: 'active', label: 'نشط' },
  { key: 'draft', label: 'مسودة' },
  { key: 'out_of_stock', label: 'نفدت الكمية' },
  { key: 'archived', label: 'مؤرشف' },
];

const STATUS_LABELS: Record<ProductAvailabilityStatus, string> = {
  active: 'نشط',
  draft: 'مسودة',
  out_of_stock: 'نفدت الكمية',
  archived: 'مؤرشف',
};

export function StoreProductsPage() {
  const { storeId } = useParams();
  const activeStoreId = Number(storeId);
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'all' | ProductAvailabilityStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [currencyFilter, setCurrencyFilter] = useState<'' | Currency>('');
  const [searchInput, setSearchInput] = useState('');
  const [archivingProduct, setArchivingProduct] = useState<Product | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', activeStoreId],
    queryFn: () => getStoreById(activeStoreId),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', 'public'],
    queryFn: () => listCategories({ is_active: true }),
    staleTime: 5 * 60 * 1000,
  });

  const productsQuery = useQuery({
    queryKey: [
      'catalog',
      'my-products',
      activeStoreId,
      statusFilter,
      categoryFilter,
      currencyFilter,
      searchInput.trim(),
    ],
    queryFn: () =>
      listMyProducts({
        store_id: activeStoreId,
        availability_status: statusFilter === 'all' ? undefined : statusFilter,
        category_id: categoryFilter ? Number(categoryFilter) : undefined,
        currency: currencyFilter || undefined,
        search: searchInput.trim() || undefined,
      }),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0,
  });

  const archiveMutation = useMutation({
    mutationFn: (productId: number) => archiveProduct(productId),
    onSuccess: async () => {
      setArchivingProduct(null);
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'my-products'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog', 'public-products'] }),
      ]);
    },
    onError: (error) => {
      setArchivingProduct(null);
      setActionError(
        extractSubmissionError(error, 'تعذر أرشفة المنتج.').message,
      );
    },
  });

  const products = productsQuery.data?.results ?? [];
  const categories = categoriesQuery.data?.results ?? [];
  const isStorePending = storeQuery.data?.status === 'pending';

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <div className="nataj-top-search-row nataj-store-products-top-row">
          <div className="nataj-pill-search-bar nataj-store-search-compact">
            <span className="nataj-search-submit-circle" aria-hidden="true">
              <SearchIcon size={20} />
            </span>
            <input
              type="search"
              aria-label="ابحث عن منتج"
              placeholder="ابحث عن منتج..."
              className="nataj-pill-search-input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>

          <Link
            to={`/store/${activeStoreId}/products/new`}
            className="nataj-store-add-cta-btn"
          >
            <span className="nataj-big-plus-mark" aria-hidden="true">+</span>
            <span>إضافة منتج</span>
          </Link>

          <BackButton fallbackTo={`/store/${activeStoreId}`} />
        </div>

        {isStorePending ? (
          <div role="status" className="nataj-pending-store-alert">
            متجرك قيد المراجعة حاليًا؛ المنتجات الجديدة تُحفظ كـ <strong>مسودة</strong> ولن تظهر للزوار حتى يتم اعتماد المتجر وإضافة صورة رئيسية للمنتج.
          </div>
        ) : null}

        {actionError ? (
          <div role="alert" className="nataj-inline-alert-error">
            {actionError}
          </div>
        ) : null}

        <div className="nataj-filters-row">
          <nav
            aria-label="تصفية المنتجات حسب الحالة"
            className="nataj-store-status-tabs"
          >
            {STATUS_TABS.map((tab) => {
              const isSelected = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={isSelected}
                  className={`nataj-status-tab-btn${isSelected ? ' is-active' : ''}`}
                  onClick={() => setStatusFilter(tab.key)}
                >
                  {tab.key === 'all' ? (
                    <DiscoverGridIcon size={18} />
                  ) : tab.key === 'active' ? (
                    <CheckCircleIcon size={18} />
                  ) : tab.key === 'archived' ? (
                    <ArchiveIcon size={18} />
                  ) : (
                    <PackageIcon size={18} />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="nataj-filters-group">
            <select
              aria-label="تصفية حسب التصنيف"
              className="nataj-filter-select-pill"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="">كل التصنيفات</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="تصفية حسب العملة"
              className="nataj-filter-select-pill"
              value={currencyFilter}
              onChange={(event) =>
                setCurrencyFilter(event.target.value as '' | Currency)
              }
            >
              <option value="">كل العملات</option>
              <option value="SAR">SAR</option>
              <option value="YER">YER</option>
            </select>
          </div>
        </div>

        {productsQuery.isPending ? (
          <LoadingState label="جاري تحميل منتجات المتجر..." />
        ) : productsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل منتجات المتجر."
            onRetry={() => void productsQuery.refetch()}
          />
        ) : products.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="لا توجد منتجات في هذا القسم"
              description="يمكنك إضافة منتج جديد لبدء عرضه في متجرك."
            />
            <div className="nataj-empty-action-row">
              <Link
                to={`/store/${activeStoreId}/products/new`}
                className="btn-primary"
              >
                + إضافة منتج
              </Link>
            </div>
          </div>
        ) : (
          <section
            aria-label="قائمة منتجات المتجر"
            className="nataj-product-grid-3"
          >
            {products.map((product) => (
              <article key={product.id} className="nataj-store-prod-card">
                <div className="nataj-store-prod-media">
                  {product.primary_image ? (
                    <img
                      src={product.primary_thumbnail || product.primary_image}
                      alt={product.name}
                    />
                  ) : (
                    <div className="nataj-store-prod-no-img">
                      <PackageIcon size={36} />
                      <span>بلا صورة رئيسية</span>
                    </div>
                  )}

                  <span
                    className={`nataj-store-prod-status status-${product.availability_status}`}
                  >
                    {STATUS_LABELS[product.availability_status]}
                  </span>

                  {!product.primary_image ? (
                    <span className="nataj-missing-img-warning">
                      تنبيه: يلزم صورة رئيسية للظهور العام
                    </span>
                  ) : null}
                </div>

                <div className="nataj-store-prod-body">
                  <h2>{product.name}</h2>
                  <p className="nataj-store-prod-cat">{product.category_name}</p>

                  <div className="nataj-product-price-row">
                    <span>الكمية: {product.quantity}</span>
                    <span className="nataj-product-price">
                      {product.price} {formatCurrencyArabic(product.currency)}
                    </span>
                  </div>

                  <div className="nataj-v05-locked-group">
                    <Link
                      to={`/store/${activeStoreId}/products/${product.id}/edit`}
                      className="btn-primary nataj-card-action-link"
                    >
                      <PencilIcon size={16} />
                      <span>تعديل</span>
                    </Link>

                    <button
                      type="button"
                      disabled={product.availability_status === 'archived'}
                      className="btn-secondary nataj-card-action-link"
                      onClick={() => setArchivingProduct(product)}
                    >
                      <ArchiveIcon size={16} />
                      <span>أرشفة</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        <ActionConfirmModal
          isOpen={Boolean(archivingProduct)}
          title="أرشفة المنتج"
          description={
            archivingProduct
              ? `هل تريد أرشفة المنتج «${archivingProduct.name}» وإخفاءه من العرض العام؟`
              : ''
          }
          confirmLabel="تأكيد الأرشفة"
          danger
          isPending={archiveMutation.isPending}
          onConfirm={() => {
            if (archivingProduct) {
              archiveMutation.mutate(archivingProduct.id);
            }
          }}
          onClose={() => setArchivingProduct(null)}
        />
      </main>
    </div>
  );
}
