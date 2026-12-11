import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { CameraIcon, PinIcon, SearchIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import './storeManagement.css';

type GeoScope = 'district' | 'governorate' | 'all';

export function ProductsSearchPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const textQuery = (searchParams.get('search') ?? '').trim();
  const isImageSearch = searchParams.get('imageSearch') === '1';
  const imageName = (searchParams.get('imageName') ?? '').trim();
  const state = (location.state as { previewUrl?: string } | null) ?? null;

  const [geoScope, setGeoScope] = useState<GeoScope>(
    profile?.districtId ? 'district' : 'all',
  );

  const scopeLabels: Record<GeoScope, string> = {
    district: profile?.districtName
      ? `مديريتي (${profile.districtName})`
      : 'مديريتي',
    governorate: profile?.governorateName
      ? `محافظتي (${profile.governorateName})`
      : 'محافظتي',
    all: 'بقية المحافظات',
  };

  return (
    <div className="stores-shell">
      <section className="dashboard-card">
        <div className="employee-row-header">
          <div>
            <h1 style={{ margin: '0 0 0.35rem', color: 'var(--accent-primary-dark)' }}>
              {isImageSearch ? 'نتائج البحث عن المنتجات بالصورة' : 'نتائج البحث عن المنتجات'}
            </h1>
            <p className="form-subtitle" style={{ margin: 0 }}>
              {isImageSearch
                ? `الصورة المختارة: ${imageName || 'صورة من المعرض'}`
                : textQuery
                  ? `كلمة البحث: «${textQuery}»`
                  : 'نتائج المنتجات مرتبة جغرافيًا حسب المديرية ثم المحافظة ثم بقية المحافظات.'}
            </p>
          </div>
          <Link to="/" className="btn-secondary">
            العودة للرئيسية
          </Link>
        </div>

        {isImageSearch && state?.previewUrl ? (
          <div style={{ marginTop: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <img
              src={state.previewUrl}
              alt="معاينة صورة البحث"
              style={{
                width: '72px',
                height: '72px',
                objectFit: 'cover',
                borderRadius: '0.85rem',
                border: '1px solid var(--border-soft)',
              }}
            />
            <span className="role-pill">
              <CameraIcon size={15} />
              <span>بحث بالصورة عن منتجات مشابهة</span>
            </span>
          </div>
        ) : null}

        <div style={{ marginTop: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem', color: 'var(--text-muted)', fontSize: '0.88rem', fontWeight: 600 }}>
            <PinIcon size={15} />
            <span>نطاق التصفية والترتيب الجغرافي للمنتجات:</span>
          </div>
          <div className="filter-chips">
            {(['district', 'governorate', 'all'] as const).map((scope) => (
              <button
                key={scope}
                type="button"
                className={`chip-btn${geoScope === scope ? ' active' : ''}`}
                onClick={() => setGeoScope(scope)}
              >
                {scopeLabels[scope]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="dashboard-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', color: 'var(--accent-primary-dark)' }}>
          <SearchIcon size={18} />
          <strong>نطاق العرض النشط: {scopeLabels[geoScope]}</strong>
        </div>

        <EmptyState
          title="نتائج المنتجات تتفعّل في الإصدار v0.3"
          description="كتالوج المنتجات ومحرك البحث الجغرافي والبحث بالصورة مبرمجان في الإصدار القادم v0.3، وهذه الشاشة مهيّأة بالكامل للاتصال بهما."
        />
      </section>
    </div>
  );
}