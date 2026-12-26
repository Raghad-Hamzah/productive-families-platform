import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LockIcon, MailIcon } from '../components/AppIcons';
import { AuthModalShell } from '../components/AuthModalShell';
import {
  confirmPasswordReset,
  requestPasswordReset,
} from '../services/authService';
import { extractSubmissionError } from '../utils/formErrors';

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const requestMutation = useMutation({
    mutationFn: () => requestPasswordReset(email),
    onSuccess: () => {
      setErrorMsg(null);
      setInfoMsg(
        'تم إرسال رمز التحقق المكوّن من 6 أرقام إلى بريدك الإلكتروني.',
      );
      setStep('confirm');
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر إرسال رمز الاستعادة حاليًا.').message,
      );
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () =>
      confirmPasswordReset({
        email,
        otp_code: otpCode,
        new_password: newPassword,
        totp_code: totpCode.trim() || undefined,
      }),
    onSuccess: () => {
      navigate('/login', {
        replace: true,
        state: {
          successMessage:
            'تم تحديث كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.',
        },
      });
    },
    onError: (err) => {
      setErrorMsg(
        extractSubmissionError(err, 'تعذر تأكيد استعادة كلمة المرور.').message,
      );
    },
  });

  function handleRequestSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني المسجّل.');
      return;
    }
    requestMutation.mutate();
  }

  function handleConfirmSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (otpCode.trim().length < 6) {
      setErrorMsg('يرجى إدخال رمز التحقق المكوّن من 6 أرقام.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }
    confirmMutation.mutate();
  }

  return (
    <AuthModalShell
      variant="login"
      title="استعادة كلمة المرور"
      headingId="forgot-password-heading"
      showBackdrop
      onDismiss={() => navigate('/login')}
    >
      {infoMsg ? (
        <div className="form-banner-success nataj-modal-banner" role="status">
          {infoMsg}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="form-banner-error nataj-modal-banner" role="alert">
          {errorMsg}
        </div>
      ) : null}

      {step === 'request' ? (
        <form className="nataj-auth-form" onSubmit={handleRequestSubmit} noValidate>
          <div className="nataj-auth-field">
            <label htmlFor="fp_email" className="nataj-auth-label">
              البريد الإلكتروني المسجّل
            </label>
            <div className="nataj-rect-input">
              <span className="nataj-input-icon" aria-hidden="true">
                <MailIcon size={20} />
              </span>
              <input
                id="fp_email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@email.com"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="nataj-auth-submit"
            disabled={requestMutation.isPending}
          >
            {requestMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال رمز التحقق'}
          </button>

          <p className="nataj-auth-footer-link">
            تذكرت كلمة المرور؟ <Link to="/login">العودة لتسجيل الدخول</Link>
          </p>
        </form>
      ) : (
        <form className="nataj-auth-form" onSubmit={handleConfirmSubmit} noValidate>
          <div className="nataj-auth-field">
            <label htmlFor="fp_otp" className="nataj-auth-label">
              رمز التحقق البريدي (6 أرقام)
            </label>
            <div className="nataj-rect-input">
              <input
                id="fp_otp"
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                required
              />
            </div>
          </div>

          <div className="nataj-auth-field">
            <label htmlFor="fp_new_pass" className="nataj-auth-label">
              كلمة المرور الجديدة
            </label>
            <div className="nataj-rect-input">
              <span className="nataj-input-icon" aria-hidden="true">
                <LockIcon size={20} />
              </span>
              <input
                id="fp_new_pass"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="8 أحرف على الأقل"
                required
              />
            </div>
          </div>

          <div className="nataj-auth-field">
            <label htmlFor="fp_confirm_pass" className="nataj-auth-label">
              تأكيد كلمة المرور الجديدة
            </label>
            <div className="nataj-rect-input">
              <span className="nataj-input-icon" aria-hidden="true">
                <LockIcon size={20} />
              </span>
              <input
                id="fp_confirm_pass"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد إدخال كلمة المرور"
                required
              />
            </div>
          </div>

          <div className="nataj-auth-field">
            <label htmlFor="fp_totp" className="nataj-auth-label">
              رمز التحقق الثنائي 2FA (اختياري إذا كان مفعّلًا)
            </label>
            <div className="nataj-rect-input">
              <input
                id="fp_totp"
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6 أرقام من تطبيق المصادقة"
              />
            </div>
          </div>

          <button
            type="submit"
            className="nataj-auth-submit"
            disabled={confirmMutation.isPending}
          >
            {confirmMutation.isPending
              ? 'جارٍ الحفظ...'
              : 'تعيين كلمة المرور الجديدة'}
          </button>
        </form>
      )}
    </AuthModalShell>
  );
}
