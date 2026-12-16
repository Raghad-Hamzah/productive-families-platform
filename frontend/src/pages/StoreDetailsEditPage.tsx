import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  ChevronLeftIcon,
  DocumentIcon,
  PencilIcon,
  PinIcon,
  SaveIcon,
  StoreIcon,
  UploadCloudIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { storeFormSchema } from '../schemas/storeSchemas';
import { updateStore, type StoreDetails } from '../services/storesService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';

function StoreDetailsEditForm({
  store,
  onSaved,
  onCancel,
}: {
  store: StoreDetails;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(store.name);
  const [description, setDescription] = useState(store.description ?? '');
  const [governorateId, setGovernorateId] = useState(store.governorate_id ?? 0);
  const [districtId, setDistrictId] = useState(store.district_id);
  const [address, setAddress] = useState(store.address ?? '');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateStore>[1]) =>
      updateStore(store.id, payload),
  });

  const logoPreviewUrl = useMemo(() => {
    if (!logoFile || typeof URL.createObjectURL !== 'function') {
      return store.logo;
    }
    return URL.createObjectURL(logoFile);
  }, [logoFile, store.logo]);

  useEffect(() => {
    return () => {
      if (logoFile && logoPreviewUrl && logoPreviewUrl !== store.logo) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoFile, logoPreviewUrl, store.logo]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSuccessMessage(null);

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
      await updateMutation.mutateAsync({
        name: parsed.data.name,
        description: parsed.data.description,
        district_id: parsed.data.district_id,
        address: parsed.data.address,
        logo: parsed.data.logo,
        cover_image: parsed.data.cover_image,
      });
      await onSaved();
      setLogoFile(null);
      setCoverFile(null);
      setSuccessMessage('تم تحديث بيانات المتجر بنجاح.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر تحديث بيانات المتجر، يرجى المحاولة مرة أخرى.',
      );
      setSubmitError(parsedError.message);
      setFieldErrors(parsedError.fieldErrors);
    }
  }

  return (
    <form
      className="nataj-edit-card"
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
    >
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

      <div className="nataj-edit-grid">
        <section aria-label="صورة المتجر" className="nataj-photo-panel">
          <div className="nataj-photo-panel-head">
            <StoreIcon size={22} />
            <h2>صورة المتجر</h2>
          </div>

          <div className="nataj-photo-dropzone">
            <div className="nataj-photo-circle-wrap">
              {logoPreviewUrl ? (
                <img
                  src={logoPreviewUrl}
                  alt={`شعار ${name || store.name}`}
                  className="nataj-photo-circle-img"
                />
              ) : (
                <div className="nataj-photo-circle-fallback">
                  {(name || store.name).trim().charAt(0) || 'م'}
                </div>
              )}

              <button
                type="button"
                aria-label="تعديل صورة المتجر"
                title="تعديل صورة المتجر"
                className="nataj-photo-edit-fab"
                onClick={() => logoInputRef.current?.click()}
              >
                <PencilIcon size={18} />
              </button>
            </div>

            <input
              ref={logoInputRef}
              id="edit_store_logo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setLogoFile(event.target.files?.[0] ?? null)
              }
            />

            <button
              type="button"
              className="nataj-photo-upload-btn"
              onClick={() => logoInputRef.current?.click()}
            >
              <UploadCloudIcon size={20} />
              <span>رفع صورة جديدة</span>
            </button>

            <p className="nataj-photo-hint">الصورة الموصى بها: مربعة وبجودة عالية</p>

            {fieldErrors.logo ? (
              <span className="field-error" role="alert">
                {fieldErrors.logo}
              </span>
            ) : null}

            <div className="nataj-cover-upload-mini">
              <label htmlFor="edit_store_cover" className="nataj-cover-mini-label">
                <span>صورة الغلاف (اختياري)</span>
              </label>
              <input
                ref={coverInputRef}
                id="edit_store_cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setCoverFile(event.target.files?.[0] ?? null)
                }
              />
              {coverFile ? (
                <span className="nataj-file-chip">{coverFile.name}</span>
              ) : null}
              {fieldErrors.cover_image ? (
                <span className="field-error" role="alert">
                  {fieldErrors.cover_image}
                </span>
              ) : null}
            </div>
          </div>
        </section>

        <section aria-label="تعديل حقول المتجر" className="nataj-edit-fields-col">
          <div className="nataj-icon-field">
            <label htmlFor="edit_store_name" className="nataj-icon-label">
              <StoreIcon size={20} />
              <span>اسم المتجر</span>
            </label>
            <input
              id="edit_store_name"
              type="text"
              className="nataj-pill-input"
              placeholder="أدخل اسم المتجر"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
            {fieldErrors.name ? (
              <span className="field-error" role="alert">
                {fieldErrors.name}
              </span>
            ) : null}
          </div>

          <div className="nataj-icon-field">
            <label htmlFor="edit_store_description" className="nataj-icon-label">
              <DocumentIcon size={20} />
              <span>وصف المتجر</span>
            </label>
            <div className="nataj-textarea-wrap">
              <textarea
                id="edit_store_description"
                rows={3}
                maxLength={200}
                className="nataj-rounded-textarea"
                placeholder="أدخل وصف المتجر"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
              <span className="nataj-char-counter">{description.length}/200</span>
            </div>
            {fieldErrors.description ? (
              <span className="field-error" role="alert">
                {fieldErrors.description}
              </span>
            ) : null}
          </div>

          <LocationFields
            governorateId={governorateId}
            districtId={districtId}
            onGovernorateChange={(nextGovId) => {
              setGovernorateId(nextGovId);
              setDistrictId(0);
            }}
            onDistrictChange={(nextDistrictId) => setDistrictId(nextDistrictId)}
            governorateError={fieldErrors.governorate_id}
            districtError={fieldErrors.district_id}
            currentLocationHint={
              store.district_name
                ? `الموقع الحالي: ${store.governorate_name ? `${store.governorate_name} - ` : ''}${store.district_name}`
                : undefined
            }
          />

          <div className="nataj-icon-field">
            <label htmlFor="edit_store_address" className="nataj-icon-label">
              <PinIcon size={20} />
              <span>العنوان</span>
            </label>
            <input
              id="edit_store_address"
              type="text"
              className="nataj-pill-input"
              placeholder="أدخل العنوان التفصيلي (الحي، الشارع، أقرب معلم)"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            {fieldErrors.address ? (
              <span className="field-error" role="alert">
                {fieldErrors.address}
              </span>
            ) : null}
          </div>
        </section>
      </div>

      <div className="nataj-edit-actions-bar">
        <button
          type="submit"
          className="nataj-save-primary-btn"
          disabled={updateMutation.isPending}
        >
          <SaveIcon size={20} />
          <span>{updateMutation.isPending ? 'جاري حفظ التعديلات...' : 'حفظ التعديلات'}</span>
        </button>

        <button
          type="button"
          className="nataj-cancel-outline-btn"
          onClick={onCancel}
        >
          إلغاء التعديلات
        </button>
      </div>
    </form>
  );
}

