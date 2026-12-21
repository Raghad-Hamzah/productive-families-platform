import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BriefcaseIcon,
  CloseIcon,
  PencilIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
  UserIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { StoreListRow } from '../components/StoreListRow';
import { profileUpdateSchema } from '../schemas/authSchemas';
import { getMe, updateMe, type AuthMeProfile } from '../services/authService';
import { listFollowingStores } from '../services/interactionsService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

type ProfileFormProps = {
  activeProfile: AuthMeProfile;
  onUpdated: (updated: AuthMeProfile) => void;
};

function ProfileContent({ activeProfile, onUpdated }: ProfileFormProps) {
  const { signOut } = useAuth();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [fullName, setFullName] = useState(activeProfile.fullName);
  const [governorateId, setGovernorateId] = useState(
    activeProfile.governorateId ?? 0,
  );
  const [districtId, setDistrictId] = useState(activeProfile.districtId);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: updateMe,
  });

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
  const adminTargetPath = sessionUser.adminTwoFactorVerified
    ? '/admin'
    : '/admin/2fa';

  const accountBadgeLabel = ownsStore
    ? 'تاجر'
    : worksAtStore
      ? 'موظف متجر'
      : 'عميل';

  const currentLocationHint = activeProfile.districtName
    ? `الموقع المحفوظ حاليًا: ${activeProfile.governorateName ? `${activeProfile.governorateName} - ` : ''}${activeProfile.districtName}`
    : undefined;

  function handleOpenEdit() {
    setFullName(activeProfile.fullName);
    setGovernorateId(activeProfile.governorateId ?? 0);
    setDistrictId(activeProfile.districtId);
    setFieldErrors({});
    setSubmitError(null);
    setIsEditOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = profileUpdateSchema.safeParse({
      full_name: fullName,
      governorate_id: governorateId,
      district_id: districtId,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      const updated = await updateMutation.mutateAsync({
        full_name: parsed.data.full_name,
        district_id: parsed.data.district_id,
      });

      onUpdated(updated);
      setFullName(updated.fullName);
      setGovernorateId(updated.governorateId ?? governorateId);
      setDistrictId(updated.districtId);
      setSuccessMessage('تم تحديث بيانات الملف الشخصي بنجاح.');
      setIsEditOpen(false);
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر تحديث الملف الشخصي، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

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

          </div>

          {successMessage ? (
            <div className="form-banner-success" role="status">
              {successMessage}
            </div>
          ) : null}

          <div className="nataj-profile-actions">
            {ownsStore ? (
              <Link
                to={
                  sessionUser.ownedStoreIds.length > 1
                    ? '/my-stores'
                    : `/stores/${sessionUser.ownedStoreIds[0]}`
                }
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

            <button
              type="button"
              className="nataj-icon-pill"
              aria-label="تعديل بيانات الحساب"
              title="تعديل بيانات الحساب والتسجيل"
              onClick={handleOpenEdit}
            >
              <PencilIcon size={19} />
            </button>
          </div>
        </section>

        <section
          aria-labelledby="profile-settings-heading"
          className="nataj-followed-section"
          style={{ marginBottom: '1.5rem' }}
        >
          <div className="nataj-section-line-header">
            <h2 id="profile-settings-heading">الإعدادات</h2>
            <div className="nataj-hairline" aria-hidden="true" />
          </div>

          <div
            className="nataj-profile-actions"
            style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
              <button
                type="button"
                className="nataj-sage-pill"
                onClick={handleOpenEdit}
              >
                <SettingsIcon size={18} />
                <span>تعديل بيانات الحساب</span>
              </button>

              <button
                type="button"
                className="nataj-sage-pill"
                disabled
                aria-disabled="true"
                title="غير متاح في هذا الإصدار"
                style={{ cursor: 'not-allowed', opacity: 0.7 }}
              >
                <span>إعدادات الإشعارات (قريبًا)</span>
              </button>
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={signOut}
            >
              تسجيل الخروج
            </button>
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

      {isEditOpen ? (
        <div className="nataj-modal-overlay" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-profile-heading"
            className="nataj-inline-modal"
          >
            <div className="nataj-inline-modal-header">
              <h2 id="edit-profile-heading">تعديل بيانات الحساب</h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق نافذة التعديل"
                onClick={() => setIsEditOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {submitError ? (
              <div className="form-banner-error" role="alert">
                {submitError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="profile_email">البريد الإلكتروني</label>
                <input
                  id="profile_email"
                  type="email"
                  dir="ltr"
                  value={activeProfile.email}
                  disabled
                  readOnly
                />
              </div>

              <div className="form-field">
                <label htmlFor="profile_full_name">الاسم الكامل</label>
                <div className="pill-input-wrap">
                  <span className="pill-input-icon">
                    <UserIcon size={18} />
                  </span>
                  <input
                    id="profile_full_name"
                    name="full_name"
                    type="text"
                    value={fullName}
                    disabled={updateMutation.isPending}
                    onChange={(event) => setFullName(event.target.value)}
                  />
                </div>
                {fieldErrors.full_name ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.full_name}
                  </p>
                ) : null}
              </div>

              <LocationFields
                governorateId={governorateId}
                districtId={districtId}
                governorateError={fieldErrors.governorate_id}
                districtError={fieldErrors.district_id}
                currentLocationHint={currentLocationHint}
                disabled={updateMutation.isPending}
                onGovernorateChange={(nextGovernorateId) => {
                  setGovernorateId(nextGovernorateId);
                  setDistrictId(0);
                }}
                onDistrictChange={setDistrictId}
              />

              <div className="nataj-modal-actions">
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={updateMutation.isPending}
                  onClick={() => setIsEditOpen(false)}
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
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

  return (
    <ProfileContent
      key={activeProfile.id}
      activeProfile={activeProfile}
      onUpdated={setSessionProfile}
    />
  );
}
