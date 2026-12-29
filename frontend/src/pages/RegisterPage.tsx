import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  EyeIcon,
  LockIcon,
  MailIcon,
  UserIcon,
} from '../components/AppIcons';
import { markGuestAuthDismissed } from '../app/guestGate';
import { AuthModalShell } from '../components/AuthModalShell';
import { GoogleAuthButton } from '../components/GoogleAuthButton';
import { LocationFields } from '../components/LocationFields';
import { registerSchema } from '../schemas/authSchemas';
import { getMe, register } from '../services/authService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function RegisterPage() {
  const { isAuthenticated, signIn } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [governorateId, setGovernorateId] = useState(0);
  const [districtId, setDistrictId] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const registerMutation = useMutation({
    mutationFn: register,
  });

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  function handleDismiss() {
    markGuestAuthDismissed();
    navigate('/');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    if (!acceptedTerms) {
      setSubmitError(
        'يرجى الموافقة على الشروط والأحكام وسياسة الخصوصية للمتابعة.',
      );
      return;
    }

    const parsed = registerSchema.safeParse({
      full_name: fullName,
      email,
      password,
      confirm_password: confirmPassword,
      governorate_id: governorateId,
      district_id: districtId,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    const cleanedUsername = username.trim().replace(/^@/, '');
    if (cleanedUsername && !/^[a-zA-Z0-9_]{3,30}$/.test(cleanedUsername)) {
      setFieldErrors({
        username: 'اسم المستخدم يجب أن يكون من 3 إلى 30 حرفًا (أحرف إنجليزية وأرقام و_ فقط).',
      });
      return;
    }

    setFieldErrors({});

    try {
      const result = await registerMutation.mutateAsync({
        full_name: parsed.data.full_name,
        email: parsed.data.email,
        password: parsed.data.password,
        district_id: parsed.data.district_id,
        ...(cleanedUsername ? { username: cleanedUsername } : {}),
      });

      if (result.accessToken) {
        const me = result.me ?? (await getMe());
        signIn(me.sessionUser, me);
        navigate('/', { replace: true });
        return;
      }

      navigate('/login', {
        replace: true,
        state: {
          successMessage: 'تم إنشاء الحساب بنجاح، يمكنكِ تسجيل الدخول الآن.',
        },
      });
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر إنشاء الحساب، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  return (
    <AuthModalShell
      variant="register"
      title="إنشاء حساب"
      headingId="register-heading"
      showOliveDivider
      onDismiss={handleDismiss}
    >
      {submitError ? (
        <div className="form-banner-error nataj-modal-banner" role="alert">
          {submitError}
        </div>
      ) : null}

      <form
        className="nataj-auth-form is-compact"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <div className="nataj-auth-field">
          <div className="nataj-pill-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <UserIcon size={18} />
            </span>
            <input
              id="full_name"
              name="full_name"
              type="text"
              autoComplete="name"
              aria-label="الاسم الكامل"
              value={fullName}
              disabled={registerMutation.isPending}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="الاسم الكامل"
            />
          </div>
          {fieldErrors.full_name ? (
            <p className="field-error" role="alert">
              {fieldErrors.full_name}
            </p>
          ) : null}
        </div>

        <div className="nataj-auth-field">
          <div className="nataj-pill-input">
            <span className="nataj-input-icon" aria-hidden="true">
              @
            </span>
            <input
              id="register_username"
              name="username"
              type="text"
              dir="ltr"
              aria-label="اسم المستخدم (اختياري)"
              value={username}
              disabled={registerMutation.isPending}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="اسم المستخدم (اختياري، مثال: sara_ye)"
            />
          </div>
          {fieldErrors.username ? (
            <p className="field-error" role="alert">
              {fieldErrors.username}
            </p>
          ) : null}
        </div>

        <div className="nataj-auth-field">
          <div className="nataj-pill-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <MailIcon size={18} />
            </span>
            <input
              id="email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              aria-label="البريد الإلكتروني"
              value={email}
              disabled={registerMutation.isPending}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="البريد الإلكتروني"
            />
          </div>
          {fieldErrors.email ? (
            <p className="field-error" role="alert">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="nataj-auth-field">
          <div className="nataj-pill-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <LockIcon size={18} />
            </span>
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              aria-label="كلمة المرور"
              value={password}
              disabled={registerMutation.isPending}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="كلمة المرور"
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
              <EyeIcon off={!showPassword} size={18} />
            </button>
          </div>
          {fieldErrors.password ? (
            <p className="field-error" role="alert">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <div className="nataj-auth-field">
          <div className="nataj-pill-input">
            <span className="nataj-input-icon" aria-hidden="true">
              <LockIcon size={18} />
            </span>
            <input
              id="confirm_password"
              name="confirm_password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              aria-label="تأكيد كلمة المرور"
              value={confirmPassword}
              disabled={registerMutation.isPending}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="تأكيد كلمة المرور"
            />
            <button
              type="button"
              className="nataj-eye-btn"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword
                  ? 'إخفاء تأكيد كلمة المرور'
                  : 'إظهار تأكيد كلمة المرور'
              }
              aria-pressed={showConfirmPassword}
            >
              <EyeIcon off={!showConfirmPassword} size={18} />
            </button>
          </div>
          {fieldErrors.confirm_password ? (
            <p className="field-error" role="alert">
              {fieldErrors.confirm_password}
            </p>
          ) : null}
        </div>

        <div className="nataj-register-locations">
          <LocationFields
            governorateId={governorateId}
            districtId={districtId}
            governorateError={fieldErrors.governorate_id}
            districtError={fieldErrors.district_id}
            disabled={registerMutation.isPending}
            onGovernorateChange={(nextGovernorateId) => {
              setGovernorateId(nextGovernorateId);
              setDistrictId(0);
            }}
            onDistrictChange={setDistrictId}
          />
        </div>

        <label className="nataj-terms-row">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(event) => setAcceptedTerms(event.target.checked)}
          />
          <span>
            أوافق على <strong>الشروط والأحكام</strong>{' '}
            <u>وسياسة الخصوصية</u>
          </span>
        </label>

        <button
          type="submit"
          className="nataj-auth-submit is-register-btn"
          aria-label="إنشاء الحساب"
          disabled={registerMutation.isPending}
        >
          {registerMutation.isPending ? 'جارٍ إنشاء الحساب...' : 'إنشاء حساب'}
        </button>

        <div className="nataj-auth-oauth-wrap">
          <div className="nataj-auth-oauth-divider">
            <span>أو</span>
          </div>
          <GoogleAuthButton
            disabled={registerMutation.isPending}
            onError={setSubmitError}
            onSuccess={(me) => {
              signIn(me.sessionUser, me);
              navigate('/', { replace: true });
            }}
          />
        </div>
      </form>

      <p className="nataj-auth-switch">
        <span>لديك حساب بالفعل؟</span>{' '}
        <Link to="/login">تسجيل الدخول</Link>
      </p>
    </AuthModalShell>
  );
}
