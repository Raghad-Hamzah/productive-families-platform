import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LockIcon, NatajBrandMark } from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import {
  confirmAdminPasswordReset,
  requestAdminPasswordReset,
  setupAdminPassword,
  verifyAdminPassword,
} from '../services/adminService';
import { extractSubmissionError } from '../utils/formErrors';
import './storeManagement.css';

type SecurityView = 'verify' | 'setup' | 'forgot_request' | 'forgot_confirm';

export function AdminSecurityPage() {
  const {
    user,
    profile,
    setSessionProfile,
    markAdminPasswordVerified,
    refreshSession,
  } = useAuth();
  const navigate = useNavigate();

  const hasAdminAccess = Boolean(
    user && (user.isSuperuser || user.adminPermissions.length > 0),
  );
  const needsFirstSetup = Boolean(
    user?.isSuperuser && profile && !profile.hasAdminPassword,
  );

  const [view, setView] = useState<SecurityView>(() =>
    needsFirstSetup ? 'setup' : 'verify',
  );
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [requiresTotp, setRequiresTotp] = useState(
    Boolean(profile?.hasTwoFactorEnabled),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const verifyMutation = useMutation({
    mutationFn: () => verifyAdminPassword(password),
    onSuccess: async (res) => {
      if (res.me) {
        setSessionProfile(res.me);
      } else {
        markAdminPasswordVerified();
        await refreshSession().catch(() => null);
      }
      navigate('/admin', { replace: true });
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'كلمة مرور لوحة الإدارة غير صحيحة.').message,
      );
    },
  });

  const setupMutation = useMutation({
    mutationFn: () => setupAdminPassword(password),
    onSuccess: async (res) => {
      if (res.me) {
        setSessionProfile(res.me);
      } else {
        markAdminPasswordVerified(false);
        await refreshSession().catch(() => null);
      }
      navigate('/admin', { replace: true });
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر إعداد كلمة مرور لوحة الإدارة.').message,
      );
    },
  });

  const resetReqMutation = useMutation({
    mutationFn: requestAdminPasswordReset,
    onSuccess: (res) => {
      setErrorMsg(null);
      if (typeof res.requires_totp === 'boolean') {
        setRequiresTotp(res.requires_totp);
      }
      setInfoMsg(
        res.detail ||
          'تم إرسال رمز الأمان المكوّن من 6 أرقام إلى بريدك الإلكتروني.',
      );
      setView('forgot_confirm');
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر إرسال رمز الاستعادة حاليًا.').message,
      );
    },
  });

  const resetConfirmMutation = useMutation({
    mutationFn: () =>
      confirmAdminPasswordReset({
        otp_code: otpCode,
        ...(requiresTotp && totpCode.trim()
          ? { totp_code: totpCode.trim() }
          : {}),
        ...(!requiresTotp && accountPassword
          ? { account_password: accountPassword }
          : {}),
        new_password: password,
      }),
    onSuccess: async (res) => {
      if (res.me) {
        setSessionProfile(res.me);
      } else {
        markAdminPasswordVerified(false);
        await refreshSession().catch(() => null);
      }
      navigate('/admin', { replace: true });
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر استعادة كلمة مرور الإدارة.').message,
      );
    },
  });

  if (!hasAdminAccess) {
    return (
      <div className="nataj-botanical-page nataj-2fa-page">
        <BotanicalCorners />
        <main className="nataj-page-container nataj-2fa-main">
          <section className="dashboard-card" style={{ textAlign: 'center' }}>
            <NatajBrandMark size={48} showWordmark />
            <h1>دخول مقيّد</h1>
            <p className="form-subtitle">
              بوابة لوحة الإدارة مخصصة للمدير الرئيسي والمشرفين المصرح لهم فقط.
            </p>
            <Link to="/" className="btn-secondary">
              العودة للرئيسية
            </Link>
          </section>
        </main>
      </div>
    );
  }

  if (user?.adminPasswordVerified || user?.adminTwoFactorVerified) {
    return (
      <div className="nataj-botanical-page nataj-2fa-page">
        <BotanicalCorners />
        <main className="nataj-page-container nataj-2fa-main">
          <section className="dashboard-card" style={{ textAlign: 'center' }}>
            <NatajBrandMark size={48} showWordmark />
            <h1>تم توثيق جلسة الإدارة</h1>
            <Link to="/admin" className="btn-primary">
              الانتقال إلى لوحة الإدارة
            </Link>
          </section>
        </main>
      </div>
    );
  }

  function handleVerifySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (!password) {
      setErrorMsg('يرجى إدخال كلمة مرور لوحة الإدارة.');
      return;
    }
    verifyMutation.mutate();
  }

  function handleSetupSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8) {
      setErrorMsg('كلمة مرور لوحة الإدارة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPass) {
      setErrorMsg('تأكيد كلمة المرور غير متطابق.');
      return;
    }
    setupMutation.mutate();
  }

  function handleResetConfirmSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (otpCode.trim().length < 6) {
      setErrorMsg('يرجى إدخال رمز التحقق البريدي المكوّن من 6 أرقام.');
      return;
    }
    if (requiresTotp && totpCode.trim().length < 6) {
      setErrorMsg('يرجى إدخال رمز التحقق الثنائي 2FA من تطبيق المصادقة.');
      return;
    }
    if (!requiresTotp && !accountPassword) {
      setErrorMsg('يرجى إدخال كلمة مرور حسابك العادي كعامل تحقق ثانٍ.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPass) {
      setErrorMsg('تأكيد كلمة المرور غير متطابق.');
      return;
    }
    resetConfirmMutation.mutate();
  }

  return (
    <div className="nataj-botanical-page nataj-2fa-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-2fa-main">
        <section
          className="dashboard-card"
          style={{ maxWidth: '480px', margin: '0 auto' }}
        >
          <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
            <NatajBrandMark size={48} showWordmark />
            <h1 style={{ marginTop: '0.6rem', color: '#2f4329', fontSize: '1.35rem' }}>
              {view === 'setup'
                ? 'إعداد كلمة مرور لوحة الإدارة'
                : view === 'verify'
                  ? 'بوابة أمان لوحة الإدارة'
                  : 'استعادة كلمة مرور الإدارة'}
            </h1>
            <p className="form-subtitle">
              {view === 'setup'
                ? 'قم بإنشاء كلمة مرور مستقلة لحماية الدخول إلى لوحة الإدارة.'
                : view === 'verify'
                  ? 'أدخل كلمة مرور لوحة الإدارة للمتابعة.'
                  : 'يُستخدم رمز البريد الإلكتروني والتحقق الثنائي 2FA لتأمين استعادة كلمة مرور الإدارة.'}
            </p>
          </div>

          {infoMsg ? (
            <div className="form-banner-success" role="status">
              {infoMsg}
            </div>
          ) : null}

          {errorMsg ? (
            <div className="form-banner-error" role="alert">
              {errorMsg}
            </div>
          ) : null}

          {view === 'verify' ? (
            <form className="form-stack" onSubmit={handleVerifySubmit} noValidate>
              <div className="form-field">
                <label htmlFor="admin_gate_password">كلمة مرور لوحة الإدارة</label>
                <div className="nataj-rect-input">
                  <span className="nataj-input-icon" aria-hidden="true">
                    <LockIcon size={18} />
                  </span>
                  <input
                    id="admin_gate_password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="أدخل كلمة مرور لوحة الإدارة"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={verifyMutation.isPending}
                style={{ justifyContent: 'center', padding: '0.78rem' }}
              >
                {verifyMutation.isPending
                  ? 'جارٍ التحقق...'
                  : 'الدخول إلى لوحة الإدارة'}
              </button>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: '0.35rem',
                  fontSize: '0.88rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setPassword('');
                    setConfirmPass('');
                    setView('forgot_request');
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#3d6e4c',
                    fontWeight: 800,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  نسيت كلمة مرور الإدارة؟
                </button>
                <Link to="/profile" style={{ color: '#5b6157' }}>
                  العودة لحسابي
                </Link>
              </div>
            </form>
          ) : null}

          {view === 'setup' ? (
            <form className="form-stack" onSubmit={handleSetupSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="admin_setup_pass">كلمة مرور الإدارة الجديدة</label>
                <input
                  id="admin_setup_pass"
                  type="password"
                  className="nataj-pill-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="admin_setup_confirm">تأكيد كلمة المرور</label>
                <input
                  id="admin_setup_confirm"
                  type="password"
                  className="nataj-pill-input"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={setupMutation.isPending}
                style={{ justifyContent: 'center', padding: '0.78rem' }}
              >
                {setupMutation.isPending
                  ? 'جارٍ الحفظ...'
                  : 'حفظ والدخول للوحة الإدارة'}
              </button>
            </form>
          ) : null}

          {view === 'forgot_request' ? (
            <div className="form-stack">
              <p style={{ margin: 0, color: '#4b5046', fontSize: '0.9rem' }}>
                سنرسل رمز أمان مكوّنًا من 6 أرقام إلى بريدك الإلكتروني
                {profile?.email ? ` (${profile.email})` : ''}.
              </p>
              <button
                type="button"
                className="nataj-olive-pill"
                disabled={resetReqMutation.isPending}
                onClick={() => resetReqMutation.mutate()}
                style={{ justifyContent: 'center', padding: '0.78rem' }}
              >
                {resetReqMutation.isPending
                  ? 'جارٍ الإرسال...'
                  : 'إرسال رمز الأمان'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setView('verify')}
              >
                العودة لإدخال كلمة المرور
              </button>
            </div>
          ) : null}

          {view === 'forgot_confirm' ? (
            <form
              className="form-stack"
              onSubmit={handleResetConfirmSubmit}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="admin_reset_otp">
                  رمز التحقق البريدي (6 أرقام)
                </label>
                <input
                  id="admin_reset_otp"
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={6}
                  className="nataj-pill-input"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  required
                />
              </div>

              {requiresTotp ? (
                <div className="form-field">
                  <label htmlFor="admin_reset_totp">
                    رمز التحقق الثنائي 2FA (مطلوب)
                  </label>
                  <input
                    id="admin_reset_totp"
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={6}
                    className="nataj-pill-input"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="form-field">
                  <label htmlFor="admin_reset_account_pass">
                    كلمة مرور حسابك العادي (مطلوبة للتحقق)
                  </label>
                  <input
                    id="admin_reset_account_pass"
                    type="password"
                    className="nataj-pill-input"
                    placeholder="أدخل كلمة مرور تسجيل الدخول العادية"
                    value={accountPassword}
                    onChange={(e) => setAccountPassword(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="admin_reset_new_pass">
                  كلمة مرور الإدارة الجديدة
                </label>
                <input
                  id="admin_reset_new_pass"
                  type="password"
                  className="nataj-pill-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="admin_reset_confirm_pass">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  id="admin_reset_confirm_pass"
                  type="password"
                  className="nataj-pill-input"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={resetConfirmMutation.isPending}
                style={{ justifyContent: 'center', padding: '0.78rem' }}
              >
                {resetConfirmMutation.isPending
                  ? 'جارٍ التحديث...'
                  : 'تعيين كلمة المرور والدخول للوحة الإدارة'}
              </button>
            </form>
          ) : null}
        </section>
      </main>
    </div>
  );
}
