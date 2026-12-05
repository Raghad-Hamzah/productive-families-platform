import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../app/useAuth';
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

type ProfileFormProps = {
  activeProfile: AuthMeProfile;
  onUpdated: (updated: AuthMeProfile) => void;
};

function ProfileForm({ activeProfile, onUpdated }: ProfileFormProps) {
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
    <section className="form-card">
      <h1>الملف الشخصي</h1>
      <p className="form-subtitle">
        يمكنك تحديث اسمك الكامل وموقعك الجغرافي من هنا.
      </p>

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

      <form className="form-stack" onSubmit={(e) => void handleSubmit(e)} noValidate>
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
          <input
            id="profile_full_name"
            name="full_name"
            type="text"
            value={fullName}
            disabled={updateMutation.isPending}
            onChange={(event) => setFullName(event.target.value)}
          />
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

        <button
          type="submit"
          className="btn-primary"
          disabled={updateMutation.isPending}
        >
          {updateMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
        </button>
      </form>
    </section>
  );
}

export function ProfilePage() {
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
    return <LoadingState label="جارٍ تحميل الملف الشخصي..." />;
  }

  if (meQuery.isError && !activeProfile) {
    return (
      <ErrorState
        message="تعذر تحميل بيانات الملف الشخصي."
        onRetry={() => {
          void meQuery.refetch();
        }}
      />
    );
  }

  if (!activeProfile) {
    return <LoadingState label="جارٍ تجهيز الملف الشخصي..." />;
  }

  return (
    <ProfileForm
      key={activeProfile.id}
      activeProfile={activeProfile}
      onUpdated={setSessionProfile}
    />
  );
}