import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PlusBoxIcon, StoreIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { StoreListRow } from '../components/StoreListRow';
import { getMyStores } from '../services/storesService';
import './storeManagement.css';

export function MyStoresPage() {
  const myStoresQuery = useQuery({
    queryKey: ['stores', 'my'],
    queryFn: getMyStores,
  });

  const stores = myStoresQuery.data ?? [];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <StoreIcon size={30} />
              <h1>متاجري</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Link to="/stores/new" className="nataj-olive-pill">
              <PlusBoxIcon size={18} />
              <span>إنشاء متجر جديد</span>
            </Link>
            <BackButton to="/profile" label="العودة" />
          </div>
        </header>

        {myStoresQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل متاجرك..." />
        ) : myStoresQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة متاجرك."
            onRetry={() => {
              void myStoresQuery.refetch();
            }}
          />
        ) : stores.length === 0 ? (
          <EmptyState
            title="لا توجد متاجر مملوكة بعد"
            description="يمكنك إنشاء متجرك الخاص وعرض منتجاتك لعملاء نتاج."
          />
        ) : (
          <div className="nataj-stores-list" aria-label="قائمة متاجري">
            {stores.map((store) => {
              const targetPath = store.username
                ? `/stores/@${store.username.replace(/^@/, '')}`
                : `/stores/${store.id}`;
              return (
                <StoreListRow
                  key={store.id}
                  name={store.name}
                  username={store.username}
                  isVerified={store.is_verified_store}
                  hasBankTransfer={store.has_bank_transfer}
                  description={store.description}
                  logo={store.logo}
                  followersCount={store.followers_count}
                  likesCount={store.likes_count}
                  locationText={[store.governorate_name, store.district_name]
                    .filter(Boolean)
                    .join(' - ')}
                  linkTo={targetPath}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
