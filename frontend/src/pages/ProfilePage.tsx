import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BriefcaseIcon,
  ChatIcon,
  ClipboardOrdersIcon,
  PencilIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { StoreListRow } from '../components/StoreListRow';
import { getMe, type AuthMeProfile } from '../services/authService';
import { listFollowingStores } from '../services/interactionsService';

function ProfileContent({ activeProfile }: { activeProfile: AuthMeProfile }) {
  const followingQuery = useQuery({
    queryKey: ['interactions', 'following-stores'],
    queryFn: listFollowingStores,
    retry: false,
  });
  const followedStores = followingQuery.data?.results ?? [];

  const { sessionUser } = activeProfile;
  const ownsStore = sessionUser.ownedStoreIds.length > 0;
  const worksAtStore = sessionUser.employeeStores.length > 0;
  const hasAdminAccess =
    sessionUser.isSuperuser || sessionUser.adminPermissions.length > 0;
  const adminTargetPath =
    sessionUser.adminPasswordVerified || sessionUser.adminTwoFactorVerified
      ? '/admin'
      : '/admin/security';

  const accountBadgeLabel = ownsStore
    ? 'تاجر'
    : worksAtStore
      ? 'موظف متجر'
      : 'عميل';

  const avatarInitial = activeProfile.fullName.trim().charAt(0) || 'ن';

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <section aria-label="بيانات الحساب" className="nataj-profile-hero">
          <div className="nataj-profile-top-row">
            <div className="nataj-profile-identity">
              <div className="nataj-profile-avatar" aria-hidden="true">
                {avatarInitial}
              </div>

              <div className="nataj-profile-meta">
                <h1>{activeProfile.fullName}</h1>

                <div className="nataj-profile-badges">
                  <span className="nataj-sage-badge">
                    <StoreIcon size={18} />
                    <span>{accountBadgeLabel}</span>
                  </span>

                  {activeProfile.districtName ? (
                    <span className="nataj-profile-location">
                      {activeProfile.governorateName
                        ? `${activeProfile.governorateName} — `
                        : ''}
                      {activeProfile.districtName}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <Link
              to="/profile/settings"
              className="nataj-profile-settings-gear"
              aria-label="الإعدادات"
              title="الإعدادات"
            >
              <SettingsIcon size={22} />
            </Link>
          </div>

          <div className="nataj-profile-actions">
            {ownsStore ? (
              <Link
                to={
                  sessionUser.ownedStoreIds.length > 1
                    ? '/my-stores'
                    : `/stores/${sessionUser.ownedStoreIds[0]}`
                }
                state={{ backTo: '/profile' }}
                className="nataj-sage-pill"
              >
                <StoreIcon size={19} />
                <span>متجري</span>
              </Link>
            ) : (
              <Link to="/stores/new" className="nataj-sage-pill">
                <StoreIcon size={19} />
                <span>فتح متجر</span>
              </Link>
            )}

            <Link to="/orders" className="nataj-sage-pill">
              <ClipboardOrdersIcon size={19} />
              <span>طلباتي</span>
            </Link>

            <Link to="/messages" className="nataj-sage-pill">
              <ChatIcon size={19} />
              <span>المحادثات</span>
            </Link>

            <Link to="/store/my-work" className="nataj-sage-pill">
              <BriefcaseIcon size={19} />
              <span>متاجر عملي</span>
            </Link>

            {hasAdminAccess ? (
              <Link to={adminTargetPath} className="nataj-olive-pill">
                <ShieldCheckIcon size={19} />
                <span>لوحة الإدارة</span>
              </Link>
            ) : null}

            <Link
              to="/profile/settings/edit"
              className="nataj-icon-pill"
              aria-label="تعديل بيانات الحساب"
              title="تعديل بيانات الحساب"
            >
              <PencilIcon size={19} />
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="followed-stores-heading"
          className="nataj-followed-section"
        >
          <div className="nataj-section-line-header">
            <h2 id="followed-stores-heading">المتاجر التي أتابعها</h2>
            <div className="nataj-hairline" aria-hidden="true" />
          </div>

          {followingQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل المتاجر المتابَعة..." />
          ) : followedStores.length === 0 ? (
            <EmptyState
              title="لا توجد متاجر متابَعة بعد"
              description="يمكنك متابعة متاجرك المفضلة من صفحة المتجر لتظهر هنا."
            />
          ) : (
            <div className="nataj-stores-list">
              {followedStores.map((followedStore) => (
                <StoreListRow
                  key={followedStore.id}
                  name={followedStore.name}
                  username={followedStore.username}
                  isVerified={followedStore.is_verified_store}
                  hasBankTransfer={followedStore.has_bank_transfer}
                  description={followedStore.description}
                  logo={followedStore.logo}
                  followersCount={followedStore.followers_count}
                  likesCount={followedStore.likes_count}
                  locationText={[
                    followedStore.governorate_name,
                    followedStore.district_name,
                  ]
                    .filter(Boolean)
                    .join(' - ')}
                  linkTo={
                    followedStore.username
                      ? `/stores/@${followedStore.username.replace(/^@/, '')}`
                      : `/stores/${followedStore.id}`
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { profile, setSessionProfile } = useAuth();

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getMe,
    enabled: profile === null,
  });

  useEffect(() => {
    if (meQuery.data) {
      setSessionProfile(meQuery.data);
    }
  }, [meQuery.data, setSessionProfile]);

  const activeProfile = profile ?? meQuery.data ?? null;

  if (meQuery.isLoading && !activeProfile) {
    return <LoadingState label="جارٍ تحميل الملف الشخصي..." />;
  }

  if (meQuery.isError && !activeProfile) {
    return (
      <ErrorState
        message="تعذر تحميل بيانات الملف الشخصي."
        onRetry={() => {
          void meQuery.refetch();
        }}
      />
    );
  }

  if (!activeProfile) {
    return <LoadingState label="جارٍ تجهيز الملف الشخصي..." />;
  }

  return <ProfileContent key={activeProfile.id} activeProfile={activeProfile} />;
}
