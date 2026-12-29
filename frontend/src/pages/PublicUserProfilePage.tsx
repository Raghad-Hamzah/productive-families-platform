import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { PinIcon, StoreIcon, UserIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getPublicUserProfile } from '../services/authService';
import './commercePages.css';

const ROLE_LABELS: Record<string, string> = {
  merchant: 'تاجر / أسرة منتجة',
  store_owner: 'تاجر / أسرة منتجة',
  employee: 'موظف متجر',
  customer: 'عميل',
};

export function PublicUserProfilePage() {
  const { userId, username } = useParams();
  const identifier = username
    ? `@${username.replace(/^@/, '')}`
    : (userId ?? '').trim();

  const profileQuery = useQuery({
    queryKey: ['users', 'public-profile', identifier],
    queryFn: () => getPublicUserProfile(identifier),
    enabled: Boolean(identifier),
    retry: false,
  });

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <UserIcon size={28} />
              <h1>الملف الشخصي العام</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton fallbackTo="/" label="العودة" />
        </header>

        {profileQuery.isPending ? (
          <LoadingState label="جارٍ تحميل بيانات الملف الشخصي..." />
        ) : profileQuery.isError || !profileQuery.data ? (
          <ErrorState
            message="تعذر العثور على هذا الحساب أو قد لا يكون متاحًا للعرض العام."
            onRetry={() => void profileQuery.refetch()}
          />
        ) : (
          <section className="nataj-commerce-card" style={{ maxWidth: '640px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div
                aria-hidden="true"
                style={{
                  width: '68px',
                  height: '68px',
                  borderRadius: '50%',
                  backgroundColor: '#e4eedd',
                  color: '#244b22',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.6rem',
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {profileQuery.data.full_name.trim().charAt(0) || 'ن'}
              </div>
              <div>
                <h2 style={{ margin: 0, color: '#244b22' }}>
                  {profileQuery.data.full_name}
                </h2>
                {profileQuery.data.username ? (
                  <div dir="ltr" style={{ color: '#5b6157', fontSize: '0.92rem' }}>
                    @{profileQuery.data.username.replace(/^@/, '')}
                  </div>
                ) : null}
                <div style={{ marginTop: '0.35rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="nataj-sage-badge">
                    <StoreIcon size={15} />
                    <span>
                      {ROLE_LABELS[profileQuery.data.account_role] ??
                        profileQuery.data.account_role}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '0.75rem',
                marginTop: '0.75rem',
                paddingTop: '0.75rem',
                borderTop: '1px solid #ece6d8',
              }}
            >
              <div>
                <span style={{ display: 'block', fontSize: '0.8rem', color: '#6b7166' }}>
                  الموقع
                </span>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#2f4329' }}>
                  <PinIcon size={15} />
                  {[profileQuery.data.governorate_name, profileQuery.data.district_name]
                    .filter(Boolean)
                    .join(' — ') || 'اليمن'}
                </strong>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: '0.8rem', color: '#6b7166' }}>
                  تاريخ الانضمام
                </span>
                <strong style={{ color: '#2f4329' }}>
                  {profileQuery.data.date_joined
                    ? new Date(profileQuery.data.date_joined).toLocaleDateString('ar-YE', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })
                    : '—'}
                </strong>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
