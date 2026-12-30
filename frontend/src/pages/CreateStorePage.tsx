import { useMutation } from '@tanstack/react-query';
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BadgeIcon,
  DocumentIcon,
  MapIcon,
  PaymentsIcon,
  PencilIcon,
  PinIcon,
  PlusBoxIcon,
  SaveIcon,
  ShieldCheckIcon,
  StoreIcon,
  TrashIcon,
  UploadFileIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { LocationFields } from '../components/LocationFields';
import { MapLocationPicker } from '../components/MapLocationPicker';
import { storePaymentAccountSchema } from '../schemas/storeManagementSchemas';
import { storeFormSchema } from '../schemas/storeSchemas';
import {
  createStorePaymentAccount,
  uploadVerificationDocument,
} from '../services/storeManagementService';
import { createStore } from '../services/storesService';
import type { VerificationDocumentType } from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

type PendingPaymentAccount = {
  provider_name: string;
  account_name: string;
  account_number: string;
};

export function CreateStorePage() {
  const { refreshSession } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [description, setDescription] = useState('');
  const [governorateId, setGovernorateId] = useState(0);
  const [districtId, setDistrictId] = useState(0);
  const [address, setAddress] = useState('');
  const [showOnMap, setShowOnMap] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<VerificationDocumentType>('identity');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [pendingAccounts, setPendingAccounts] = useState<PendingPaymentAccount[]>([]);
  const [providerName, setProviderName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [paymentDraftError, setPaymentDraftError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);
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

  function handleAddPendingAccount() {
    setPaymentDraftError(null);
    const parsed = storePaymentAccountSchema.safeParse({
      provider_name: providerName,
      account_name: accountName,
      account_number: accountNumber,
    });
    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setPaymentDraftError(
        Object.values(errors)[0] || 'يرجى تعبئة بيانات الحساب البنكي بشكل صحيح.',
      );
      return;
    }
    setPendingAccounts((prev) => [
      ...prev,
      {
        provider_name: parsed.data.provider_name,
        account_name: parsed.data.account_name,
        account_number: parsed.data.account_number,
      },
    ]);
    setProviderName('');
    setAccountName('');
    setAccountNumber('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setTermsError(null);

    if (!acceptedTerms) {
      setTermsError('يجب الإقرار بقراءة والموافقة على شروط وأحكام فتح المتجر قبل المتابعة.');
      return;
    }

    const parsed = storeFormSchema.safeParse({
      name,
      username: username.trim() || undefined,
      description,
      governorate_id: governorateId,
      district_id: districtId,
      address,
      latitude: showOnMap ? latitude : '',
      longitude: showOnMap ? longitude : '',
      show_on_map: showOnMap,
      logo: logoFile ?? undefined,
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
        show_on_map: showOnMap,
        ...(showOnMap && latitude.trim() ? { latitude: latitude.trim() } : {}),
        ...(showOnMap && longitude.trim() ? { longitude: longitude.trim() } : {}),
        logo: parsed.data.logo,
      });

      let successMessage =
        'تم إرسال طلب فتح المتجر بنجاح بحالة قيد المراجعة. يمكنك الآن متابعة تفاصيل متجرك.';

      if (pendingAccounts.length > 0 && createdStore.id) {
        for (const acc of pendingAccounts) {
          try {
            await createStorePaymentAccount(createdStore.id, acc);
          } catch {
            // Non-blocking: merchant can still manage payment accounts from store settings
          }
        }
      }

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
            'تم إنشاء المتجر بنجاح، ولكن تعذر رفع الوثيقة الآن؛ يمكنك إعادة رفعها من لوحة المتجر.';
        }
      }

      await refreshSession();
      const targetStorePath = createdStore.username
        ? `/stores/@${createdStore.username.replace(/^@/, '')}`
        : `/stores/${createdStore.id}`;
      navigate(targetStorePath, {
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

          <BackButton to="/profile" label="العودة" />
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
              <div
                className="nataj-photo-circle"
                aria-label="صورة المتجر"
              >
                {logoPreviewUrl ? (
                  <img src={logoPreviewUrl} alt="معاينة صورة المتجر" />
                ) : (
                  <StoreIcon size={64} />
                )}
              </div>

              <input
                ref={logoInputRef}
                id="store_logo"
                name="logo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                disabled={createMutation.isPending}
                onChange={(event) => handleFileChange(event, setLogoFile)}
              />

              <button
                type="button"
                className="nataj-sage-pill"
                disabled={createMutation.isPending}
                onClick={() => logoInputRef.current?.click()}
              >
                <span>اختيار صورة</span>
              </button>

              {fieldErrors.logo ? (
                <p className="field-error" role="alert">
                  {fieldErrors.logo}
                </p>
              ) : null}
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
                <div className="nataj-address-map-wrap">
                  <input
                    id="store_address"
                    name="address"
                    type="text"
                    className="nataj-input-pill-box nataj-address-map-input"
                    value={address}
                    disabled={createMutation.isPending}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder="أدخلي العنوان التفصيلي (الحي، الشارع، أقرب معلم)"
                  />
                  <button
                    type="button"
                    className={`nataj-address-map-btn${showOnMap && latitude && longitude ? ' is-pinned' : ''}`}
                    aria-label="تحديد الموقع على الخريطة"
                    title="تحديد الموقع على الخريطة"
                    disabled={createMutation.isPending}
                    onClick={() => {
                      setMapModalOpen(true);
                    }}
                  >
                    <MapIcon size={20} />
                  </button>
                </div>
                {showOnMap && latitude && longitude ? (
                  <p className="nataj-field-helper" style={{ marginTop: '0.3rem', color: '#3e4f37', fontWeight: 600 }}>
                    تم حفظ إحداثيات الموقع على الخريطة ({latitude}, {longitude})
                  </p>
                ) : null}
                {fieldErrors.address ? (
                  <p className="field-error" role="alert">
                    {fieldErrors.address}
                  </p>
                ) : null}
              </div>

              <div className="nataj-field-block">
                <div className="nataj-field-label">
                  <PaymentsIcon size={20} />
                  <span>حسابات الدفع البنكية (اختياري)</span>
                </div>
                <p className="nataj-field-helper">
                  يمكنك إضافة حساب بنكي أو محفظة إلكترونية الآن لتفعيل التحويل البنكي في منتجات المتجر.
                </p>

                <div className="nataj-location-grid">
                  <input
                    type="text"
                    className="nataj-input-pill-box"
                    aria-label="اسم البنك أو المحفظة"
                    placeholder="اسم البنك أو المحفظة (مثال: بنك الكريمي)"
                    value={providerName}
                    onChange={(event) => setProviderName(event.target.value)}
                  />
                  <input
                    type="text"
                    className="nataj-input-pill-box"
                    aria-label="اسم صاحب الحساب"
                    placeholder="اسم صاحب الحساب"
                    value={accountName}
                    onChange={(event) => setAccountName(event.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    dir="ltr"
                    className="nataj-input-pill-box"
                    style={{ flex: 1 }}
                    aria-label="رقم الحساب البنكي"
                    placeholder="رقم الحساب أو الآيبان"
                    value={accountNumber}
                    onChange={(event) => setAccountNumber(event.target.value)}
                  />
                  <button
                    type="button"
                    className="nataj-sage-pill"
                    onClick={handleAddPendingAccount}
                  >
                    <PlusBoxIcon size={17} />
                    <span>إضافة حساب</span>
                  </button>
                </div>
                {paymentDraftError ? (
                  <p className="field-error" role="alert">
                    {paymentDraftError}
                  </p>
                ) : null}

                {pendingAccounts.length > 0 ? (
                  <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.6rem' }}>
                    {pendingAccounts.map((acc, idx) => (
                      <div
                        key={`${acc.provider_name}-${acc.account_number}-${idx}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.6rem 0.9rem',
                          borderRadius: '14px',
                          background: '#f7f4ec',
                          border: '1px solid #dfd8ca',
                        }}
                      >
                        <div>
                          <strong>{acc.provider_name}</strong> — {acc.account_name} (
                          <span dir="ltr">{acc.account_number}</span>)
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          aria-label={`حذف حساب ${acc.provider_name}`}
                          onClick={() =>
                            setPendingAccounts((prev) =>
                              prev.filter((_, itemIdx) => itemIdx !== idx),
                            )
                          }
                        >
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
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

          <div
            style={{
              margin: '1rem 0 0.75rem',
              padding: '0.85rem 1rem',
              borderRadius: '14px',
              backgroundColor: '#faf8f2',
              border: termsError ? '1px solid #c53030' : '1px solid #dfd8c8',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                cursor: 'pointer',
                fontSize: '0.92rem',
                fontWeight: 700,
                color: '#2f4329',
              }}
            >
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked) setTermsError(null);
                }}
              />
              <span>
                أقرّ بقراءة والموافقة على{' '}
                <Link
                  to="/terms/merchant"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#2b6cb0', textDecoration: 'underline' }}
                >
                  شروط وأحكام فتح متجر في منصة نتاج
                </Link>
              </span>
            </label>
            {termsError ? (
              <p className="field-error" role="alert" style={{ marginTop: '0.4rem' }}>
                {termsError}
              </p>
            ) : null}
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

      <MapLocationPicker
        open={mapModalOpen}
        latitude={latitude}
        longitude={longitude}
        onClose={() => setMapModalOpen(false)}
        onConfirm={({ latitude: nextLat, longitude: nextLng }) => {
          setLatitude(nextLat);
          setLongitude(nextLng);
          setShowOnMap(true);
        }}
      />
    </div>
  );
}
