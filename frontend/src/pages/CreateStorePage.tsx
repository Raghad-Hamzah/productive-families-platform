import { useMutation } from '@tanstack/react-query';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BadgeIcon,
  ChevronLeftIcon,
  DocumentIcon,
  PencilIcon,
  PinIcon,
  SaveIcon,
  ShieldCheckIcon,
  StoreIcon,
  UploadCloudIcon,
  UploadFileIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { LocationFields } from '../components/LocationFields';
import { storeFormSchema } from '../schemas/storeSchemas';
import { uploadVerificationDocument } from '../services/storeManagementService';
import { createStore } from '../services/storesService';
import type { VerificationDocumentType } from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

export function CreateStorePage() {
  const { refreshSession } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [description, setDescription] = useState('');
  const [governorateId, setGovernorateId] = useState(0);
  const [districtId, setDistrictId] = useState(0);
  const [address, setAddress] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<VerificationDocumentType>('identity');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: createStore,
  });

  const logoPreviewUrl = useMemo(() => {
    if (!logoFile || typeof URL.createObjectURL !== 'function') {
      return null;
    }
    return URL.createObjectURL(logoFile);
  }, [logoFile]);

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
      username: username.trim() || undefined,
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
      const createdStore = await createMutation.mutateAsync({
        name: parsed.data.name,
        username: parsed.data.username,
        description: parsed.data.description,
        district_id: parsed.data.district_id,
        address: parsed.data.address,
        logo: parsed.data.logo,
        cover_image: parsed.data.cover_image,
      });

      let successMessage =
        'تم إرسال طلب فتح المتجر بنجاح بحالة قيد المراجعة. يمكنك الآن متابعة وثائق التحقق من لوحة المتجر.';

      if (docFile && createdStore.id) {
        try {
          await uploadVerificationDocument(createdStore.id, {
            document_type: docType,
            file: docFile,
          });
          successMessage =
            'تم إنشاء المتجر وإرفاق وثيقة التحقق بنجاح بحالة قيد المراجعة.';
        } catch {
          successMessage =
            'تم إنشاء المتجر بنجاح، ولكن تعذر رفع الوثيقة الآن؛ يمكنكِ إعادة رفعها من قسم وثائق التحقق.';
        }
      }

      await refreshSession();
      navigate('/store', {
        replace: true,
        state: { successMessage },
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
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <header className="nataj-task-header">
          <div className="nataj-task-title-group">
            <span className="nataj-task-icon" aria-hidden="true">
              <StoreIcon size={28} />
            </span>
            <h1>إنشاء متجر جديد</h1>
            <div className="nataj-hairline" aria-hidden="true" />
          </div>

          <Link
            to="/stores"
            className="nataj-circle-back"
            aria-label="العودة"
            title="العودة إلى المتاجر"
          >
            <ChevronLeftIcon size={20} />
          </Link>
        </header>

        {submitError ? (
          <div className="form-banner-error" role="alert">
            {submitError}
          </div>
        ) : null}

        <form
          className="nataj-create-store-form"
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
        >
          <div className="nataj-two-col-layout">
            <section
              aria-label="صورة المتجر"
              className="nataj-photo-card"
            >
              <div className="nataj-photo-card-heading">
                <StoreIcon size={22} />
                <h2>صورة المتجر</h2>
              </div>

              <div className="nataj-photo-circle">
                {logoPreviewUrl ? (
                  <img src={logoPreviewUrl} alt="معاينة صورة المتجر" />
                ) : (
                  <StoreIcon size={64} />
                )}
                <label
                  htmlFor="store_logo"
                  className="nataj-photo-edit-dot"
                  aria-label="تغيير صورة المتجر"
                >
                  <PencilIcon size={18} />
                </label>
              </div>

              <label htmlFor="store_logo" className="nataj-sage-pill">
                <UploadCloudIcon size={19} />
                <span>رفع صورة جديدة</span>
              </label>
              <input
                id="store_logo"
                name="logo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={createMutation.isPending}
                onChange={(event) => handleFileChange(event, setLogoFile)}
              />

              <p className="nataj-photo-hint">
                {logoFile
                  ? `تم اختيار: ${logoFile.name}`
                  : 'الصورة الموصى بها: مربعة وبجودة عالية'}
              </p>

              {fieldErrors.logo ? (
                <p className="field-error" role="alert">
                  {fieldErrors.logo}
                </p>
              ) : null}

              <div className="nataj-cover-optional">
                <label htmlFor="store_cover">صورة الغلاف (اختياري — JPG/PNG/WebP)</label>
                <input
                  id="store_cover"
                  name="cover_image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={createMutation.isPending}
                  onChange={(event) => handleFileChange(event, setCoverFile)}
                />
                {coverFile ? <small>تم اختيار: {coverFile.name}</small> : null}
                {fieldErrors.cover_image ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.cover_image}
                  </p>
                ) : null}
              </div>
            </section>

            <section
              aria-label="بيانات المتجر والموقع والوثائق"
              className="nataj-fields-column"
            >
              <div className="nataj-field-block">
                <label htmlFor="store_name" className="nataj-field-label">
                  <StoreIcon size={20} />
                  <span>
                    اسم المتجر *
                  </span>
                </label>
                <input
                  id="store_name"
                  name="name"
                  type="text"
                  className="nataj-input-pill-box"
                  value={name}
                  disabled={createMutation.isPending}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="أدخلي اسم متجرك"
                />
                {fieldErrors.name ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div className="nataj-field-block">
                <label htmlFor="store_username" className="nataj-field-label">
                  <BadgeIcon size={20} />
                  <span>معرّف المتجر الاختياري (@username)</span>
                </label>
                <input
                  id="store_username"
                  name="username"
                  type="text"
                  dir="ltr"
                  className="nataj-input-pill-box"
                  value={username}
                  disabled={createMutation.isPending}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="my_artisan_store"
                />
                {fieldErrors.username ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.username}
                  </p>
                ) : null}
              </div>

              <div className="nataj-field-block">
                <label htmlFor="store_description" className="nataj-field-label">
                  <PencilIcon size={18} />
                  <span>وصف المتجر</span>
                </label>
                <div className="nataj-textarea-wrap">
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
                  <span className="nataj-char-counter">
                    {description.length}/2000
                  </span>
                </div>
                {fieldErrors.description ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.description}
                  </p>
                ) : null}
              </div>

              <div className="nataj-location-grid">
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
              </div>

              <div className="nataj-field-block">
                <label htmlFor="store_address" className="nataj-field-label">
                  <PinIcon size={20} />
                  <span>العنوان التفصيلي</span>
                </label>
                <input
                  id="store_address"
                  name="address"
                  type="text"
                  className="nataj-input-pill-box"
                  value={address}
                  disabled={createMutation.isPending}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="أدخلي العنوان التفصيلي (الحي، الشارع، أقرب معلم)"
                />
                {fieldErrors.address ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.address}
                  </p>
                ) : null}
              </div>

              <div className="nataj-field-block">
                <div className="nataj-field-label">
                  <UploadFileIcon size={20} />
                  <span>إرفاق وثيقة التحقق للمراجعة (اختياري)</span>
                </div>
                <p className="nataj-field-helper">
                  يرجى اختيار نوع الوثيقة وإرفاق ما يثبت أنك تاجر (مثل الهوية، الترخيص، أو أي وثيقة رسمية).
                </p>

                <div
                  className="nataj-doc-type-grid"
                  role="radiogroup"
                  aria-label="نوع وثيقة التحقق"
                >
                  <label className="nataj-doc-type-option">
                    <input
                      type="radio"
                      name="document_type"
                      value="identity"
                      checked={docType === 'identity'}
                      onChange={() => setDocType('identity')}
                      className="sr-only"
                    />
                    <span className={docType === 'identity' ? 'selected' : ''}>
                      <BadgeIcon size={18} />
                      <span>الهوية</span>
                    </span>
                  </label>

                  <label className="nataj-doc-type-option">
                    <input
                      type="radio"
                      name="document_type"
                      value="license"
                      checked={docType === 'license'}
                      onChange={() => setDocType('license')}
                      className="sr-only"
                    />
                    <span className={docType === 'license' ? 'selected' : ''}>
                      <ShieldCheckIcon size={18} />
                      <span>الترخيص</span>
                    </span>
                  </label>

                  <label className="nataj-doc-type-option">
                    <input
                      type="radio"
                      name="document_type"
                      value="other"
                      checked={docType === 'other'}
                      onChange={() => setDocType('other')}
                      className="sr-only"
                    />
                    <span className={docType === 'other' ? 'selected' : ''}>
                      <DocumentIcon size={18} />
                      <span>أخرى</span>
                    </span>
                  </label>
                </div>

                <label htmlFor="store_doc_file" className="nataj-doc-dropzone">
                  <UploadFileIcon size={32} />
                  <strong>
                    {docFile ? docFile.name : 'اضغط لرفع الوثيقة'}
                  </strong>
                  <span>(PDF, JPG, PNG)</span>
                </label>
                <input
                  id="store_doc_file"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  className="sr-only"
                  disabled={createMutation.isPending}
                  onChange={(event) => handleFileChange(event, setDocFile)}
                />
              </div>
            </section>
          </div>

          <div className="nataj-create-actions-row">
            <button
              type="submit"
              className="nataj-olive-pill nataj-submit-wide"
              aria-label="إرسال طلب فتح المتجر"
              disabled={createMutation.isPending}
            >
              <SaveIcon size={20} />
              <span>
                {createMutation.isPending ? 'جارٍ الإنشاء...' : 'إنشاء المتجر'}
              </span>
            </button>

            <Link to="/stores" className="nataj-outline-pill">
              إلغاء
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