export function StoreDetailsEditPage() {
  const { refreshSession } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { activeStoreId, myStoresQuery, storeQuery, isOwner } = useActiveStore();

  if (!activeStoreId && myStoresQuery.isPending) {
    return <LoadingState label="جاري تحميل بيانات المتجر..." />;
  }

  if (!activeStoreId) {
    return <EmptyState title="لا يوجد متجر محدد" />;
  }

  if (storeQuery.isPending) {
    return <LoadingState label="جاري تحميل بيانات المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message={
          storeQuery.error instanceof Error
            ? storeQuery.error.message
            : 'تعذر تحميل بيانات المتجر.'
        }
        onRetry={() => void storeQuery.refetch()}
      />
    );
  }

  const store = storeQuery.data;

  if (!isOwner) {
    return (
      <div className="nataj-botanical-page">
        <BotanicalCorners />
        <main className="nataj-page-container">
          <section className="dashboard-card">
            <EmptyState
              title="هذه الصفحة متاحة لمالك المتجر فقط"
              description="يمكنك متابعة مهامك وصلاحياتك من لوحة المتجر الرئيسية."
            />
            <div style={{ marginTop: '1rem', textAlign: 'center' }}>
              <Link to={`/store/${store.id}`} className="btn-primary">
                العودة للوحة المتجر
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <StoreIcon size={30} />
              <h1>تعديل بيانات المتجر</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <Link
            to={`/store/${store.id}`}
            className="nataj-round-back-btn"
            aria-label="العودة"
            title="العودة"
          >
            <ChevronLeftIcon size={24} />
          </Link>
        </header>

        <StoreDetailsEditForm
          key={`${store.id}-${store.updated_at}`}
          store={store}
          onSaved={async () => {
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'detail', store.id],
            });
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'my'],
            });
            await refreshSession();
          }}
          onCancel={() => navigate(`/store/${store.id}`)}
        />
      </main>
    </div>
  );
}
