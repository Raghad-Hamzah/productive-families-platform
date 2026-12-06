import { useMutation } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { OliveSprigIcon, PinIcon, StoreIcon } from '../components/AppIcons';
import { LocationFields } from '../components/LocationFields';
import { storeFormSchema } from '../schemas/storeSchemas';
import { createStore } from '../services/storesService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function CreateStorePage() {
  const { refreshSession } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [governorateId, setGovernorateId] = useState(0);
  const [districtId, setDistrictId] = useState(0);
  const [address, setAddress] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: createStore,
  });

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
    setter: (file: File | null) => void,
  ) {
    const file = event.target.files?.[0] ?? null;
    setter(file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = storeFormSchema.safeParse({
      name,
      description,
      governorate_id: governorateId,
      district_id: districtId,
      address,
      logo: logoFile ?? undefined,
      cover_image: coverFile ?? undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      await createMutation.mutateAsync({
        name: parsed.data.name,
        description: parsed.data.description,
        district_id: parsed.data.district_id,
        address: parsed.data.address,
        logo: parsed.data.logo,
        cover_image: parsed.data.cover_image,
      });

      await refreshSession();
      navigate('/store', {
        replace: true,
        state: {
          successMessage:
            'تم إرسال طلب فتح المتجر بنجاح بحالة قيد المراجعة. يمكنك الآن رفع وثائق التحقق من لوحة المتجر.',
        },
      });
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر إنشاء المتجر، يرجى التحقق من البيانات والمحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  return (
    <section className="form-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>إنشاء متجر جديد</h1>
        <Link to="/stores" className="auth-skip-link">
          إلغاء
        </Link>
      </div>
      <p className="form-subtitle">
        املئي البيانات التالية لإنشاء متجرك، وبعد الإنشاء يمكنكِ رفع وثائق التحقق من لوحة المتجر.
      </p>

      <div className="botanical-divider" aria-hidden="true">
        <OliveSprigIcon size={18} />
      </div>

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
          <label htmlFor="store_name">اسم المتجر *</label>
          <div className="pill-input-wrap">
            <span className="pill-input-icon">
              <StoreIcon size={18} />
            </span>
            <input
              id="store_name"
              name="name"
              type="text"
              value={name}
              disabled={createMutation.isPending}
              onChange={(event) => setName(event.target.value)}
              placeholder="أدخلي اسم متجرك"
            />
          </div>
          {fieldErrors.name ? (
            <p className="field-error" role="alert">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="store_description">وصف المتجر</label>
          <textarea
            id="store_description"
            name="description"
            rows={3}
            maxLength={2000}
            value={description}
            disabled={createMutation.isPending}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="أخبرينا عن متجرك وما يميزه..."
          />
          <small style={{ color: 'var(--text-muted)', paddingInlineStart: '0.5rem' }}>
            {description.length}/2000
          </small>
          {fieldErrors.description ? (
            <p className="field-error" role="alert">
              {fieldErrors.description}
            </p>
          ) : null}
        </div>

        <LocationFields
          governorateId={governorateId}
          districtId={districtId}
          governorateError={fieldErrors.governorate_id}
          districtError={fieldErrors.district_id}
          disabled={createMutation.isPending}
          onGovernorateChange={(nextGovernorateId) => {
            setGovernorateId(nextGovernorateId);
            setDistrictId(0);
          }}
          onDistrictChange={setDistrictId}
        />

        <div className="form-field">
          <label htmlFor="store_address">العنوان التفصيلي</label>
          <div className="pill-input-wrap">
            <span className="pill-input-icon">
              <PinIcon size={18} />
            </span>
            <input
              id="store_address"
              name="address"
              type="text"
              value={address}
              disabled={createMutation.isPending}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="مثال: حي الجامعة — جوار مسجد..."
            />
          </div>
          {fieldErrors.address ? (
            <p className="field-error" role="alert">
              {fieldErrors.address}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="store_logo">شعار المتجر (اختياري — JPG/PNG/WebP)</label>
          <div className="upload-box">
            <input
              id="store_logo"
              name="logo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={createMutation.isPending}
              onChange={(event) => handleFileChange(event, setLogoFile)}
            />
            {logoFile ? <small>تم اختيار: {logoFile.name}</small> : null}
          </div>
          {fieldErrors.logo ? (
            <p className="field-error" role="alert">
              {fieldErrors.logo}
            </p>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="store_cover">صورة الغلاف (اختياري — JPG/PNG/WebP)</label>
          <div className="upload-box">
            <input
              id="store_cover"
              name="cover_image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={createMutation.isPending}
              onChange={(event) => handleFileChange(event, setCoverFile)}
            />
            {coverFile ? <small>تم اختيار: {coverFile.name}</small> : null}
          </div>
          {fieldErrors.cover_image ? (
            <p className="field-error" role="alert">
              {fieldErrors.cover_image}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          className="btn-primary"
          disabled={createMutation.isPending}
        >
          {createMutation.isPending ? 'جارٍ إرسال الطلب...' : 'إرسال طلب فتح المتجر'}
        </button>
      </form>
    </section>
  );
}