import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  EyeIcon,
  LammaLogo,
  LockIcon,
  MailIcon,
  OliveSprigIcon,
} from '../components/AppIcons';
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

export function LoginPage() {
  const { isAuthenticated, user, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const state = (location.state as LoginLocationState | null) ?? null;
  const requestedPath = state?.from?.pathname;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: login,
  });

  if (isAuthenticated && user) {
    const wantsAdmin = requestedPath?.startsWith('/admin');
    const canEnterAdmin = user.isSuperuser || user.adminPermissions.length > 0;

    if (wantsAdmin && canEnterAdmin && !user.adminTwoFactorVerified) {
      return <Navigate to="/admin/2fa" replace />;
    }

    return <Navigate to={requestedPath || '/'} replace />;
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
    <section className="auth-hero-container">
      <div className="auth-hero-banner">
        <LammaLogo />
      </div>

      <div className="auth-sheet">
        <div className="auth-sheet-handle" aria-hidden="true" />
        <div className="auth-skip-row">
          <Link to="/" className="auth-skip-link">
            &lt; تخطي
          </Link>
        </div>

        <h1 className="auth-title">تسجيل الدخول</h1>
        <p className="auth-subtitle">مرحبًا بك في لمّة — سعداء بعودتك مجددًا</p>

        <div className="botanical-divider" aria-hidden="true">
          <OliveSprigIcon size={18} />
        </div>

        {state?.successMessage ? (
          <div className="form-banner-success" role="status">
            {state.successMessage}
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
            <label htmlFor="login_email">البريد الإلكتروني</label>
            <div className="pill-input-wrap">
              <span className="pill-input-icon">
                <MailIcon size={18} />
              </span>
              <input
                id="login_email"
                name="email"
                type="email"
                dir="ltr"
                value={email}
                disabled={loginMutation.isPending}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
              />
            </div>
            {fieldErrors.email ? (
              <p className="field-error" role="alert">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="login_password">كلمة المرور</label>
            <div className="pill-input-wrap has-end-action">
              <span className="pill-input-icon">
                <LockIcon size={18} />
              </span>
              <input
                id="login_password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                disabled={loginMutation.isPending}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="pill-input-action"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                <EyeIcon off={!showPassword} size={18} />
              </button>
            </div>
            {fieldErrors.password ? (
              <p className="field-error" role="alert">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <span>تذكرني</span>
          </label>

          <button
            type="submit"
            className="btn-primary"
            disabled={loginMutation.isPending}
          >
            {loginMutation.isPending ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
          </button>
        </form>

        <p className="form-footer-links">
          ليس لديك حساب؟ <Link to="/register">إنشاء حساب</Link>
        </p>
      </div>
    </section>
  );
}