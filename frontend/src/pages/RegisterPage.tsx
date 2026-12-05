import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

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

    setFieldErrors({});

    try {
      const result = await registerMutation.mutateAsync({
        full_name: parsed.data.full_name,
        email: parsed.data.email,
        password: parsed.data.password,
        district_id: parsed.data.district_id,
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
    <section className="form-card">
      <h1>إنشاء حساب جديد</h1>
      <p className="form-subtitle">
        سجّل بحساب موحد للتسوق أو لفتح متجرك وإدارته لاحقًا.
      </p>

      {submitError ? (
        <div className="form-banner-error" role="alert">
          {submitError}
        </div>
      ) : null}

      <form className="form-stack" onSubmit={(e) => void handleSubmit(e)} noValidate>
        <div className="form-field">
          <label htmlFor="full_name">الاسم الكامل</label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            value={fullName}
            disabled={registerMutation.isPending}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="مثال: عذاري عصام القفاف"
          />
          {fieldErrors.full_name ? (
            <p className="field-error" role="alert">
              {fieldErrors.full_name}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="email">البريد الإلكتروني</label>
          <input
            id="email"
            name="email"
            type="email"
            dir="ltr"
            value={email}
            disabled={registerMutation.isPending}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
          {fieldErrors.email ? (
            <p className="field-error" role="alert">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="password">كلمة المرور</label>
          <input
            id="password"
            name="password"
            type="password"
            value={password}
            disabled={registerMutation.isPending}
            onChange={(event) => setPassword(event.target.value)}
          />
          {fieldErrors.password ? (
            <p className="field-error" role="alert">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="confirm_password">تأكيد كلمة المرور</label>
          <input
            id="confirm_password"
            name="confirm_password"
            type="password"
            value={confirmPassword}
            disabled={registerMutation.isPending}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          {fieldErrors.confirm_password ? (
            <p className="field-error" role="alert">
              {fieldErrors.confirm_password}
            </p>
          ) : null}
        </div>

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

        <button
          type="submit"
          className="btn-primary"
          disabled={registerMutation.isPending}
        >
          {registerMutation.isPending ? 'جارٍ إنشاء الحساب...' : 'إنشاء الحساب'}
        </button>
      </form>

      <p className="form-footer-links">
        لديك حساب بالفعل؟ <Link to="/login">تسجيل الدخول</Link>
      </p>
    </section>
  );
}