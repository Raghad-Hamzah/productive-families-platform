import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  BadgeIcon,
  DocumentIcon,
  PaymentsIcon,
  PencilIcon,
  PinIcon,
  PlusBoxIcon,
  SaveIcon,
  StoreIcon,
  TrashIcon,
  UploadCloudIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { MapLocationPicker } from '../components/MapLocationPicker';
import { storePaymentAccountSchema } from '../schemas/storeManagementSchemas';
import { storeFormSchema } from '../schemas/storeSchemas';
import {
  createStorePaymentAccount,
  deleteStorePaymentAccount,
  listStorePaymentAccounts,
  updateStorePaymentAccount,
} from '../services/storeManagementService';
import { updateStore, type StoreDetails } from '../services/storesService';
import type { StorePaymentAccount } from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';
import './promotionsPages.css';

function StoreDetailsEditForm({
  store,
  onSaved,
  onCancel,
}: {
  store: StoreDetails;
  onSaved: (updated: StoreDetails) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(store.name);
  const [username, setUsername] = useState(store.username ?? '');
  const [description, setDescription] = useState(store.description ?? '');
  const [governorateId, setGovernorateId] = useState(store.governorate_id ?? 0);
  const [districtId, setDistrictId] = useState(store.district_id);
  const [address, setAddress] = useState(store.address ?? '');
  const [showOnMap, setShowOnMap] = useState(Boolean(store.show_on_map));
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [latitude, setLatitude] = useState(store.latitude ?? '');
  const [longitude, setLongitude] = useState(store.longitude ?? '');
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
      username: username.trim() || undefined,
      description,
      governorate_id: governorateId,
      district_id: districtId,
      address,
      show_on_map: showOnMap,
      latitude: showOnMap ? latitude : '',
      longitude: showOnMap ? longitude : '',
      logo: logoFile ?? undefined,
      cover_image: coverFile ?? undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});

    try {
      const updated = await updateMutation.mutateAsync({
        name: parsed.data.name,
        username: parsed.data.username,
        description: parsed.data.description,
        district_id: parsed.data.district_id,
        address: parsed.data.address,
        show_on_map: showOnMap,
        ...(showOnMap
          ? {
              latitude: latitude.trim() || null,
              longitude: longitude.trim() || null,
            }
          : { latitude: null, longitude: null }),
        logo: parsed.data.logo,
        cover_image: parsed.data.cover_image,
      });
      await onSaved(updated);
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
            <label htmlFor="edit_store_username" className="nataj-icon-label">
              <BadgeIcon size={20} />
              <span>معرّف المتجر (@username)</span>
            </label>
            <input
              id="edit_store_username"
              type="text"
              dir="ltr"
              className="nataj-pill-input"
              placeholder="my_artisan_store"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
            {fieldErrors.username ? (
              <span className="field-error" role="alert">
                {fieldErrors.username}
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
            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                id="edit_store_address"
                type="text"
                className="nataj-pill-input"
                style={{ flex: 1, minWidth: '200px' }}
                placeholder="أدخل العنوان التفصيلي (الحي، الشارع، أقرب معلم)"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
              <button
                type="button"
                className="nataj-sage-pill"
                onClick={() => setMapPickerOpen(true)}
              >
                <PinIcon size={16} />
                <span>تحديد الموقع على الخريطة (اختياري)</span>
              </button>
            </div>
            {latitude && longitude ? (
              <p className="nataj-field-helper" style={{ color: '#3e4f37', fontWeight: 600 }}>
                الإحداثيات المحفوظة: {latitude}, {longitude}
              </p>
            ) : null}
            {fieldErrors.address ? (
              <span className="field-error" role="alert">
                {fieldErrors.address}
              </span>
            ) : null}
          </div>

          <MapLocationPicker
            open={mapPickerOpen}
            latitude={latitude}
            longitude={longitude}
            onClose={() => setMapPickerOpen(false)}
            onConfirm={({ latitude: nextLat, longitude: nextLng }) => {
              setLatitude(nextLat);
              setLongitude(nextLng);
              setShowOnMap(true);
            }}
          />

          <div className="nataj-icon-field">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showOnMap}
                onChange={(event) => setShowOnMap(event.target.checked)}
              />
              <span>إظهار موقع المتجر على الخريطة (اختياري)</span>
            </label>
            {showOnMap ? (
              <div className="nataj-location-grid" style={{ marginTop: '0.5rem' }}>
                <input
                  type="text"
                  dir="ltr"
                  className="nataj-pill-input"
                  aria-label="خط العرض"
                  placeholder="خط العرض (Latitude)"
                  value={latitude}
                  onChange={(event) => setLatitude(event.target.value)}
                />
                <input
                  type="text"
                  dir="ltr"
                  className="nataj-pill-input"
                  aria-label="خط الطول"
                  placeholder="خط الطول (Longitude)"
                  value={longitude}
                  onChange={(event) => setLongitude(event.target.value)}
                />
              </div>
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

function StorePaymentAccountsSection({ storeId }: { storeId: number }) {
  const queryClient = useQueryClient();
  const [providerName, setProviderName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [accountToDelete, setAccountToDelete] =
    useState<StorePaymentAccount | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['store-payment-accounts', storeId],
    queryFn: () => listStorePaymentAccounts(storeId),
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      provider_name: string;
      account_name: string;
      account_number: string;
      is_active: boolean;
    }) => createStorePaymentAccount(storeId, payload),
    onSuccess: () => {
      setProviderName('');
      setAccountName('');
      setAccountNumber('');
      setIsActive(true);
      setFormError(null);
      setFormSuccess('تمت إضافة حساب الدفع البنكي بنجاح.');
      void queryClient.invalidateQueries({
        queryKey: ['store-payment-accounts', storeId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stores', 'detail', storeId] });
    },
    onError: (err) => {
      const extracted = extractSubmissionError(
        err,
        'تعذر إضافة حساب الدفع حاليًا.',
      );
      setFormError(extracted.message);
      setFieldErrors(extracted.fieldErrors);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (account: StorePaymentAccount) =>
      updateStorePaymentAccount(storeId, account.id, {
        is_active: !account.is_active,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['store-payment-accounts', storeId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stores', 'detail', storeId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (accountId: number) =>
      deleteStorePaymentAccount(storeId, accountId),
    onSuccess: () => {
      setAccountToDelete(null);
      void queryClient.invalidateQueries({
        queryKey: ['store-payment-accounts', storeId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stores', 'detail', storeId] });
    },
  });

  function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsed = storePaymentAccountSchema.safeParse({
      provider_name: providerName,
      account_name: accountName,
      account_number: accountNumber,
      is_active: isActive,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    createMutation.mutate(parsed.data);
  }

  const accounts = accountsQuery.data ?? [];

  return (
    <section
      aria-label="حسابات الدفع البنكية للمتجر"
      className="nataj-edit-card"
      style={{ marginTop: '1.5rem' }}
    >
      <div className="nataj-photo-panel-head">
        <PaymentsIcon size={22} />
        <h2>حسابات الدفع البنكية</h2>
      </div>

      <p className="nataj-field-hint">
        ملاحظة الخصوصية: لا تُعرض أرقام الحسابات البنكية للعامة على صفحة المتجر؛ بل يظهر توفر التحويل البنكي فقط لتفعيل خيارات الدفع في المنتجات.
      </p>

      {formSuccess ? (
        <div className="form-banner-success" role="status">
          {formSuccess}
        </div>
      ) : null}

      {formError ? (
        <div className="form-banner-error" role="alert">
          {formError}
        </div>
      ) : null}

      {accountsQuery.isPending ? (
        <LoadingState label="جاري تحميل حسابات الدفع..." />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="لا توجد حسابات دفع مضافة"
          description="أضف حسابًا بنكيًا أو محفظة إلكترونية لتفعيل خيار التحويل البنكي على منتجات متجرك."
        />
      ) : (
        <div className="nataj-emp-cards-col" style={{ marginBottom: '1.25rem' }}>
          {accounts.map((account) => (
            <article key={account.id} className="nataj-user-row-card">
              <div className="nataj-user-row-info">
                <strong>
                  {account.provider_name} — {account.account_name}
                </strong>
                <span dir="ltr">رقم الحساب: {account.account_number}</span>
              </div>

              <div className="nataj-user-row-actions">
                <span
                  className={`status-badge ${account.is_active ? 'approved' : 'pending'}`}
                >
                  {account.is_active ? 'فعّال' : 'معطّل'}
                </span>

                <button
                  type="button"
                  className="btn-secondary"
                  disabled={toggleActiveMutation.isPending}
                  onClick={() => toggleActiveMutation.mutate(account)}
                >
                  {account.is_active ? 'تعطيل' : 'تفعيل'}
                </button>

                <button
                  type="button"
                  className="nataj-comment-action-btn is-danger"
                  onClick={() => setAccountToDelete(account)}
                >
                  <TrashIcon size={15} />
                  <span>حذف</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <form className="form-stack" onSubmit={handleAddSubmit} noValidate>
        <h3>
          <PlusBoxIcon size={18} /> إضافة حساب دفع جديد
        </h3>
        <div className="nataj-product-price-split">
          <div className="form-field">
            <label htmlFor="pay-provider">اسم البنك / المحفظة *</label>
            <input
              id="pay-provider"
              type="text"
              className="nataj-pill-input"
              placeholder="مثال: بنك الكريمي / جوالي"
              value={providerName}
              onChange={(event) => setProviderName(event.target.value)}
            />
            {fieldErrors.provider_name ? (
              <span className="field-error">{fieldErrors.provider_name}</span>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="pay-account-name">اسم صاحب الحساب *</label>
            <input
              id="pay-account-name"
              type="text"
              className="nataj-pill-input"
              placeholder="الاسم الكامل لصاحب الحساب"
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
            />
            {fieldErrors.account_name ? (
              <span className="field-error">{fieldErrors.account_name}</span>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="pay-account-number">رقم الحساب *</label>
            <input
              id="pay-account-number"
              type="text"
              dir="ltr"
              className="nataj-pill-input"
              placeholder="300123456"
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value)}
            />
            {fieldErrors.account_number ? (
              <span className="field-error">{fieldErrors.account_number}</span>
            ) : null}
          </div>
        </div>

        <label className="nataj-user-row-actions">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          <span>تفعيل الحساب مباشرة للدفع بالتحويل البنكي</span>
        </label>

        <div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="btn-primary"
          >
            {createMutation.isPending ? 'جاري الإضافة...' : 'حفظ حساب الدفع'}
          </button>
        </div>
      </form>

      <ActionConfirmModal
        isOpen={Boolean(accountToDelete)}
        title="حذف حساب الدفع"
        description={`هل أنت متأكد من حذف حساب «${accountToDelete?.provider_name ?? ''}»؟`}
        danger
        confirmLabel="حذف الحساب"
        cancelLabel="إلغاء"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (accountToDelete) {
            deleteMutation.mutate(accountToDelete.id);
          }
        }}
        onClose={() => setAccountToDelete(null)}
      />
    </section>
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

          <BackButton to={`/store/${store.id}`} label="العودة" />
        </header>

        <StoreDetailsEditForm
          key={`${store.id}-${store.updated_at}`}
          store={store}
          onSaved={async (updated) => {
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'detail', store.id],
            });
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'my'],
            });
            await refreshSession();
            const targetPath = updated.username
              ? `/stores/@${updated.username.replace(/^@/, '')}`
              : `/stores/${updated.id}`;
            navigate(targetPath, {
              replace: true,
              state: { successMessage: 'تم تحديث بيانات المتجر بنجاح.' },
            });
          }}
          onCancel={() => navigate(`/store/${store.id}`)}
        />

        <StorePaymentAccountsSection storeId={store.id} />

        <StoreDisableDangerZone
          storeId={store.id}
          storeName={store.name}
          isActive={store.is_active}
          onUpdated={async () => {
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'detail', store.id],
            });
            await queryClient.invalidateQueries({
              queryKey: ['stores', 'my'],
            });
          }}
        />
      </main>
    </div>
  );
}

function StoreDisableDangerZone({
  storeId,
  storeName,
  isActive,
  onUpdated,
}: {
  storeId: number;
  storeName: string;
  isActive: boolean;
  onUpdated: () => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const toggleMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      updateStore(storeId, { is_active: nextActive }),
    onSuccess: async (_res, nextActive) => {
      setModalOpen(false);
      setErrMsg(null);
      await onUpdated();
      setNotice(
        nextActive
          ? 'تم إعادة تفعيل المتجر وإظهاره للعملاء بنجاح.'
          : 'تم تعطيل المتجر وإخفاؤه مؤقتًا دون حذف بياناته.',
      );
    },
    onError: (error) => {
      setErrMsg(
        extractSubmissionError(error, 'تعذر تحديث حالة المتجر حاليًا.').message,
      );
    },
  });

  return (
    <section
      className="dashboard-card"
      style={{
        marginTop: '1.5rem',
        border: '1px solid #ecc6c6',
        backgroundColor: '#fffafa',
      }}
      aria-label="تعطيل أو إعادة تفعيل المتجر مؤقتًا"
    >
      <h2 style={{ margin: '0 0 0.35rem', color: '#8f2222', fontSize: '1.08rem' }}>
        {isActive ? 'تعطيل المتجر مؤقتًا' : 'إعادة تفعيل المتجر'}
      </h2>
      <p style={{ margin: '0 0 0.85rem', color: '#5b6157', fontSize: '0.9rem' }}>
        {isActive
          ? 'يمكنك إخفاء المتجر ومنتجاته مؤقتًا عن العملاء دون حذف أي بيانات أو طلبات سابقة.'
          : 'المتجر معطّل مؤقتًا حاليًا ولا يظهر للعملاء. يمكنك إعادة تفعيله في أي وقت.'}
      </p>

      {notice ? (
        <div className="form-banner-success" role="status" style={{ marginBottom: '0.75rem' }}>
          {notice}
        </div>
      ) : null}

      <button
        type="button"
        className={isActive ? 'btn-secondary' : 'nataj-olive-pill'}
        style={isActive ? { color: '#a62b2b', borderColor: '#e2a3a3' } : undefined}
        onClick={() => {
          setErrMsg(null);
          setModalOpen(true);
        }}
      >
        {isActive ? 'تعطيل المتجر مؤقتًا' : 'إعادة تفعيل المتجر'}
      </button>

      <ActionConfirmModal
        isOpen={modalOpen}
        title={isActive ? 'تعطيل المتجر' : 'إعادة تفعيل المتجر'}
        description={
          isActive
            ? `هل أنت متأكد من تعطيل متجر «${storeName}» مؤقتًا؟ سيُخفى المتجر عن العملاء دون حذف بياناته.`
            : `هل تريد إعادة تفعيل متجر «${storeName}» وإظهاره للعملاء؟`
        }
        confirmLabel={isActive ? 'تأكيد التعطيل' : 'تأكيد التفعيل'}
        danger={isActive}
        isPending={toggleMutation.isPending}
        errorMessage={errMsg}
        onClose={() => setModalOpen(false)}
        onConfirm={() => toggleMutation.mutate(!isActive)}
      />
    </section>
  );
}
