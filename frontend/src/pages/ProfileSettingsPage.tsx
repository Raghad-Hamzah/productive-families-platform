import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BellIcon,
  ChevronLeftIcon,
  LockIcon,
  LogoutIcon,
  PencilIcon,
  SettingsIcon,
  UserIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { profileUpdateSchema } from '../schemas/authSchemas';
import { getMe, updateMe, type AuthMeProfile } from '../services/authService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function ProfileSettingsPage() {
  const settingsItems = [
    {
      to: '/profile/settings/edit',
      title: 'تعديل بيانات الحساب',
      description: 'تحديث الاسم الكامل والمحافظة والمديرية الخاصة بحسابك',
      icon: <PencilIcon size={22} />,
      danger: false,
    },
    {
      to: '/profile/settings/notifications',
      title: 'إعدادات الإشعارات',
      description: 'إدارة تنبيهات العروض والمتاجر والطلبات',
      icon: <BellIcon size={22} />,
      danger: false,
    },
    {
      to: '/profile/settings/privacy',
      title: 'الخصوصية والأمان',
      description: 'مراجعة بيانات الحساب وخيارات الأمان والخصوصية',
      icon: <LockIcon size={22} />,
      danger: false,
    },
    {
      to: '/profile/settings/logout',
      title: 'تسجيل الخروج',
      description: 'إنهاء الجلسة الحالية والخروج من حسابك بأمان',
      icon: <LogoutIcon size={22} />,
      danger: true,
    },
  ];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <SettingsIcon size={28} />
              <h1>الإعدادات</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <BackButton to="/profile" label="العودة إلى حسابي" />
        </header>

        <nav
          aria-label="قائمة الإعدادات"
          className="nataj-settings-rows-list"
        >
          {settingsItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nataj-settings-row-item${item.danger ? ' is-danger' : ''}`}
            >
              <span className="nataj-settings-row-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="nataj-settings-row-copy">
                <strong>{item.title}</strong>
                <span>{item.description}</span>
              </span>
              <span className="nataj-settings-row-arrow" aria-hidden="true">
                <ChevronLeftIcon size={20} />
              </span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

function ProfileEditForm({
  activeProfile,
  onUpdated,
}: {
  activeProfile: AuthMeProfile;
  onUpdated: (updated: AuthMeProfile) => void;
}) {
  const navigate = useNavigate();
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

  const currentLocationHint = activeProfile.districtName
    ? `الموقع المحفوظ حاليًا: ${activeProfile.governorateName ? `${activeProfile.governorateName} - ` : ''}${activeProfile.districtName}`
    : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSuccessMessage(null);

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
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر تحديث الملف الشخصي، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <PencilIcon size={26} />
              <h1>تعديل بيانات الحساب</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <BackButton to="/profile/settings" label="العودة إلى الإعدادات" />
        </header>

        <section className="nataj-settings-detail-card">
          {successMessage ? (
            <div className="form-banner-success" role="status">
              {successMessage}
            </div>
          ) : null}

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
                onClick={() => navigate('/profile/settings')}
              >
                إلغاء
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

export function ProfileEditAccountPage() {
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
    return <LoadingState label="جارٍ تحميل بيانات الحساب..." />;
  }

  if (meQuery.isError && !activeProfile) {
    return (
      <ErrorState
        message="تعذر تحميل بيانات الحساب."
        onRetry={() => {
          void meQuery.refetch();
        }}
      />
    );
  }

  if (!activeProfile) {
    return <LoadingState label="جارٍ تجهيز بيانات الحساب..." />;
  }

  return (
    <ProfileEditForm
      key={activeProfile.id}
      activeProfile={activeProfile}
      onUpdated={setSessionProfile}
    />
  );
}

export function ProfileNotificationsSettingsPage() {
  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <BellIcon size={26} />
              <h1>إعدادات الإشعارات</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <BackButton to="/profile/settings" label="العودة إلى الإعدادات" />
        </header>

        <section className="nataj-settings-detail-card">
          <p style={{ margin: 0, color: '#444840', lineHeight: 1.7 }}>
            خيارات تخصيص إشعارات العروض والطلبات والمتاجر غير متاحة في هذا الإصدار وستتوفر قريبًا.
          </p>
        </section>
      </div>
    </div>
  );
}

export function ProfilePrivacySettingsPage() {
  const { profile } = useAuth();

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <LockIcon size={26} />
              <h1>الخصوصية والأمان</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <BackButton to="/profile/settings" label="العودة إلى الإعدادات" />
        </header>

        <section className="nataj-settings-detail-card form-stack">
          {profile?.email ? (
            <div className="form-field">
              <label>البريد الإلكتروني المرتبط بالحساب</label>
              <input type="email" dir="ltr" value={profile.email} disabled readOnly />
            </div>
          ) : null}
          <p style={{ margin: 0, color: '#444840', lineHeight: 1.7 }}>
            خيارات تغيير كلمة المرور وإدارة الجلسات النشطة ستتوفر في الإصدارات القادمة.
          </p>
        </section>
      </div>
    </div>
  );
}

export function ProfileLogoutPage() {
  const { signOut } = useAuth();

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <LogoutIcon size={26} />
              <h1>تسجيل الخروج</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <BackButton to="/profile/settings" label="العودة إلى الإعدادات" />
        </header>

        <section className="nataj-settings-detail-card form-stack">
          <p style={{ margin: 0, color: '#1c1c18', fontSize: '1.05rem', fontWeight: 600 }}>
            هل أنت متأكد من رغبتك في تسجيل الخروج من حسابك؟
          </p>
          <p style={{ margin: 0, color: '#5b6157' }}>
            يمكنك العودة لتسجيل الدخول في أي وقت باستخدام بريدك الإلكتروني وكلمة المرور.
          </p>
          <div className="nataj-modal-actions">
            <button
              type="button"
              className="btn-primary"
              style={{ backgroundColor: '#ba1a1a', borderColor: '#ba1a1a' }}
              onClick={signOut}
            >
              تأكيد تسجيل الخروج
            </button>
            <Link to="/profile/settings" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
