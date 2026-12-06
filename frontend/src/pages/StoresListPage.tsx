import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LammaLogo, PinIcon, SearchIcon, StoreIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getGovernorates } from '../services/locationsService';
import { listStores } from '../services/storesService';
import type { StoreStatus } from '../types/stores';

const STATUS_LABELS: Record<StoreStatus, string> = {
  approved: 'معتمد',
  pending: 'قيد المراجعة',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export function StoresListPage() {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSearch = searchParams.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [appliedSearch, setAppliedSearch] = useState(initialSearch);
  const [selectedGovernorateId, setSelectedGovernorateId] = useState<number>(0);
  const [page, setPage] = useState(1);

  const governoratesQuery = useQuery({
    queryKey: ['locations', 'governorates'],
    queryFn: getGovernorates,
  });

  const storesQuery = useQuery({
    queryKey: [
      'stores',
      'list',
      {
        page,
        search: appliedSearch,
        governorate_id: selectedGovernorateId,
      },
    ],
    queryFn: () =>
      listStores({
        page,
        search: appliedSearch || undefined,
        governorate_id: selectedGovernorateId > 0 ? selectedGovernorateId : undefined,
      }),
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedSearch(trimmed);
    setPage(1);

    if (trimmed) {
      setSearchParams({ search: trimmed });
    } else {
      setSearchParams({});
    }
  }

  function handleSelectGovernorate(governorateId: number) {
    setSelectedGovernorateId(governorateId);
    setPage(1);
  }

  const governorates = governoratesQuery.data ?? [];
  const paginated = storesQuery.data;
  const stores = paginated?.results ?? [];

  return (
    <section className="stores-shell">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <LammaLogo compact showTagline={false} />
          <h1 style={{ margin: '0.35rem 0 0', color: 'var(--accent-primary-dark)' }}>
            تصفح المتاجر
          </h1>
        </div>

        {isAuthenticated ? (
          <Link to="/stores/new" className="btn-secondary">
            <StoreIcon size={17} />
            <span>إنشاء متجر جديد</span>
          </Link>
        ) : null}
      </div>

      <form
        className="home-search-pill"
        style={{ margin: 0, maxWidth: '100%' }}
        onSubmit={handleSearchSubmit}
      >
        <input
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="ابحث عن متجر..."
          aria-label="ابحث عن متجر"
        />
        <button
          type="submit"
          className="home-search-submit"
          aria-label="بحث عن متجر"
        >
          <SearchIcon size={18} />
        </button>
      </form>

      <div className="filter-chips" aria-label="تصفية حسب المحافظة">
        <button
          type="button"
          className={`chip-btn${selectedGovernorateId === 0 ? ' active' : ''}`}
          onClick={() => handleSelectGovernorate(0)}
        >
          الكل
        </button>
        {governorates.map((gov) => (
          <button
            key={gov.id}
            type="button"
            className={`chip-btn${selectedGovernorateId === gov.id ? ' active' : ''}`}
            onClick={() => handleSelectGovernorate(gov.id)}
          >
            {gov.name}
          </button>
        ))}
      </div>

      {storesQuery.isLoading ? (
        <LoadingState label="جارٍ تحميل المتاجر..." />
      ) : storesQuery.isError ? (
        <ErrorState
          message="تعذر تحميل قائمة المتاجر."
          onRetry={() => {
            void storesQuery.refetch();
          }}
        />
      ) : stores.length === 0 ? (
        <EmptyState
          title="لا توجد متاجر مطابقة"
          description="جرّب تعديل عبارة البحث أو اختيار محافظة أخرى."
        />
      ) : (
        <>
          <div className="stores-grid">
            {stores.map((store) => (
              <article key={store.id} className="store-card">
                <div className="store-card-main">
                  <div className="store-avatar" aria-hidden="true">
                    {store.logo ? (
                      <img src={store.logo} alt={store.name} />
                    ) : (
                      store.name.trim().charAt(0) || 'م'
                    )}
                  </div>

                  <div className="store-meta">
                    <h2>{store.name}</h2>
                    {store.description ? <p>{store.description}</p> : null}
                    <div style={{ marginTop: '0.45rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className={`status-badge ${store.status}`}>
                        {STATUS_LABELS[store.status]}
                      </span>
                      {store.district_name ? (
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                          <PinIcon size={14} />
                          {store.governorate_name
                            ? `${store.governorate_name} - `
                            : ''}
                          {store.district_name}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <Link to={`/stores/${store.id}`} className="btn-secondary">
                  عرض المتجر
                </Link>
              </article>
            ))}
          </div>

          {paginated && (paginated.previous || paginated.next) ? (
            <div className="pagination-row">
              <button
                type="button"
                className="btn-secondary"
                disabled={!paginated.previous}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                السابق
              </button>
              <span>صفحة {page}</span>
              <button
                type="button"
                className="btn-secondary"
                disabled={!paginated.next}
                onClick={() => setPage((current) => current + 1)}
              >
                التالي
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}