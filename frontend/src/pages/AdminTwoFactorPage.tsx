import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  ChevronLeftIcon,
  ClockIcon,
  MailIcon,
  NatajBrandMark,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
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
import './storeManagement.css';

function AdminShieldEmblem() {
  return (
    <svg
      className="nataj-2fa-emblem"
      width={280}
      height={122}
      viewBox="0 0 320 140"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="160" cy="72" r="54" fill="#ECEFE6" opacity="0.88" />
      <path
        d="M194 20L198 8M203 27L213 17M207 37L219 35"
        stroke="#55674D"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <g>
        <path
          d="M138 114C104 110 82 90 70 58"
          stroke="#55674D"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M72 62C60 56 54 44 58 32C68 38 74 50 72 62Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M78 78C64 78 52 70 48 58C60 58 72 66 78 78Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M90 94C76 98 62 94 56 82C68 80 82 84 90 94Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M108 106C94 112 80 110 72 100C84 96 98 98 108 106Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M84 74C86 60 94 48 106 44C104 56 94 68 84 74Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M98 92C102 78 112 70 122 68C118 80 108 88 98 92Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
      <g>
        <path
          d="M182 114C216 110 238 90 250 58"
          stroke="#55674D"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M248 62C260 56 266 44 262 32C252 38 246 50 248 62Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M242 78C256 78 268 70 272 58C260 58 248 66 242 78Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M230 94C244 98 258 94 264 82C252 80 238 84 230 94Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M212 106C226 112 240 110 248 100C236 96 222 98 212 106Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M236 74C234 60 226 48 214 44C216 56 226 68 236 74Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M222 92C218 78 208 70 198 68C202 80 212 88 222 92Z"
          fill="#DFE5D8"
          stroke="#55674D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M160 24L188 35V65C188 85 176 101 160 109C144 101 132 85 132 65V35L160 24Z"
        fill="#55674D"
      />
      <path
        d="M160 28L184 38V65C184 82 173 96 160 104V28Z"
        fill="#465F48"
        opacity="0.28"
      />
      <path
        d="M152 58V52C152 47.6 155.6 44 160 44C164.4 44 168 47.6 168 52V58"
        stroke="#FFFFFF"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <rect x="148" y="57" width="24" height="22" rx="4" fill="#FFFFFF" />
      <circle cx="160" cy="66" r="2.6" fill="#55674D" />
      <path
        d="M160 68V73"
        stroke="#55674D"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AdminTwoFactorPage() {
  const { user, profile, setSessionProfile, markAdminTwoFactorVerified } =
    useAuth();
  const navigate = useNavigate();

  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(
    null,
  );
  const [challengeId, setChallengeId] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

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

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  if (!hasAdminAccess) {
    return (
      <div className="nataj-botanical-page nataj-2fa-page">
        <BotanicalCorners />
        <main className="nataj-page-container nataj-2fa-main">
          <section className="dashboard-card" style={{ textAlign: 'center' }}>
            <NatajBrandMark size={48} showWordmark />
            <h1>دخول مقيّد</h1>
            <p className="form-subtitle">
              بوابة التحقق الثنائي مخصصة للمدير الرئيسي والمشرفين ذوي الصلاحيات الإدارية فقط.
            </p>
            <Link to="/" className="btn-secondary">
              العودة للرئيسية
            </Link>
          </section>
        </main>
      </div>
    );
  }

  if (user?.adminTwoFactorVerified) {
    return (
      <div className="nataj-botanical-page nataj-2fa-page">
        <BotanicalCorners />
        <main className="nataj-page-container nataj-2fa-main">
          <section className="dashboard-card" style={{ textAlign: 'center' }}>
            <NatajBrandMark size={48} showWordmark />
            <h1>تم التحقق الثنائي بنجاح</h1>
            <p className="form-subtitle">
              جلسة الإدارة مفعّلة حاليًا، يمكنك الانتقال مباشرة إلى لوحة الإدارة.
            </p>
            <Link to="/admin" className="btn-primary">
              الانتقال إلى لوحة الإدارة
            </Link>
          </section>
        </main>
      </div>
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
      setCountdown(59);
      setCode('');
      setInfoMessage(
        `تم إنشاء تحدي تحقق رقم #${response.challenge_id}. أدخل الرمز السداسي الظاهر في تطبيق المصادقة.`,
      );
      otpInputRefs.current[0]?.focus();
    } catch (error) {
      setSubmitError(
        extractSubmissionError(error, 'تعذر إنشاء تحدي التحقق الثنائي.').message,
      );
    }
  }

  function handleOtpChange(index: number, rawValue: string) {
    const cleanDigits = rawValue.replace(/\D/g, '');

    if (cleanDigits.length > 1) {
      const next = cleanDigits.slice(0, 6);
      setCode(next);
      const focusTarget = Math.min(next.length, 5);
      otpInputRefs.current[focusTarget]?.focus();
      return;
    }

    const padded = Array.from({ length: 6 }, (_, i) => code[i] ?? '');
    padded[index] = cleanDigits;
    const joined = padded.join('').replace(/\s/g, '').slice(0, 6);
    setCode(joined);

    if (cleanDigits && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index: number, key: string) {
    const currentChar = code[index] ?? '';
    if (key === 'Backspace' && !currentChar && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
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

  const digits = Array.from({ length: 6 }, (_, i) => code[i] ?? '');
  const formattedCountdown = `00:${String(countdown).padStart(2, '0')}`;

  return (
    <div className="nataj-botanical-page nataj-2fa-page">
      <BotanicalCorners />

      <div className="nataj-2fa-top-bar">
        <Link
          to="/profile"
          className="nataj-round-back-btn"
          aria-label="العودة"
          title="العودة إلى الملف الشخصي"
        >
          <ChevronLeftIcon size={24} />
        </Link>
      </div>

      <main className="nataj-page-container nataj-2fa-main">
        <div className="nataj-2fa-stack">
          <AdminShieldEmblem />

          <h1>التحقق من الهوية الثنائي</h1>

          <p className="nataj-2fa-subtitle">
            {isTwoFactorEnabled
              ? 'أدخل الرمز المكون من 6 أرقام من تطبيق المصادقة (Google Authenticator / Authy) للعبور إلى لوحة الإدارة.'
              : 'حسابك الإداري يحتاج إلى تفعيل المصادقة الثنائية (TOTP) لأول مرة قبل الدخول إلى لوحة الإدارة.'}
          </p>

          {infoMessage ? (
            <div className="form-banner-info" style={{ width: '100%', textAlign: 'start' }} role="status">
              {infoMessage}
            </div>
          ) : null}

          {submitError ? (
            <div className="form-banner-error" style={{ width: '100%', textAlign: 'start' }} role="alert">
              {submitError}
            </div>
          ) : null}

          {!isTwoFactorEnabled && !setupData ? (
            <button
              type="button"
              className="nataj-primary-pill-btn"
              disabled={isBusy}
              onClick={() => void handleSetupClick()}
            >
              {setupMutation.isPending
                ? 'جاري توليد المفتاح...'
                : 'تجهيز المصادقة الثنائية لأول مرة'}
            </button>
          ) : null}

          {setupData ? (
            <div
              className="invitation-details-grid"
              style={{ width: '100%', textAlign: 'start' }}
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

          {(isTwoFactorEnabled || setupData) ? (
            <form
              className="nataj-2fa-form"
              onSubmit={(event) => void handleSubmit(event)}
              noValidate
            >
              <label htmlFor="admin_2fa_code" className="sr-only">
                رمز المصادقة (6 أرقام)
              </label>

              <div
                dir="ltr"
                role="group"
                aria-label="رمز التحقق المكون من 6 أرقام"
                className="nataj-otp-grid"
              >
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      otpInputRefs.current[index] = el;
                    }}
                    id={index === 0 ? 'admin_2fa_code' : undefined}
                    type="text"
                    inputMode="numeric"
                    autoFocus={index === 0}
                    aria-label={
                      index === 0 ? 'رمز المصادقة (6 أرقام)' : `الرقم ${index + 1}`
                    }
                    className={`nataj-otp-box${digit ? ' filled' : ''}`}
                    value={digit}
                    disabled={isBusy}
                    onChange={(event) => handleOtpChange(index, event.target.value)}
                    onKeyDown={(event) => handleOtpKeyDown(index, event.key)}
                  />
                ))}
              </div>

              {fieldErrors.code ? (
                <span className="field-error" role="alert">
                  {fieldErrors.code}
                </span>
              ) : null}

              {isTwoFactorEnabled ? (
                <div className="nataj-2fa-timer-wrap">
                  <div className="nataj-2fa-timer-pill">
                    <ClockIcon size={18} />
                    <span>{countdown > 0 ? formattedCountdown : 'جاهز'}</span>
                  </div>
                  <p className="nataj-2fa-timer-note">
                    {challengeId
                      ? `التحدي النشط رقم #${challengeId} — أدخل رمز المصادقة الآن.`
                      : 'اضغط على الزر أدناه لإنشاء تحدي تحقق عند الحاجة.'}
                  </p>
                </div>
              ) : null}

              {isTwoFactorEnabled ? (
                <div className="nataj-2fa-or-divider">
                  <span aria-hidden="true" />
                  <span>أو</span>
                  <span aria-hidden="true" />
                </div>
              ) : null}

              <div className="nataj-2fa-actions">
                {isTwoFactorEnabled ? (
                  <button
                    type="button"
                    className="nataj-sage-pill nataj-2fa-btn-full"
                    disabled={isBusy || countdown > 0}
                    onClick={() => void handleStartChallenge()}
                  >
                    <MailIcon size={18} />
                    <span>
                      {challengeMutation.isPending
                        ? 'جاري إنشاء التحدي...'
                        : challengeId === null
                          ? 'إنشاء تحدي تحقق'
                          : 'إرسال تحدي جديد'}
                    </span>
                  </button>
                ) : null}

                <button
                  type="submit"
                  className="nataj-olive-pill nataj-2fa-btn-full"
                  disabled={isBusy}
                >
                  {isBusy
                    ? 'جاري التحقق...'
                    : isTwoFactorEnabled
                      ? 'تأكيد والدخول للوحة الإدارة'
                      : 'تفعيل 2FA والدخول للوحة الإدارة'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </main>
    </div>
  );
}
