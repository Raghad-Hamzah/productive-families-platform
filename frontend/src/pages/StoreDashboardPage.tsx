import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import { StoreIcon, TagIcon } from '../components/AppIcons';
import './storeManagement.css';
import {
  STORE_EMPLOYEE_PERMISSION_VALUES,
  inviteEmployeeSchema,
  verificationDocumentUploadSchema,
} from '../schemas/storeManagementSchemas';
import { storeFormSchema } from '../schemas/storeSchemas';
import {
  fetchProtectedDocumentBlob,
  inviteStoreEmployee,
  listStoreEmployees,
  listVerificationDocuments,
  updateStoreEmployee,
  uploadVerificationDocument,
  type StoreEmployeeItem,
  type VerificationDocumentItem,
} from '../services/storeManagementService';
import {
  getMyStores,
  getStoreById,
  updateStore,
  type StoreDetails,
} from '../services/storesService';
import type {
  StoreEmployeePermission,
  StoreEmployeeStatus,
  StoreStatus,
  VerificationDocumentStatus,
  VerificationDocumentType,
} from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

type DashboardTab = 'details' | 'documents' | 'employees';

type DocumentPreviewState = {
  docId: number;
  url: string;
  mimeType: string;
};

const STORE_STATUS_LABELS: Record<StoreStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

const DOC_TYPE_LABELS: Record<VerificationDocumentType, string> = {
  identity: 'هوية وطنية',
  license: 'رخصة / تصريح',
  other: 'وثيقة أخرى',
};

const DOC_STATUS_LABELS: Record<VerificationDocumentStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'مقبولة',
  rejected: 'مرفوضة',
};

const EMPLOYEE_STATUS_LABELS: Record<StoreEmployeeStatus, string> = {
  pending: 'دعوة معلقة',
  active: 'نشط',
  suspended: 'موقوف',
  ended: 'منتهي العمل',
  rejected: 'مرفوضة',
};

const EMPLOYEE_PERMISSION_LABELS: Record<StoreEmployeePermission, string> = {
  manage_products: 'إدارة المنتجات',
  manage_orders: 'إدارة الطلبات',
  reply_to_conversations: 'الرد على المحادثات',
  view_notifications: 'عرض الإشعارات',
  view_analytics: 'عرض التحليلات',
  manage_campaign_products: 'إدارة منتجات الحملات',
};

function StoreEditForm({
  store,
  onSaved,
}: {
  store: StoreDetails;
  onSaved: (updated: StoreDetails) => Promise<void>;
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

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateStore>[1]) =>
      updateStore(store.id, payload),
  });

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
      const updated = await updateMutation.mutateAsync({
        name: parsed.data.name,
        description: parsed.data.description,
        district_id: parsed.data.district_id,
        address: parsed.data.address,
        logo: parsed.data.logo,
        cover_image: parsed.data.cover_image,
      });
      await onSaved(updated);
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
    <section className="dashboard-card">
      <h2>تعديل بيانات المتجر</h2>
      <p className="form-subtitle">
        حدّث اسم المتجر أو وصفه أو موقعه وصور الهوية التجارية.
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

      <form
        className="form-stack"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        <div className="form-field">
          <label htmlFor="edit_store_name">اسم المتجر</label>
          <input
            id="edit_store_name"
            type="text"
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

        <div className="form-field">
          <label htmlFor="edit_store_description">وصف المتجر</label>
          <textarea
            id="edit_store_description"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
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

        <div className="form-field">
          <label htmlFor="edit_store_address">العنوان التفصيلي</label>
          <input
            id="edit_store_address"
            type="text"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
          {fieldErrors.address ? (
            <span className="field-error" role="alert">
              {fieldErrors.address}
            </span>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="edit_store_logo">تحديث الشعار (اختياري)</label>
          <input
            id="edit_store_logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setLogoFile(event.target.files?.[0] ?? null)
            }
          />
          {fieldErrors.logo ? (
            <span className="field-error" role="alert">
              {fieldErrors.logo}
            </span>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="edit_store_cover">تحديث الغلاف (اختياري)</label>
          <input
            id="edit_store_cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setCoverFile(event.target.files?.[0] ?? null)
            }
          />
          {fieldErrors.cover_image ? (
            <span className="field-error" role="alert">
              {fieldErrors.cover_image}
            </span>
          ) : null}
        </div>

        <button
          type="submit"
          className="btn-primary"
          disabled={updateMutation.isPending}
        >
          {updateMutation.isPending ? 'جاري حفظ التعديلات...' : 'حفظ التعديلات'}
        </button>
      </form>
    </section>
  );
}

