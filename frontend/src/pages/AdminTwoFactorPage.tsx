import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LammaLogo, LockIcon } from '../components/AppIcons';
import './storeManagement.css';
import { adminTwoFactorVerifySchema } from '../schemas/adminSchemas';
import {
  createAdminTwoFactorChallenge,
  enableAdminTwoFactor,
  setupAdminTwoFactor,
  verifyAdminTwoFactorChallenge,
  type TwoFactorSetupResponse,
} from '../services/adminService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function AdminTwoFactorPage() {
  const { user, profile, setSessionProfile, markAdminTwoFactorVerified } =
    useAuth();
  const navigate = useNavigate();

  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(
    null,
  );
  const [challengeId, setChallengeId] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const setupMutation = useMutation({
    mutationFn: setupAdminTwoFactor,
  });

  const enableMutation = useMutation({
    mutationFn: enableAdminTwoFactor,
  });

  const challengeMutation = useMutation({
    mutationFn: createAdminTwoFactorChallenge,
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, totp }: { id: number; totp: string }) =>
      verifyAdminTwoFactorChallenge(id, totp),
  });

  const hasAdminAccess = Boolean(
    user && (user.isSuperuser || user.adminPermissions.length > 0),
  );
  const isTwoFactorEnabled = Boolean(
    profile?.hasTwoFactorEnabled || setupData?.is_enabled,
  );

  if (!hasAdminAccess) {
    return (
      <section className="form-card" style={{ textAlign: 'center' }}>
        <LammaLogo compact />
        <h1>دخول مقيّد</h1>
        <p className="form-subtitle">
          بوابة التحقق الثنائي مخصصة للمدير الرئيسي والمشرفين ذوي الصلاحيات الإدارية فقط.
        </p>
        <Link to="/" className="btn-secondary">
          العودة للرئيسية
        </Link>
      </section>
    );
  }

  if (user?.adminTwoFactorVerified) {
    return (
      <section className="form-card" style={{ textAlign: 'center' }}>
        <LammaLogo compact />
        <h1>تم التحقق الثنائي بنجاح</h1>
        <p className="form-subtitle">
          جلسة الإدارة مفعّلة حاليًا، يمكنك الانتقال مباشرة إلى لوحة الإدارة.
        </p>
        <Link to="/admin" className="btn-primary">
          الانتقال إلى لوحة الإدارة
        </Link>
      </section>
    );
  }

  async function handleSetupClick() {
    setSubmitError(null);
    setInfoMessage(null);

    try {
      const response = await setupMutation.mutateAsync();
      setSetupData(response);
      setInfoMessage(
        'تم إنشاء مفتاح المصادقة الثنائية. أضف المفتاح في تطبيق Authenticator ثم أدخل الرمز السداسي لتفعيله.',
      );
    } catch (error) {
      setSubmitError(
        extractSubmissionError(
          error,
          'تعذر تجهيز المصادقة الثنائية. قد تكون مفعلة مسبقًا على حسابك.',
        ).message,
      );
    }
  }

  async function handleStartChallenge() {
    setSubmitError(null);
    setInfoMessage(null);

    try {
      const response = await challengeMutation.mutateAsync();
      setChallengeId(response.challenge_id);
      setInfoMessage(
        `تم إنشاء تحدي تحقق رقم #${response.challenge_id}. أدخل الرمز السداسي الظاهر في تطبيق المصادقة.`,
      );
    } catch (error) {
      setSubmitError(
        extractSubmissionError(error, 'تعذر إنشاء تحدي التحقق الثنائي.').message,
      );
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setInfoMessage(null);

    const parsed = adminTwoFactorVerifySchema.safeParse({ code });
    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      if (!isTwoFactorEnabled) {
        const res = await enableMutation.mutateAsync(parsed.data.code);
        if (res.me) {
          setSessionProfile(res.me);
        }
        markAdminTwoFactorVerified();
        navigate('/admin', { replace: true });
        return;
      }

      const activeChallengeId =
        challengeId ?? (await challengeMutation.mutateAsync()).challenge_id;
      setChallengeId(activeChallengeId);

      const res = await verifyMutation.mutateAsync({
        id: activeChallengeId,
        totp: parsed.data.code,
      });
      if (res.me) {
        setSessionProfile(res.me);
      }
      markAdminTwoFactorVerified();
      navigate('/admin', { replace: true });
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'رمز التحقق غير صحيح أو منتهي الصلاحية، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  const isBusy =
    setupMutation.isPending ||
    enableMutation.isPending ||
    challengeMutation.isPending ||
    verifyMutation.isPending;

  return (
    <section className="form-card" style={{ textAlign: 'center' }}>
      <LammaLogo compact />

      <div className="invitation-icon-badge" style={{ marginTop: '0.75rem' }} aria-hidden="true">
        <LockIcon size={24} />
      </div>

      <h1 style={{ marginTop: '0.65rem' }}>التحقق من الهوية الثنائي</h1>
      <p className="form-subtitle">
        {isTwoFactorEnabled
          ? 'أدخل الرمز المكون من 6 أرقام من تطبيق المصادقة (Google Authenticator / Authy) للعبور إلى لوحة الإدارة.'
          : 'حسابك الإداري يحتاج إلى تفعيل المصادقة الثنائية (TOTP) لأول مرة قبل الدخول إلى لوحة الإدارة.'}
      </p>

      {infoMessage ? (
        <div className="form-banner-info" style={{ textAlign: 'start', marginBottom: '0.85rem' }} role="status">
          {infoMessage}
        </div>
      ) : null}

      {submitError ? (
        <div className="form-banner-error" style={{ textAlign: 'start' }} role="alert">
          {submitError}
        </div>
      ) : null}

      {!isTwoFactorEnabled && !setupData ? (
        <div style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={isBusy}
            onClick={() => void handleSetupClick()}
          >
            {setupMutation.isPending
              ? 'جاري توليد المفتاح...'
              : 'تجهيز المصادقة الثنائية لأول مرة'}
          </button>
        </div>
      ) : null}

      {setupData ? (
        <div
          className="invitation-details-grid"
          style={{ textAlign: 'start', marginBottom: '1rem' }}
        >
          <div className="invitation-detail-row">
            <span className="invitation-detail-label">المفتاح اليدوي:</span>
            <code dir="ltr" style={{ fontWeight: 700 }}>
              {setupData.manual_secret}
            </code>
          </div>
          {setupData.provisioning_uri ? (
            <div className="invitation-detail-row">
              <span className="invitation-detail-label">رابط التهيئة:</span>
              <code dir="ltr" style={{ fontSize: '0.78rem', wordBreak: 'break-all' }}>
                {setupData.provisioning_uri}
              </code>
            </div>
          ) : null}
        </div>
      ) : null}

      {isTwoFactorEnabled && challengeId === null ? (
        <div style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={isBusy}
            onClick={() => void handleStartChallenge()}
          >
            {challengeMutation.isPending
              ? 'جاري إنشاء التحدي...'
              : 'إنشاء تحدي تحقق'}
          </button>
        </div>
      ) : null}

      {(isTwoFactorEnabled || setupData) ? (
        <form
          className="form-stack"
          style={{ textAlign: 'start' }}
          onSubmit={(event) => void handleSubmit(event)}
          noValidate
        >
          <div className="form-field">
            <label htmlFor="admin_2fa_code">رمز المصادقة (6 أرقام)</label>
            <input
              id="admin_2fa_code"
              type="text"
              inputMode="numeric"
              dir="ltr"
              maxLength={6}
              placeholder="000000"
              value={code}
              disabled={isBusy}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              style={{
                textAlign: 'center',
                letterSpacing: '0.45em',
                fontSize: '1.25rem',
                fontWeight: 700,
              }}
            />
            {fieldErrors.code ? (
              <span className="field-error" role="alert">
                {fieldErrors.code}
              </span>
            ) : null}
          </div>

          <button type="submit" className="btn-primary" disabled={isBusy}>
            {isBusy
              ? 'جاري التحقق...'
              : isTwoFactorEnabled
                ? 'تأكيد والدخول للوحة الإدارة'
                : 'تفعيل 2FA والدخول للوحة الإدارة'}
          </button>
        </form>
      ) : null}

      <div className="form-footer-links">
        <Link to="/profile">العودة إلى الملف الشخصي</Link>
      </div>
    </section>
  );
}