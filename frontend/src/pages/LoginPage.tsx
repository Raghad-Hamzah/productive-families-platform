import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { EyeIcon, LockIcon, MailIcon } from '../components/AppIcons';
import { markGuestAuthDismissed } from '../app/guestGate';
import { AuthModalShell } from '../components/AuthModalShell';
import { loginSchema } from '../schemas/authSchemas';
import { getMe, login } from '../services/authService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

type LoginLocationState = {
  from?: {
    pathname?: string;
  };
  successMessage?: string;
};

type LoginPageProps = {
  isGateOverlay?: boolean;
  onDismissGate?: () => void;
};

export function LoginPage({
  isGateOverlay = false,
  onDismissGate,
}: LoginPageProps) {
  const { isAuthenticated, user, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const state = (location.state as LoginLocationState | null) ?? null;
  const requestedPath = state?.from?.pathname;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: login,
  });

  if (isAuthenticated && user && !isGateOverlay) {
    const wantsAdmin = requestedPath?.startsWith('/admin');
    const canEnterAdmin = user.isSuperuser || user.adminPermissions.length > 0;

    if (wantsAdmin && canEnterAdmin && !user.adminTwoFactorVerified) {
      return <Navigate to="/admin/2fa" replace />;
    }

    return <Navigate to={requestedPath || '/'} replace />;
  }

  function handleDismiss() {
    markGuestAuthDismissed();
    if (onDismissGate) {
      onDismissGate();
      return;
    }
    navigate('/');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = loginSchema.safeParse({
      email,
      password,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      const result = await loginMutation.mutateAsync({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      const me = result.me ?? (await getMe());
      signIn(me.sessionUser, me);

      if (isGateOverlay && onDismissGate) {
        onDismissGate();
        return;
      }

      const canEnterAdmin =
        me.sessionUser.isSuperuser ||
        me.sessionUser.adminPermissions.length > 0;
      const wantsAdmin = requestedPath?.startsWith('/admin');

      if (wantsAdmin && canEnterAdmin && !me.sessionUser.adminTwoFactorVerified) {
        navigate('/admin/2fa', { replace: true });
        return;
      }

      navigate(requestedPath || '/', { replace: true });
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر تسجيل الدخول، يرجى التحقق من البيانات.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  return (
    <AuthModalShell
      variant="login"
      title="تسجيل الدخول"
      headingId="login-heading"
      showBackdrop={!isGateOverlay}
      onDismiss={handleDismiss}
    >
      {state?.successMessage ? (
        <div className="form-banner-success nataj-modal-banner" role="status">
          {state.successMessage}
        </div>
      ) : null}

      {submitError ? (
        <div className="form-banner-error nataj-modal-banner" role="alert">
          {submitError}
        </div>
      ) : null}

      <form
        className="nataj-auth-form"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <div className="nataj-auth-field">
          <label htmlFor="login_email" className="nataj-auth-label">
            البريد الإلكتروني
          </label>
          <div className="nataj-rect-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <MailIcon size={20} />
            </span>
            <input
              id="login_email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              disabled={loginMutation.isPending}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="أدخل بريدك الإلكتروني"
            />
          </div>
          {fieldErrors.email ? (
            <p className="field-error" role="alert">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="nataj-auth-field">
          <label htmlFor="login_password" className="nataj-auth-label">
            كلمة المرور
          </label>
          <div className="nataj-rect-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <LockIcon size={20} />
            </span>
            <input
              id="login_password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              disabled={loginMutation.isPending}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="أدخل كلمة المرور"
            />
            <button
              type="button"
              className="nataj-eye-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
              }
              aria-pressed={showPassword}
            >
              <EyeIcon off={!showPassword} size={20} />
            </button>
          </div>
          {fieldErrors.password ? (
            <p className="field-error" role="alert">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          className="nataj-auth-submit"
          aria-label="تسجيل الدخول"
          disabled={loginMutation.isPending}
        >
          {loginMutation.isPending ? 'جارٍ الدخول...' : 'دخول'}
        </button>

        <div className="nataj-auth-oauth-wrap">
          <div className="nataj-auth-oauth-divider">
            <span>أو</span>
          </div>
          <button
            type="button"
            className="nataj-auth-google-btn"
            disabled
            aria-disabled="true"
            title="غير متاح في هذا الإصدار"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>المتابعة مع جوجل</span>
            <span className="nataj-disabled-chip">غير متاح في هذا الإصدار</span>
          </button>
        </div>
      </form>

      <p className="nataj-auth-switch">
        <span>ليس لديك حساب؟</span>{' '}
        <Link to="/register" onClick={onDismissGate}>
          إنشاء حساب
        </Link>
      </p>
    </AuthModalShell>
  );
}
