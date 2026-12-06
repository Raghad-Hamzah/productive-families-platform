import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PinIcon, StoreIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getStoreById } from '../services/storesService';
import type { StoreStatus } from '../types/stores';

const STATUS_LABELS: Record<StoreStatus, string> = {
  approved: 'متجر معتمد',
  pending: 'قيد المراجعة',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export function StoreDetailsPage() {
  const { storeId } = useParams();
  const parsedId = Number(storeId);
  const isValidId = Number.isInteger(parsedId) && parsedId > 0;
  const [activeTab, setActiveTab] = useState<'products' | 'offers'>('products');

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', parsedId],
    queryFn: () => getStoreById(parsedId),
    enabled: isValidId,
  });

  if (!isValidId) {
    return (
      <ErrorState message="معرّف المتجر المطلوب غير صالح." />
    );
  }

  if (storeQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل بيانات المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل صفحة المتجر."
        onRetry={() => {
          void storeQuery.refetch();
        }}
      />
    );
  }

  const store = storeQuery.data;

  return (
    <section className="stores-shell">
      <div className="store-hero-profile">
        <div className="store-cover-banner">
          {store.cover_image ? (
            <img src={store.cover_image} alt={`غلاف ${store.name}`} />
          ) : null}
        </div>

        <div className="store-profile-body">
          <div className="store-profile-avatar" aria-hidden="true">
            {store.logo ? (
              <img src={store.logo} alt={store.name} />
            ) : (
              store.name.trim().charAt(0) || <StoreIcon size={28} />
            )}
          </div>

          <h1 style={{ margin: '0.25rem 0', color: 'var(--accent-primary-dark)' }}>
            {store.name}
          </h1>

          {store.description ? (
            <p style={{ margin: '0.35rem auto 0.75rem', maxWidth: '560px', color: 'var(--text-muted)' }}>
              {store.description}
            </p>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`status-badge ${store.status}`}>
              {STATUS_LABELS[store.status]}
            </span>

            {store.district_name || store.address ? (
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <PinIcon size={16} />
                {[store.governorate_name, store.district_name, store.address]
                  .filter(Boolean)
                  .join(' — ')}
              </span>
            ) : null}
          </div>

          <div className="tabs-bar" role="tablist" aria-label="أقسام المتجر">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'products'}
              className={`tab-btn${activeTab === 'products' ? ' active' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              المنتجات
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'offers'}
              className={`tab-btn${activeTab === 'offers' ? ' active' : ''}`}
              onClick={() => setActiveTab('offers')}
            >
              العروض
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'products' ? (
        <EmptyState
          title="قسم المنتجات قريبًا"
          description="ستظهر منتجات المتجر هنا بعد إطلاق كتالوج المنتجات في الإصدار v0.3."
        />
      ) : (
        <EmptyState
          title="قسم العروض قريبًا"
          description="ستظهر عروض المتجر الخاصة هنا بعد إطلاق نظام العروض في الإصدار v0.4."
        />
      )}

      <div>
        <Link to="/stores" className="btn-secondary">
          العودة إلى قائمة المتاجر
        </Link>
      </div>
    </section>
  );
}