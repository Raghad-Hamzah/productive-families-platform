import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../app/useAuth';
import { LockIcon, StoreIcon, TagIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import './storeManagement.css';
import {
  ADMIN_PERMISSION_VALUES,
  adminReviewDecisionSchema,
  documentReviewDecisionSchema,
  grantSupervisorPermissionSchema,
} from '../schemas/adminSchemas';
import {
  grantSupervisorPermission,
  listAdminStores,
  listAdminVerificationDocuments,
  listAuditLogs,
  listSupervisorPermissions,
  reviewAdminStore,
  reviewAdminVerificationDocument,
  updateSupervisorPermission,
} from '../services/adminService';
import {
  fetchProtectedDocumentBlob,
  type VerificationDocumentItem,
} from '../services/storeManagementService';
import type { StoreDetails } from '../services/storesService';
import type { AdminPermissionCode } from '../types/auth';
import type {
  StoreStatus,
  VerificationDocumentStatus,
  VerificationDocumentType,
} from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';

type AdminTab = 'stores' | 'documents' | 'supervisors' | 'audit';

type DocumentPreviewState = {
  docId: number;
  url: string;
  mimeType: string;
};

const ADMIN_PERMISSION_LABELS: Record<AdminPermissionCode, string> = {
  manage_users: 'إدارة المستخدمين',
  manage_stores: 'إدارة ومراجعة المتاجر',
  manage_verification_documents: 'مراجعة وثائق التحقق',
  manage_products: 'إدارة المنتجات',
  manage_comments: 'إدارة التعليقات',
  manage_reports: 'إدارة البلاغات',
  manage_subscriptions: 'إدارة الاشتراكات',
  manage_campaigns: 'إدارة الحملات',
  view_platform_analytics: 'عرض تحليلات المنصة',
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

function AdminStoreReviewCard({
  store,
  currentUserId,
  onReviewed,
}: {
  store: StoreDetails;
  currentUserId: number;
  onReviewed: () => Promise<void>;
}) {
  const [reviewNote, setReviewNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const reviewMutation = useMutation({
    mutationFn: (payload: {
      status: 'approved' | 'rejected' | 'suspended';
      review_note?: string;
    }) => reviewAdminStore(store.id, payload),
  });

  const isOwnStore = store.owner_id === currentUserId;

  async function submitDecision(status: 'approved' | 'rejected' | 'suspended') {
    setNoteError(null);
    setActionError(null);
    setActionSuccess(null);

    const parsed = adminReviewDecisionSchema.safeParse({
      status,
      review_note: reviewNote,
    });

    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setNoteError(errors.review_note ?? 'يرجى التحقق من ملاحظة المراجعة.');
      return;
    }

    try {
      await reviewMutation.mutateAsync({
        status: parsed.data.status,
        review_note: parsed.data.review_note,
      });
      await onReviewed();
      setReviewNote('');
      setActionSuccess(
        `تم تحديث حالة المتجر إلى: ${STORE_STATUS_LABELS[parsed.data.status]}.`,
      );
    } catch (error) {
      setActionError(
        extractSubmissionError(error, 'تعذر حفظ قرار مراجعة المتجر.').message,
      );
    }
  }

  return (
    <article className="employee-row">
      <div className="employee-row-header">
        <div>
          <strong>{store.name}</strong>
          <p className="muted-line">
            المالك: {store.owner_name ?? `#${store.owner_id}`}
            {store.district_name
              ? ` — ${store.governorate_name ? `${store.governorate_name} / ` : ''}${store.district_name}`
              : ''}
          </p>
        </div>
        <span className={`status-badge ${store.status}`}>
          {STORE_STATUS_LABELS[store.status]}
        </span>
      </div>

      {store.description ? (
        <p style={{ margin: 0, fontSize: '0.92rem' }}>{store.description}</p>
      ) : null}

      {actionSuccess ? (
        <div className="form-banner-success" role="status">
          {actionSuccess}
        </div>
      ) : null}
      {actionError ? (
        <div className="form-banner-error" role="alert">
          {actionError}
        </div>
      ) : null}

      {isOwnStore ? (
        <div className="form-banner-info" role="note">
          لا يمكن للمشرف أو المدير مراجعة أو اعتماد متجره الشخصي.
        </div>
      ) : (
        <div className="form-stack">
          <div className="form-field">
            <label htmlFor={`store_note_${store.id}`}>
              ملاحظة المراجعة (إجبارية عند الرفض)
            </label>
            <input
              id={`store_note_${store.id}`}
              type="text"
              placeholder="اكتب سبب الرفض أو ملاحظة التوثيق..."
              value={reviewNote}
              disabled={reviewMutation.isPending}
              onChange={(event) => setReviewNote(event.target.value)}
            />
            {noteError ? (
              <span className="field-error" role="alert">
                {noteError}
              </span>
            ) : null}
          </div>

          <div className="profile-actions-row">
            <button
              type="button"
              className="btn-secondary"
              disabled={reviewMutation.isPending}
              onClick={() => void submitDecision('approved')}
            >
              اعتماد المتجر
            </button>
            <button
              type="button"
              className="btn-danger-outline"
              disabled={reviewMutation.isPending}
              onClick={() => void submitDecision('rejected')}
            >
              رفض المتجر
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={reviewMutation.isPending}
              onClick={() => void submitDecision('suspended')}
            >
              إيقاف المتجر
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function AdminDocReviewCard({
  doc,
  isPreviewLoading,
  onPreview,
  onReviewed,
}: {
  doc: VerificationDocumentItem;
  isPreviewLoading: boolean;
  onPreview: (doc: VerificationDocumentItem) => Promise<void>;
  onReviewed: () => Promise<void>;
}) {
  const [reviewNote, setReviewNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const reviewMutation = useMutation({
    mutationFn: (payload: { status: 'approved' | 'rejected'; review_note?: string }) =>
      reviewAdminVerificationDocument(doc.id, payload),
  });

  async function submitDecision(status: 'approved' | 'rejected') {
    setNoteError(null);
    setActionError(null);
    setActionSuccess(null);

    const parsed = documentReviewDecisionSchema.safeParse({
      status,
      review_note: reviewNote,
    });

    if (!parsed.success) {
      const errors = mapZodErrorToFieldErrors(parsed.error);
      setNoteError(errors.review_note ?? 'يرجى كتابة سبب الرفض.');
      return;
    }

    try {
      await reviewMutation.mutateAsync({
        status: parsed.data.status,
        review_note: parsed.data.review_note,
      });
      await onReviewed();
      setReviewNote('');
      setActionSuccess(
        `تم تحديث حالة الوثيقة إلى: ${DOC_STATUS_LABELS[parsed.data.status]}.`,
      );
    } catch (error) {
      setActionError(
        extractSubmissionError(error, 'تعذر مراجعة وثيقة التحقق.').message,
      );
    }
  }

  return (
    <article className="employee-row">
      <div className="employee-row-header">
        <div>
          <strong>
            {DOC_TYPE_LABELS[doc.document_type]} —{' '}
            {doc.store_name ?? `متجر #${doc.store_id}`}
          </strong>
          <p className="muted-line">رقم الوثيقة: #{doc.id}</p>
        </div>
        <span className={`status-badge ${doc.status}`}>
          {DOC_STATUS_LABELS[doc.status]}
        </span>
      </div>

      {doc.review_note ? (
        <div className="form-banner-info" role="note">
          الملاحظة المحفوظة: {doc.review_note}
        </div>
      ) : null}

      {actionSuccess ? (
        <div className="form-banner-success" role="status">
          {actionSuccess}
        </div>
      ) : null}
      {actionError ? (
        <div className="form-banner-error" role="alert">
          {actionError}
        </div>
      ) : null}

      <div className="form-field">
        <label htmlFor={`doc_note_${doc.id}`}>
          ملاحظة المراجعة (إجبارية عند الرفض)
        </label>
        <input
          id={`doc_note_${doc.id}`}
          type="text"
          placeholder="مثال: الصورة غير واضحة أو منتهية الصلاحية..."
          value={reviewNote}
          disabled={reviewMutation.isPending}
          onChange={(event) => setReviewNote(event.target.value)}
        />
        {noteError ? (
          <span className="field-error" role="alert">
            {noteError}
          </span>
        ) : null}
      </div>

      <div className="profile-actions-row">
        <button
          type="button"
          className="btn-secondary"
          disabled={isPreviewLoading}
          onClick={() => void onPreview(doc)}
        >
          {isPreviewLoading ? 'جاري التحميل الآمن...' : 'معاينة الملف المحمي'}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={reviewMutation.isPending}
          onClick={() => void submitDecision('approved')}
        >
          اعتماد الوثيقة
        </button>
        <button
          type="button"
          className="btn-danger-outline"
          disabled={reviewMutation.isPending}
          onClick={() => void submitDecision('rejected')}
        >
          رفض الوثيقة
        </button>
      </div>
    </article>
  );
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isSuperuser = Boolean(user?.isSuperuser);
  const permissions = user?.adminPermissions ?? [];

  const canManageStores =
    isSuperuser || permissions.includes('manage_stores');
  const canManageDocs =
    isSuperuser || permissions.includes('manage_verification_documents');

  const availableTabs: Array<{ id: AdminTab; label: string }> = [
    ...(canManageStores ? [{ id: 'stores' as const, label: 'مراجعة المتاجر' }] : []),
    ...(canManageDocs ? [{ id: 'documents' as const, label: 'وثائق التحقق' }] : []),
    ...(isSuperuser ? [{ id: 'supervisors' as const, label: 'صلاحيات المشرفين' }] : []),
    ...(isSuperuser ? [{ id: 'audit' as const, label: 'سجل التدقيق' }] : []),
  ];

  const [selectedTab, setSelectedTab] = useState<AdminTab>(
    availableTabs[0]?.id ?? 'stores',
  );
  const activeTab = availableTabs.some((t) => t.id === selectedTab)
    ? selectedTab
    : (availableTabs[0]?.id ?? 'stores');

  const [storeStatusFilter, setStoreStatusFilter] = useState<StoreStatus | ''>('pending');
  const [docStatusFilter, setDocStatusFilter] = useState<
    VerificationDocumentStatus | ''
  >('pending');

  const [preview, setPreview] = useState<DocumentPreviewState | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);

  const [supervisorEmail, setSupervisorEmail] = useState('');
  const [supervisorCode, setSupervisorCode] =
    useState<AdminPermissionCode>('manage_stores');
  const [permFieldErrors, setPermFieldErrors] = useState<FieldErrorMap>({});
  const [permError, setPermError] = useState<string | null>(null);
  const [permSuccess, setPermSuccess] = useState<string | null>(null);

  const storesQuery = useQuery({
    queryKey: ['admin', 'stores', storeStatusFilter],
    queryFn: () =>
      listAdminStores(storeStatusFilter || undefined),
    enabled: Boolean(user && canManageStores && activeTab === 'stores'),
  });

  const docsQuery = useQuery({
    queryKey: ['admin', 'verification-documents', docStatusFilter],
    queryFn: () =>
      listAdminVerificationDocuments(docStatusFilter || undefined),
    enabled: Boolean(user && canManageDocs && activeTab === 'documents'),
  });

  const permissionsQuery = useQuery({
    queryKey: ['admin', 'supervisor-permissions'],
    queryFn: listSupervisorPermissions,
    enabled: Boolean(user && isSuperuser && activeTab === 'supervisors'),
  });

  const auditLogsQuery = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: listAuditLogs,
    enabled: Boolean(user && isSuperuser && activeTab === 'audit'),
  });

  const grantMutation = useMutation({
    mutationFn: grantSupervisorPermission,
  });

  const togglePermMutation = useMutation({
    mutationFn: ({ id, nextActive }: { id: number; nextActive: boolean }) =>
      updateSupervisorPermission(id, nextActive),
  });

  useEffect(() => {
    return () => {
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview?.url]);

  async function handlePreviewDocument(doc: VerificationDocumentItem) {
    setPreviewError(null);
    setPreviewLoadingId(doc.id);

    try {
      const blob = await fetchProtectedDocumentBlob(doc.id);
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
      setPreview({
        docId: doc.id,
        url: URL.createObjectURL(blob),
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

  async function handleGrantPermission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPermError(null);
    setPermSuccess(null);

    const parsed = grantSupervisorPermissionSchema.safeParse({
      email: supervisorEmail,
      permission_code: supervisorCode,
    });

    if (!parsed.success) {
      setPermFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setPermFieldErrors({});

    try {
      await grantMutation.mutateAsync({
        email: parsed.data.email,
        permission_code: parsed.data.permission_code,
      });
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'supervisor-permissions'],
      });
      setSupervisorEmail('');
      setPermSuccess('تم منح الصلاحية للمشرف بنجاح.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر منح الصلاحية. تأكد من البريد الإلكتروني وأن المستخدم ليس مديرًا رئيسيًا.',
      );
      setPermError(parsedError.message);
      setPermFieldErrors(parsedError.fieldErrors);
    }
  }

  async function handleTogglePermission(id: number, currentActive: boolean) {
    setPermError(null);
    setPermSuccess(null);

    try {
      await togglePermMutation.mutateAsync({
        id,
        nextActive: !currentActive,
      });
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'supervisor-permissions'],
      });
      setPermSuccess(
        currentActive ? 'تم تعطيل الصلاحية بنجاح.' : 'تم تفعيل الصلاحية بنجاح.',
      );
    } catch (error) {
      setPermError(
        extractSubmissionError(error, 'تعذر تحديث حالة الصلاحية.').message,
      );
    }
  }

  return (
    <div className="stores-shell">
      <section className="dashboard-card">
        <div className="employee-row-header">
          <div>
            <h1 style={{ margin: '0 0 0.35rem', color: 'var(--accent-primary-dark)' }}>
              لوحة الإدارة والمراجعة
            </h1>
            <p className="form-subtitle" style={{ margin: 0 }}>
              متابعة ومراجعة المتاجر والوثائق وإدارة صلاحيات المشرفين بأمان.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="role-pill">
              <LockIcon size={14} />
              <span>2FA مُتحقَّق</span>
            </span>
            <span className="role-pill">
              <StoreIcon size={14} />
              <span>{isSuperuser ? 'مدير رئيسي' : 'مشرف'}</span>
            </span>
          </div>
        </div>

        {!isSuperuser && permissions.length > 0 ? (
          <div className="filter-chips" style={{ marginTop: '0.9rem' }}>
            {permissions.map((perm) => (
              <span key={perm} className="status-badge approved">
                <TagIcon size={12} />
                <span style={{ marginInlineStart: '0.25rem' }}>
                  {ADMIN_PERMISSION_LABELS[perm] ?? perm}
                </span>
              </span>
            ))}
          </div>
        ) : null}

        {availableTabs.length > 0 ? (
          <div className="tabs-bar" role="tablist" aria-label="أقسام لوحة الإدارة">
            {availableTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`tab-btn${activeTab === tab.id ? ' active' : ''}`}
                onClick={() => setSelectedTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {availableTabs.length === 0 ? (
        <section className="dashboard-card">
          <EmptyState
            title="صلاحياتك جاهزة للإصدارات القادمة"
            description="صلاحياتك الحالية مخصصة لوحدات المنتجات والتعليقات والبلاغات أو الاشتراكات القادمة في v0.3–v0.5."
          />
        </section>
      ) : null}

      {activeTab === 'stores' && canManageStores ? (
        <section className="dashboard-card">
          <h2>مراجعة المتاجر</h2>
          <div className="filter-chips" style={{ margin: '0.75rem 0 1rem' }}>
            {(['pending', 'approved', 'rejected', 'suspended', ''] as const).map(
              (statusOption) => (
                <button
                  key={statusOption || 'all'}
                  type="button"
                  className={`chip-btn${storeStatusFilter === statusOption ? ' active' : ''}`}
                  onClick={() => setStoreStatusFilter(statusOption)}
                >
                  {statusOption ? STORE_STATUS_LABELS[statusOption] : 'الكل'}
                </button>
              ),
            )}
          </div>

          {storesQuery.isPending ? (
            <LoadingState label="جاري تحميل قائمة المتاجر..." />
          ) : storesQuery.isError ? (
            <ErrorState
              message="تعذر تحميل متاجر المراجعة."
              onRetry={() => void storesQuery.refetch()}
            />
          ) : (storesQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              title="لا توجد متاجر مطابقة للتصفية"
              description="جرّب اختيار حالة أخرى أو اعرض الكل."
            />
          ) : (
            <div className="form-stack">
              {storesQuery.data?.map((store) => (
                <AdminStoreReviewCard
                  key={`${store.id}-${store.updated_at}`}
                  store={store}
                  currentUserId={user?.id ?? 0}
                  onReviewed={async () => {
                    await queryClient.invalidateQueries({
                      queryKey: ['admin', 'stores'],
                    });
                  }}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {activeTab === 'documents' && canManageDocs ? (
        <section className="dashboard-card">
          <h2>مراجعة وثائق التحقق المحمية</h2>

          <div className="filter-chips" style={{ margin: '0.75rem 0 1rem' }}>
            {(['pending', 'approved', 'rejected', ''] as const).map(
              (statusOption) => (
                <button
                  key={statusOption || 'all'}
                  type="button"
                  className={`chip-btn${docStatusFilter === statusOption ? ' active' : ''}`}
                  onClick={() => setDocStatusFilter(statusOption)}
                >
                  {statusOption ? DOC_STATUS_LABELS[statusOption] : 'الكل'}
                </button>
              ),
            )}
          </div>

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
            <LoadingState label="جاري تحميل وثائق التحقق..." />
          ) : docsQuery.isError ? (
            <ErrorState
              message="تعذر تحميل وثائق التحقق."
              onRetry={() => void docsQuery.refetch()}
            />
          ) : (docsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              title="لا توجد وثائق مطابقة للتصفية"
              description="لا توجد وثائق تحقق في هذه الحالة حاليًا."
            />
          ) : (
            <div className="form-stack">
              {docsQuery.data?.map((doc) => (
                <AdminDocReviewCard
                  key={`${doc.id}-${doc.status}`}
                  doc={doc}
                  isPreviewLoading={previewLoadingId === doc.id}
                  onPreview={handlePreviewDocument}
                  onReviewed={async () => {
                    await queryClient.invalidateQueries({
                      queryKey: ['admin', 'verification-documents'],
                    });
                  }}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {activeTab === 'supervisors' && isSuperuser ? (
        <div className="stores-shell">
          <section className="dashboard-card">
            <h2>منح صلاحية لمشرف</h2>
            <p className="form-subtitle">
              هذه الصفحة حصرية للمدير الرئيسي لتحديد صلاحيات المشرفين والتحقق منها لحظيًا.
            </p>

            {permSuccess ? (
              <div className="form-banner-success" role="status">
                {permSuccess}
              </div>
            ) : null}
            {permError ? (
              <div className="form-banner-error" role="alert">
                {permError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(event) => void handleGrantPermission(event)}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="supervisor_email">البريد الإلكتروني للمشرف</label>
                <input
                  id="supervisor_email"
                  type="email"
                  dir="ltr"
                  placeholder="supervisor@example.com"
                  value={supervisorEmail}
                  onChange={(event) => setSupervisorEmail(event.target.value)}
                />
                {permFieldErrors.email ? (
                  <span className="field-error" role="alert">
                    {permFieldErrors.email}
                  </span>
                ) : null}
              </div>

              <div className="form-field">
                <label htmlFor="supervisor_permission_code">الصلاحية الإدارية</label>
                <select
                  id="supervisor_permission_code"
                  value={supervisorCode}
                  onChange={(event) =>
                    setSupervisorCode(event.target.value as AdminPermissionCode)
                  }
                >
                  {ADMIN_PERMISSION_VALUES.map((code) => (
                    <option key={code} value={code}>
                      {ADMIN_PERMISSION_LABELS[code]}
                    </option>
                  ))}
                </select>
                {permFieldErrors.permission_code ? (
                  <span className="field-error" role="alert">
                    {permFieldErrors.permission_code}
                  </span>
                ) : null}
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={grantMutation.isPending}
              >
                {grantMutation.isPending ? 'جاري المنح...' : 'منح الصلاحية'}
              </button>
            </form>
          </section>

          <section className="dashboard-card">
            <h2>سجل صلاحيات المشرفين</h2>

            {permissionsQuery.isPending ? (
              <LoadingState label="جاري تحميل صلاحيات المشرفين..." />
            ) : permissionsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل قائمة الصلاحيات."
                onRetry={() => void permissionsQuery.refetch()}
              />
            ) : (permissionsQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                title="لا توجد صلاحيات مسجلة لمشرفين بعد"
                description="استخدم النموذج أعلاه لمنح صلاحية لمستخدم مسجل."
              />
            ) : (
              <div className="form-stack">
                {permissionsQuery.data?.map((perm) => (
                  <article key={perm.id} className="employee-row">
                    <div className="employee-row-header">
                      <div>
                        <strong>
                          {perm.user_name ?? perm.user_email ?? `مستخدم #${perm.user_id}`}
                        </strong>
                        {perm.user_email && perm.user_name ? (
                          <p className="muted-line">{perm.user_email}</p>
                        ) : null}
                        <p className="muted-line">
                          {ADMIN_PERMISSION_LABELS[perm.permission_code]}
                        </p>
                      </div>
                      <span
                        className={`status-badge ${perm.is_active ? 'active' : 'ended'}`}
                      >
                        {perm.is_active ? 'فعالة' : 'معطلة'}
                      </span>
                    </div>

                    <div>
                      <button
                        type="button"
                        className={
                          perm.is_active ? 'btn-danger-outline' : 'btn-secondary'
                        }
                        disabled={togglePermMutation.isPending}
                        onClick={() =>
                          void handleTogglePermission(perm.id, perm.is_active)
                        }
                      >
                        {perm.is_active ? 'تعطيل الصلاحية' : 'تفعيل الصلاحية'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'audit' && isSuperuser ? (
        <section className="dashboard-card">
          <h2>سجل التدقيق الأمني (AuditLog)</h2>

          {auditLogsQuery.isPending ? (
            <LoadingState label="جاري تحميل سجل التدقيق..." />
          ) : auditLogsQuery.isError ? (
            <ErrorState
              message="تعذر تحميل سجل التدقيق."
              onRetry={() => void auditLogsQuery.refetch()}
            />
          ) : (auditLogsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              title="لا توجد سجلات تدقيق بعد"
              description="تُسجل هنا تلقائيًا العمليات الإدارية الحساسة ومحاولات 2FA."
            />
          ) : (
            <div className="form-stack">
              {auditLogsQuery.data?.map((log) => (
                <article key={log.id} className="employee-row">
                  <div className="employee-row-header">
                    <strong>
                      {log.action} — {log.target_type}
                      {log.target_id !== null ? ` #${log.target_id}` : ''}
                    </strong>
                    <span className="status-badge">#{log.id}</span>
                  </div>
                  <p className="muted-line">
                    المنفذ: {log.actor_email ?? log.actor_name ?? `#${log.actor_id ?? '-'}`}
                    {log.ip_address ? ` • IP: ${log.ip_address}` : ''}
                  </p>
                  <p className="muted-line" dir="ltr" style={{ textAlign: 'start' }}>
                    {log.created_at}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}