function EmployeeRowEditor({
  storeId,
  employee,
  onUpdated,
}: {
  storeId: number;
  employee: StoreEmployeeItem;
  onUpdated: () => Promise<void>;
}) {
  const [selectedPermissions, setSelectedPermissions] = useState<
    StoreEmployeePermission[]
  >(employee.permissions);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowSuccess, setRowSuccess] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateStoreEmployee>[2]) =>
      updateStoreEmployee(storeId, employee.id, payload),
  });

  const canModify =
    employee.employment_status !== 'ended' &&
    employee.employment_status !== 'rejected';

  function togglePermission(permission: StoreEmployeePermission) {
    setSelectedPermissions((prev) =>
      prev.includes(permission)
        ? prev.filter((item) => item !== permission)
        : [...prev, permission],
    );
  }

  async function handleSavePermissions() {
    setRowError(null);
    setRowSuccess(null);

    if (selectedPermissions.length === 0) {
      setRowError('يجب بقاء صلاحية واحدة على الأقل للموظف.');
      return;
    }

    try {
      await updateMutation.mutateAsync({ permissions: selectedPermissions });
      await onUpdated();
      setRowSuccess('تم تحديث صلاحيات الموظف بنجاح.');
    } catch (error) {
      setRowError(
        extractSubmissionError(error, 'تعذر تحديث صلاحيات الموظف.').message,
      );
    }
  }

  async function handleStatusChange(
    nextStatus: 'active' | 'suspended' | 'ended',
  ) {
    setRowError(null);
    setRowSuccess(null);

    try {
      await updateMutation.mutateAsync({ employment_status: nextStatus });
      await onUpdated();
      setRowSuccess('تم تحديث حالة الموظف.');
    } catch (error) {
      setRowError(
        extractSubmissionError(error, 'تعذر تغيير حالة الموظف.').message,
      );
    }
  }

  return (
    <article className="employee-row">
      <div className="employee-row-header">
        <div>
          <strong>
            {employee.user_name ?? employee.user_email ?? `موظف #${employee.id}`}
          </strong>
          {employee.user_email && employee.user_name ? (
            <p className="muted-line">{employee.user_email}</p>
          ) : null}
        </div>
        <span className={`status-badge ${employee.employment_status}`}>
          {EMPLOYEE_STATUS_LABELS[employee.employment_status]}
        </span>
      </div>

      {rowSuccess ? (
        <div className="form-banner-success" role="status">
          {rowSuccess}
        </div>
      ) : null}
      {rowError ? (
        <div className="form-banner-error" role="alert">
          {rowError}
        </div>
      ) : null}

      <div className="permissions-grid">
        {STORE_EMPLOYEE_PERMISSION_VALUES.map((permission) => (
          <label key={permission} className="permission-check">
            <input
              type="checkbox"
              disabled={!canModify || updateMutation.isPending}
              checked={selectedPermissions.includes(permission)}
              onChange={() => togglePermission(permission)}
            />
            <span>{EMPLOYEE_PERMISSION_LABELS[permission]}</span>
          </label>
        ))}
      </div>

      {canModify ? (
        <div className="profile-actions-row">
          <button
            type="button"
            className="btn-secondary"
            disabled={updateMutation.isPending}
            onClick={() => void handleSavePermissions()}
          >
            حفظ الصلاحيات
          </button>

          {employee.employment_status === 'active' ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={updateMutation.isPending}
              onClick={() => void handleStatusChange('suspended')}
            >
              إيقاف مؤقت
            </button>
          ) : null}

          {employee.employment_status === 'suspended' ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={updateMutation.isPending}
              onClick={() => void handleStatusChange('active')}
            >
              إعادة التفعيل
            </button>
          ) : null}

          <button
            type="button"
            className="btn-danger-outline"
            disabled={updateMutation.isPending}
            onClick={() => void handleStatusChange('ended')}
          >
            إنهاء العمل
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function StoreDashboardPage() {
  const { user, refreshSession } = useAuth();
  const { storeId } = useParams<{ storeId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const routeState = (location.state as { successMessage?: string } | null) ?? null;

  const [activeTab, setActiveTab] = useState<DashboardTab>('details');
  const [documentType, setDocumentType] =
    useState<VerificationDocumentType>('identity');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [docFieldErrors, setDocFieldErrors] = useState<FieldErrorMap>({});
  const [docSubmitError, setDocSubmitError] = useState<string | null>(null);
  const [docSuccessMessage, setDocSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<DocumentPreviewState | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePermissions, setInvitePermissions] = useState<
    StoreEmployeePermission[]
  >(['manage_products']);
  const [inviteFieldErrors, setInviteFieldErrors] = useState<FieldErrorMap>({});
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  const parsedParamId = storeId ? Number(storeId) : NaN;
  const fallbackStoreId =
    user?.ownedStoreIds[0] ?? user?.employeeStores[0]?.storeId ?? null;

  const myStoresQuery = useQuery({
    queryKey: ['stores', 'my'],
    queryFn: getMyStores,
    enabled: Boolean(user),
  });

  const activeStoreId =
    Number.isInteger(parsedParamId) && parsedParamId > 0
      ? parsedParamId
      : (fallbackStoreId ?? myStoresQuery.data?.[0]?.id ?? null);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', activeStoreId],
    queryFn: () => getStoreById(activeStoreId!),
    enabled: Boolean(activeStoreId),
  });

  const isOwner = Boolean(
    activeStoreId &&
      user &&
      (user.ownedStoreIds.includes(activeStoreId) ||
        storeQuery.data?.owner_id === user.id),
  );
  const employeeAccess = activeStoreId
    ? user?.employeeStores.find((entry) => entry.storeId === activeStoreId)
    : undefined;

  const docsQuery = useQuery({
    queryKey: ['store-documents', activeStoreId],
    queryFn: () => listVerificationDocuments(activeStoreId!),
    enabled: Boolean(activeStoreId && isOwner),
  });

  const employeesQuery = useQuery({
    queryKey: ['store-employees', activeStoreId],
    queryFn: () => listStoreEmployees(activeStoreId!),
    enabled: Boolean(activeStoreId && isOwner),
  });

  const uploadDocMutation = useMutation({
    mutationFn: (payload: Parameters<typeof uploadVerificationDocument>[1]) =>
      uploadVerificationDocument(activeStoreId!, payload),
  });

  const inviteMutation = useMutation({
    mutationFn: (payload: Parameters<typeof inviteStoreEmployee>[1]) =>
      inviteStoreEmployee(activeStoreId!, payload),
  });

  useEffect(() => {
    return () => {
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview?.url]);

  async function handleDocumentUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeStoreId) return;

    setDocSubmitError(null);
    setDocSuccessMessage(null);

    const parsed = verificationDocumentUploadSchema.safeParse({
      document_type: documentType,
      file: documentFile,
    });

    if (!parsed.success) {
      setDocFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setDocFieldErrors({});

    try {
      await uploadDocMutation.mutateAsync({
        document_type: parsed.data.document_type,
        file: parsed.data.file,
      });
      await queryClient.invalidateQueries({
        queryKey: ['store-documents', activeStoreId],
      });
      setDocumentFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setDocSuccessMessage('تم رفع وثيقة التحقق بنجاح وهي الآن قيد المراجعة.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر رفع الوثيقة، يرجى المحاولة مرة أخرى.',
      );
      setDocSubmitError(parsedError.message);
      setDocFieldErrors(parsedError.fieldErrors);
    }
  }

  async function handlePreviewDocument(doc: VerificationDocumentItem) {
    setPreviewError(null);
    setPreviewLoadingId(doc.id);

    try {
      const blob = await fetchProtectedDocumentBlob(doc.id);
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
      const nextUrl = URL.createObjectURL(blob);
      setPreview({
        docId: doc.id,
        url: nextUrl,
        mimeType: blob.type || 'application/octet-stream',
      });
    } catch (error) {
      setPreviewError(
        extractSubmissionError(error, 'تعذر فتح ملف الوثيقة المحمي.').message,
      );
    } finally {
      setPreviewLoadingId(null);
    }
  }

  async function handleInviteEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeStoreId) return;

    setInviteError(null);
    setInviteSuccess(null);

    const parsed = inviteEmployeeSchema.safeParse({
      email: inviteEmail,
      permissions: invitePermissions,
    });

    if (!parsed.success) {
      setInviteFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setInviteFieldErrors({});

    try {
      await inviteMutation.mutateAsync({
        email: parsed.data.email,
        permissions: parsed.data.permissions,
      });
      await queryClient.invalidateQueries({
        queryKey: ['store-employees', activeStoreId],
      });
      setInviteEmail('');
      setInvitePermissions(['manage_products']);
      setInviteSuccess('تم إرسال دعوة العمل للموظف بنجاح.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر إرسال دعوة الموظف. تأكد من تسجيل البريد الإلكتروني مسبقًا في المنصة.',
      );
      setInviteError(parsedError.message);
      setInviteFieldErrors(parsedError.fieldErrors);
    }
  }

  if (!activeStoreId && myStoresQuery.isPending) {
    return <LoadingState label="جاري تحميل متاجرك..." />;
  }

  if (!activeStoreId) {
    return (
      <section className="dashboard-card">
        <EmptyState
          title="لا يوجد متجر محدد لإدارته"
          description="يمكنك تقديم طلب فتح متجر جديد أو مراجعة دعوات العمل الموجهة إليك."
        />
        <div className="profile-actions-row" style={{ marginTop: '1rem' }}>
          <Link to="/stores/new" className="btn-primary">
            فتح متجر جديد
          </Link>
          <Link to="/store/invitations" className="btn-secondary">
            دعوات العمل
          </Link>
        </div>
      </section>
    );
  }

  if (storeQuery.isPending) {
    return <LoadingState label="جاري تحميل لوحة المتجر..." />;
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
  const storeInitial = store.name.trim().charAt(0) || 'م';

  return (
    <div className="stores-shell">
      {routeState?.successMessage ? (
        <div className="form-banner-success" role="status">
          {routeState.successMessage}
        </div>
      ) : null}

      <section className="store-hero-profile">
        <div className="store-cover-banner">
          {store.cover_image ? (
            <img src={store.cover_image} alt={`غلاف ${store.name}`} />
          ) : null}
        </div>

        <div className="store-profile-body">
          <div className="store-profile-avatar">
            {store.logo ? (
              <img src={store.logo} alt={`شعار ${store.name}`} />
            ) : (
              <span>{storeInitial}</span>
            )}
          </div>

          <h1 style={{ margin: '0 0 0.4rem', color: 'var(--accent-primary-dark)' }}>
            لوحة المتجر: {store.name}
          </h1>

          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              marginBottom: '0.85rem',
            }}
          >
            <span className={`status-badge ${store.status}`}>
              {STORE_STATUS_LABELS[store.status]}
            </span>
            <span className="role-pill">
              <StoreIcon size={15} />
              <span>{isOwner ? 'مالك المتجر' : 'موظف بالمتجر'}</span>
            </span>
            {store.district_name ? (
              <span className="status-badge">
                {store.governorate_name
                  ? `${store.governorate_name} — `
                  : ''}
                {store.district_name}
              </span>
            ) : null}
          </div>

          <div className="profile-actions-row" style={{ justifyContent: 'center' }}>
            <Link to={`/stores/${store.id}`} className="btn-secondary">
              معاينة الصفحة العامة
            </Link>
            {(myStoresQuery.data?.length ?? 0) > 1 ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const list = myStoresQuery.data ?? [];
                  const currentIndex = list.findIndex((s) => s.id === store.id);
                  const nextStore = list[(currentIndex + 1) % list.length];
                  if (nextStore) {
                    navigate(`/store/${nextStore.id}`);
                  }
                }}
              >
                التبديل للمتجر التالي
              </button>
            ) : null}
          </div>

          {store.status === 'pending' && isOwner ? (
            <div className="form-banner-info" style={{ marginTop: '1rem' }}>
              <span>
                متجرك حاليًا قيد المراجعة من الإدارة. يرجى رفع وثائق التحقق المطلوبة لإتمام الاعتماد.
              </span>
              {activeTab !== 'documents' ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveTab('documents')}
                >
                  رفع وثائق التحقق الآن
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="tabs-bar" role="tablist" aria-label="أقسام لوحة المتجر">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'details'}
              className={`tab-btn${activeTab === 'details' ? ' active' : ''}`}
              onClick={() => setActiveTab('details')}
            >
              بيانات المتجر
            </button>

            {isOwner ? (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'documents'}
                  className={`tab-btn${activeTab === 'documents' ? ' active' : ''}`}
                  onClick={() => setActiveTab('documents')}
                >
                  وثائق التحقق
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'employees'}
                  className={`tab-btn${activeTab === 'employees' ? ' active' : ''}`}
                  onClick={() => setActiveTab('employees')}
                >
                  الموظفون
                </button>
              </>
            ) : null}
          </div>
        </div>
      </section>

      {activeTab === 'details' ? (
        isOwner ? (
          <StoreEditForm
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
          />
        ) : (
          <section className="dashboard-card">
            <h2>صلاحياتي في هذا المتجر</h2>
            <p className="form-subtitle">
              أنت تعمل في متجر «{store.name}» وفق الصلاحيات المخصصة لهذا المتجر فقط:
            </p>

            {employeeAccess && employeeAccess.permissions.length > 0 ? (
              <div className="filter-chips">
                {employeeAccess.permissions.map((perm) => (
                  <span key={perm} className="role-pill">
                    <TagIcon size={14} />
                    <span>
                      {EMPLOYEE_PERMISSION_LABELS[
                        perm as StoreEmployeePermission
                      ] ?? perm}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <EmptyState
                title="لا توجد صلاحيات مفعلة حاليًا"
                description="تواصل مع مالك المتجر لتفعيل صلاحياتك لهذا المتجر."
              />
            )}
          </section>
        )
      ) : null}

      {activeTab === 'documents' && isOwner ? (
        <div className="stores-shell">
          <section className="dashboard-card">
            <h2>رفع وثيقة تحقق</h2>
            <p className="form-subtitle">
              الصيغ المقبولة: PDF أو JPG أو PNG أو WebP بحد أقصى 5MB. تُحفظ الوثائق في مسار محمي خاص بالإدارة والمالك فقط.
            </p>

            {docSuccessMessage ? (
              <div className="form-banner-success" role="status">
                {docSuccessMessage}
              </div>
            ) : null}
            {docSubmitError ? (
              <div className="form-banner-error" role="alert">
                {docSubmitError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(event) => void handleDocumentUpload(event)}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="doc_type">نوع الوثيقة</label>
                <select
                  id="doc_type"
                  value={documentType}
                  onChange={(event) =>
                    setDocumentType(event.target.value as VerificationDocumentType)
                  }
                >
                  <option value="identity">هوية وطنية</option>
                  <option value="license">رخصة / تصريح</option>
                  <option value="other">أخرى</option>
                </select>
                {docFieldErrors.document_type ? (
                  <span className="field-error" role="alert">
                    {docFieldErrors.document_type}
                  </span>
                ) : null}
              </div>

              <div className="form-field">
                <label htmlFor="doc_file">ملف الوثيقة</label>
                <input
                  ref={fileInputRef}
                  id="doc_file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setDocumentFile(event.target.files?.[0] ?? null)
                  }
                />
                {docFieldErrors.file ? (
                  <span className="field-error" role="alert">
                    {docFieldErrors.file}
                  </span>
                ) : null}
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={uploadDocMutation.isPending}
              >
                {uploadDocMutation.isPending ? 'جاري الرفع...' : 'رفع الوثيقة'}
              </button>
            </form>
          </section>

          <section className="dashboard-card">
            <h2>الوثائق المرفوعة</h2>

            {previewError ? (
              <div className="form-banner-error" role="alert">
                {previewError}
              </div>
            ) : null}

            {preview ? (
              <div className="doc-preview-box">
                <div className="employee-row-header">
                  <strong>معاينة الوثيقة المحمية #{preview.docId}</strong>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      URL.revokeObjectURL(preview.url);
                      setPreview(null);
                    }}
                  >
                    إغلاق المعاينة
                  </button>
                </div>
                {preview.mimeType.startsWith('image/') ? (
                  <img
                    src={preview.url}
                    alt={`وثيقة رقم ${preview.docId}`}
                    style={{ maxWidth: '100%', borderRadius: '0.85rem' }}
                  />
                ) : (
                  <a
                    href={preview.url}
                    download={`verification-document-${preview.docId}`}
                    className="btn-primary"
                  >
                    فتح / تحميل الملف المحمي
                  </a>
                )}
              </div>
            ) : null}

            {docsQuery.isPending ? (
              <LoadingState label="جاري تحميل وثائق المتجر..." />
            ) : docsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل قائمة الوثائق."
                onRetry={() => void docsQuery.refetch()}
              />
            ) : (docsQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                title="لم تُرفع وثائق بعد"
                description="ابدأ برفع صورة الهوية أو الترخيص من النموذج أعلاه."
              />
            ) : (
              <div className="form-stack">
                {docsQuery.data?.map((doc) => (
                  <article key={doc.id} className="employee-row">
                    <div className="employee-row-header">
                      <div>
                        <strong>{DOC_TYPE_LABELS[doc.document_type]}</strong>
                        <p className="muted-line">رقم الوثيقة: #{doc.id}</p>
                      </div>
                      <span className={`status-badge ${doc.status}`}>
                        {DOC_STATUS_LABELS[doc.status]}
                      </span>
                    </div>

                    {doc.review_note ? (
                      <div className="form-banner-error" role="note">
                        ملاحظة المراجع: {doc.review_note}
                      </div>
                    ) : null}

                    <div>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={previewLoadingId === doc.id}
                        onClick={() => void handlePreviewDocument(doc)}
                      >
                        {previewLoadingId === doc.id
                          ? 'جاري التحميل الآمن...'
                          : 'معاينة الوثيقة المحمية'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'employees' && isOwner ? (
        <div className="stores-shell">
          <section className="dashboard-card">
            <h2>دعوة موظف للمتجر</h2>
            <p className="form-subtitle">
              أدخل البريد الإلكتروني للمستخدم المسجل وحدد صلاحياته المستقلة داخل هذا المتجر فقط.
            </p>

            {inviteSuccess ? (
              <div className="form-banner-success" role="status">
                {inviteSuccess}
              </div>
            ) : null}
            {inviteError ? (
              <div className="form-banner-error" role="alert">
                {inviteError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(event) => void handleInviteEmployee(event)}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="invite_employee_email">
                  البريد الإلكتروني للموظف
                </label>
                <input
                  id="invite_employee_email"
                  type="email"
                  dir="ltr"
                  placeholder="employee@example.com"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                />
                {inviteFieldErrors.email ? (
                  <span className="field-error" role="alert">
                    {inviteFieldErrors.email}
                  </span>
                ) : null}
              </div>

              <fieldset className="permissions-fieldset">
                <legend>صلاحيات الموظف المعتمدة</legend>
                <div className="permissions-grid">
                  {STORE_EMPLOYEE_PERMISSION_VALUES.map((permission) => (
                    <label key={permission} className="permission-check">
                      <input
                        type="checkbox"
                        checked={invitePermissions.includes(permission)}
                        onChange={() =>
                          setInvitePermissions((prev) =>
                            prev.includes(permission)
                              ? prev.filter((item) => item !== permission)
                              : [...prev, permission],
                          )
                        }
                      />
                      <span>{EMPLOYEE_PERMISSION_LABELS[permission]}</span>
                    </label>
                  ))}
                </div>
                {inviteFieldErrors.permissions ? (
                  <span className="field-error" role="alert">
                    {inviteFieldErrors.permissions}
                  </span>
                ) : null}
              </fieldset>

              <button
                type="submit"
                className="btn-primary"
                disabled={inviteMutation.isPending}
              >
                {inviteMutation.isPending
                  ? 'جاري إرسال الدعوة...'
                  : 'إرسال دعوة عمل'}
              </button>
            </form>
          </section>

          <section className="dashboard-card">
            <h2>طاقم المتجر والدعوات المرسلة</h2>

            {employeesQuery.isPending ? (
              <LoadingState label="جاري تحميل قائمة الموظفين..." />
            ) : employeesQuery.isError ? (
              <ErrorState
                message="تعذر تحميل موظفي المتجر."
                onRetry={() => void employeesQuery.refetch()}
              />
            ) : (employeesQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                title="لا يوجد موظفون في المتجر حاليًا"
                description="يمكنك دعوة أول موظف من النموذج أعلاه."
              />
            ) : (
              <div className="form-stack">
                {employeesQuery.data?.map((employee) => (
                  <EmployeeRowEditor
                    key={`${employee.id}-${employee.updated_at}`}
                    storeId={store.id}
                    employee={employee}
                    onUpdated={async () => {
                      await queryClient.invalidateQueries({
                        queryKey: ['store-employees', store.id],
                      });
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}