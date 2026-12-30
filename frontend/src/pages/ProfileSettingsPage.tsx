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
  SupportIcon,
  UserIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { profileUpdateSchema } from '../schemas/authSchemas';
import {
  changePassword,
  getMe,
  updateMe,
  type AuthMeProfile,
} from '../services/authService';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '../services/notificationsService';
import './commercePages.css';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function ProfileSettingsPage() {
  const { profile, user } = useAuth();
  const publicProfilePath = profile?.username
    ? `/users/@${profile.username.replace(/^@/, '')}`
    : user?.id
      ? `/users/${user.id}`
      : '/profile';

  const settingsGroups = [
    {
      heading: 'الملف الشخصي والهوية',
      items: [
        {
          to: '/profile/settings/edit',
          title: 'تعديل بيانات الحساب',
          description: 'تحديث الاسم الكامل واسم المستخدم الاختياري (@username) والمحافظة والمديرية',
          icon: <PencilIcon size={22} />,
          danger: false,
        },
        {
          to: publicProfilePath,
          title: 'معاينة بروفايلي العام',
          description: 'استعراض بطاقة حسابك كما تظهر للمستخدمين والمتاجر',
          icon: <UserIcon size={22} />,
          danger: false,
        },
      ],
    },
    {
      heading: 'الأمان وتسجيل الدخول',
      items: [
        {
          to: '/profile/settings/privacy',
          title: 'الخصوصية والأمان',
          description: 'تغيير كلمة المرور ومراجعة حالة أمان حسابك',
          icon: <LockIcon size={22} />,
          danger: false,
        },
      ],
    },
    {
      heading: 'التفضيلات والتنبيهات',
      items: [
        {
          to: '/profile/settings/notifications',
          title: 'إعدادات الإشعارات',
          description: 'إدارة تنبيهات الطلبات والرسائل والعروض وحملات المناسبات الخاصة والمواسم',
          icon: <BellIcon size={22} />,
          danger: false,
        },
      ],
    },
    {
      heading: 'الدعم والمساعدة',
      items: [
        {
          to: '/support',
          title: 'الدعم والمساعدة',
          description: 'الأسئلة الشائعة وتذاكر الدعم وبطاقات إشعارات الإدارة',
          icon: <SupportIcon size={22} />,
          danger: false,
        },
      ],
    },
    {
      heading: 'الجلسة',
      items: [
        {
          to: '/profile/settings/logout',
          title: 'تسجيل الخروج',
          description: 'إنهاء الجلسة الحالية والخروج من حسابك بأمان',
          icon: <LogoutIcon size={22} />,
          danger: true,
        },
      ],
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
          className="nataj-commerce-stack"
          style={{ gap: '1.15rem' }}
        >
          {settingsGroups.map((group) => (
            <section key={group.heading} aria-label={group.heading}>
              <h2
                style={{
                  margin: '0 0 0.5rem',
                  fontSize: '0.88rem',
                  color: '#5b6157',
                  fontWeight: 800,
                }}
              >
                {group.heading}
              </h2>
              <div className="nataj-settings-rows-list">
                {group.items.map((item) => (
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
              </div>
            </section>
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
  const [username, setUsername] = useState(activeProfile.username ?? '');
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

    const cleanedUsername = username.trim().replace(/^@/, '');
    if (cleanedUsername && !/^[a-zA-Z0-9_.]{3,50}$/.test(cleanedUsername)) {
      setFieldErrors({
        username:
          'اسم المستخدم يجب أن يكون من 3 إلى 50 حرفًا (أحرف إنجليزية وأرقام و_ و. فقط).',
      });
      return;
    }

    setFieldErrors({});

    try {
      const hadUsername = Boolean(activeProfile.username?.trim());
      const updated = await updateMutation.mutateAsync({
        full_name: parsed.data.full_name,
        district_id: parsed.data.district_id,
        ...(cleanedUsername
          ? { username: cleanedUsername }
          : hadUsername
            ? { username: null }
            : {}),
      });

      onUpdated(updated);
      setFullName(updated.fullName);
      setUsername(updated.username ?? '');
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
              <label htmlFor="profile_username">اسم المستخدم (اختياري)</label>
              <div className="pill-input-wrap">
                <span className="pill-input-icon">@</span>
                <input
                  id="profile_username"
                  name="username"
                  type="text"
                  dir="ltr"
                  placeholder="مثال: sara_ye"
                  value={username}
                  disabled={updateMutation.isPending}
                  onChange={(event) => setUsername(event.target.value)}
                />
              </div>
              {fieldErrors.username ? (
                <span className="field-error" role="alert">
                  {fieldErrors.username}
                </span>
              ) : null}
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

const NOTIFICATION_PREF_LABELS: Array<{
  key: keyof NotificationPreferences;
  title: string;
  desc: string;
}> = [
  {
    key: 'order_updates',
    title: 'تحديثات الطلبات',
    desc: 'إشعارات عند قبول الطلب أو تحضيره أو جاهزيته للتسليم',
  },
  {
    key: 'new_messages',
    title: 'الرسائل الجديدة',
    desc: 'إشعارات عند وصول رسائل جديدة في المحادثات',
  },
  {
    key: 'store_updates',
    title: 'حالة المتجر والوثائق',
    desc: 'إشعارات اعتماد المتجر ووثائق التحقق ودعوات الموظفين',
  },
  {
    key: 'offers_and_campaigns',
    title: 'العروض وحملات المناسبات الخاصة والمواسم',
    desc: 'تنبيهات الخصومات الجديدة وحملات المناسبات الخاصة والمواسم النشطة',
  },
  {
    key: 'product_comments',
    title: 'تعليقات المنتجات',
    desc: 'إشعارات عند إضافة تعليقات جديدة على منتجاتك',
  },
];

export function ProfileNotificationsSettingsPage() {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [optimisticPrefs, setOptimisticPrefs] =
    useState<NotificationPreferences | null>(null);

  const prefsQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: getNotificationPreferences,
  });

  const updatePrefsMutation = useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (updated) => {
      setOptimisticPrefs(updated);
      setErrorNotice(null);
      setSavedNotice('تم حفظ تفضيلات الإشعارات بنجاح.');
    },
    onError: (err) => {
      setErrorNotice(
        extractSubmissionError(err, 'تعذر حفظ تفضيلات الإشعارات حاليًا.').message,
      );
    },
  });

  const prefs = optimisticPrefs ?? prefsQuery.data;

  function handleToggle(key: keyof NotificationPreferences) {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setOptimisticPrefs(next);
    setSavedNotice(null);
    updatePrefsMutation.mutate({ [key]: next[key] });
  }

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

        <section className="nataj-settings-detail-card form-stack">
          {savedNotice ? (
            <div className="form-banner-success" role="status">
              {savedNotice}
            </div>
          ) : null}
          {errorNotice ? (
            <div className="form-banner-error" role="alert">
              {errorNotice}
            </div>
          ) : null}

          {prefsQuery.isPending ? (
            <LoadingState label="جارٍ تحميل تفضيلات الإشعارات..." />
          ) : prefsQuery.isError || !prefs ? (
            <ErrorState
              message="تعذر تحميل إعدادات الإشعارات حاليًا."
              onRetry={() => void prefsQuery.refetch()}
            />
          ) : (
            NOTIFICATION_PREF_LABELS.map((item) => (
              <label key={item.key} className="nataj-toggle-row">
                <div>
                  <strong style={{ display: 'block', color: '#1f2b1f' }}>
                    {item.title}
                  </strong>
                  <span style={{ fontSize: '0.84rem', color: '#5b6157' }}>
                    {item.desc}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  disabled={updatePrefsMutation.isPending}
                  onChange={() => handleToggle(item.key)}
                  style={{ width: 20, height: 20, accentColor: '#3d6e4c' }}
                />
              </label>
            ))
          )}
        </section>
      </div>
    </div>
  );
}

export function ProfilePrivacySettingsPage() {
  const { profile } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const changePassMutation = useMutation({
    mutationFn: () =>
      changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setErrorMsg(null);
      setSuccessMsg('تم تغيير كلمة المرور بنجاح.');
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر تغيير كلمة المرور، تحقق من كلمة المرور الحالية.').message,
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);
    if (!currentPassword) {
      setErrorMsg('يرجى إدخال كلمة المرور الحالية.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('تأكيد كلمة المرور الجديدة غير متطابق.');
      return;
    }
    changePassMutation.mutate();
  }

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

          {successMsg ? (
            <div className="form-banner-success" role="status">
              {successMsg}
            </div>
          ) : null}
          {errorMsg ? (
            <div className="form-banner-error" role="alert">
              {errorMsg}
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <h2 style={{ margin: '0.25rem 0 0', fontSize: '1.05rem', color: '#2f4329' }}>
              تغيير كلمة المرور
            </h2>

            <div className="form-field">
              <label htmlFor="privacy_current_pass">كلمة المرور الحالية</label>
              <input
                id="privacy_current_pass"
                type="password"
                className="nataj-pill-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="privacy_new_pass">كلمة المرور الجديدة</label>
              <input
                id="privacy_new_pass"
                type="password"
                className="nataj-pill-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="privacy_confirm_pass">تأكيد كلمة المرور الجديدة</label>
              <input
                id="privacy_confirm_pass"
                type="password"
                className="nataj-pill-input"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="nataj-olive-pill"
              disabled={changePassMutation.isPending}
              style={{ alignSelf: 'flex-start' }}
            >
              {changePassMutation.isPending
                ? 'جارٍ التحديث...'
                : 'تحديث كلمة المرور'}
            </button>
          </form>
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
