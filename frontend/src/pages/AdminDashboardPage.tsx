import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { AdminDateFilterPopover } from '../components/AdminDateFilterPopover';
import { matchesDateRangeFilter } from '../utils/dateFilters';
import {
  AddCircleIcon,
  BarChartIcon,
  ChevronLeftIcon,
  ClipboardOrdersIcon,
  ClockIcon,
  CloseIcon,
  EyeIcon,
  FlagIcon,
  GroupIcon,
  MegaphoneIcon,
  PencilIcon,
  PinIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreApprovedIcon,
  StoreIcon,
  SupportIcon,
  TagIcon,
  TrashIcon,
  UserIcon,
} from '../components/AppIcons';
import { AdminAnalyticsSection } from './AdminAnalyticsSection';
import { AdminCampaignsSection } from './AdminCampaignsSection';
import { AdminLocationsSection } from './AdminLocationsSection';
import {
  AdminNotificationsSection,
  AdminOffersSection,
  AdminOrdersSection,
  AdminOverviewSection,
  AdminProductEngagementSection,
  AdminProductsSection,
  AdminStoreEmployeesSection,
  AdminStoreEngagementSection,
} from './AdminPanelSections';
import { AdminReportsSection } from './AdminReportsSection';
import { AdminSettingsSection } from './AdminSettingsSection';
import { AdminSupportSection } from './AdminSupportSection';
import { AdminUsersPromoteSection } from './AdminUsersPromoteSection';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  ADMIN_PERMISSION_VALUES,
  adminReviewDecisionSchema,
  documentReviewDecisionSchema,
  grantSupervisorPermissionSchema,
} from '../schemas/adminSchemas';
import { categoryFormSchema } from '../schemas/catalogSchemas';
import {
  createCategory,
  listCategories,
  updateCategory,
} from '../services/catalogService';
import type { Category } from '../types/catalog';
import {
  grantSupervisorPermission,
  listAdminStores,
  listAdminVerificationDocuments,
  listAuditLogs,
  listSupervisorPermissions,
  reviewAdminStore,
  reviewAdminVerificationDocument,
  updateSupervisorPermission,
  type SupervisorPermissionItem,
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
import { STORE_STATUS_LABELS } from './storeLabels';
import './storeManagement.css';

type AdminTab =
  | 'overview'
  | 'profile_security'
  | 'products'
  | 'offers'
  | 'categories'
  | 'product_engagement'
  | 'stores'
  | 'store_requests'
  | 'documents'
  | 'store_engagement'
  | 'campaigns'
  | 'orders'
  | 'users'
  | 'supervisors'
  | 'store_employees'
  | 'audit'
  | 'reports'
  | 'merchant_chats'
  | 'support'
  | 'notifications'
  | 'locations'
  | 'analytics'
  | 'settings';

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

const ADMIN_ROLE_BADGE_LABELS: Record<AdminPermissionCode, string> = {
  manage_users: 'مشرف مستخدمين',
  manage_stores: 'مشرف متاجر',
  manage_verification_documents: 'مشرف وثائق',
  manage_products: 'مشرف محتوى',
  manage_comments: 'مشرف تعليقات',
  manage_reports: 'مشرف بلاغات',
  manage_subscriptions: 'مشرف اشتراكات',
  manage_campaigns: 'مشرف حملات',
  view_platform_analytics: 'مشرف تقارير',
};

const ADMIN_DOC_TYPE_LABELS: Record<VerificationDocumentType, string> = {
  identity: 'هوية وطنية',
  license: 'رخصة / تصريح',
  other: 'وثيقة أخرى',
  social_link: 'رابط حساب تواصل',
  text_note: 'مذكرة نصية',
};

const ADMIN_DOC_STATUS_LABELS: Record<VerificationDocumentStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'مقبولة',
  rejected: 'مرفوضة',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  create_category: 'إضافة تصنيف',
  update_category: 'تعديل تصنيف',
  moderate_product: 'تعديل إشرافي لمنتج',
  archive_product: 'أرشفة منتج',
  delete_product_comment: 'حذف تعليق',
  review_product_report: 'مراجعة بلاغ',
  create_seasonal_campaign: 'إنشاء حملة مناسبات ومواسم',
  update_seasonal_campaign: 'تعديل حملة مناسبات ومواسم',
  setup_admin_password: 'إعداد كلمة مرور الإدارة',
  verify_admin_password_success: 'تحقق ناجح من كلمة مرور الإدارة',
  verify_admin_password_failed: 'محاولة فاشلة لكلمة مرور الإدارة',
  change_admin_password: 'تغيير كلمة مرور الإدارة',
  change_admin_password_failed: 'محاولة فاشلة لتغيير كلمة مرور الإدارة',
  request_admin_password_reset: 'طلب استعادة كلمة مرور الإدارة',
  reset_admin_password: 'إعادة تعيين كلمة مرور الإدارة',
  reset_admin_password_failed: 'محاولة فاشلة لإعادة تعيين كلمة مرور الإدارة',
  setup_2fa: 'إعداد المصادقة الثنائية',
  enable_2fa: 'تفعيل المصادقة الثنائية',
  create_2fa_challenge: 'إنشاء تحدي المصادقة الثنائية',
  verify_2fa_success: 'تحقق ناجح من المصادقة الثنائية',
  verify_2fa_failed: 'محاولة فاشلة للمصادقة الثنائية',
  admin_2fa_verified: 'تفعيل/التحقق من المصادقة الثنائية',
  admin_2fa_failed: 'محاولة فاشلة للمصادقة الثنائية',
  approve_store: 'اعتماد متجر',
  reject_store: 'رفض متجر',
  suspend_store: 'إيقاف متجر',
  store_reviewed: 'مراجعة المتجر',
  store_approved: 'اعتماد المتجر',
  store_rejected: 'رفض المتجر',
  store_suspended: 'إيقاف المتجر',
  approve_verification_document: 'قبول وثيقة تحقق',
  reject_verification_document: 'رفض وثيقة تحقق',
  document_reviewed: 'مراجعة وثيقة تحقق',
  verification_document_reviewed: 'مراجعة وثيقة تحقق',
  grant_supervisor_permission: 'منح صلاحية مشرف',
  enable_supervisor_permission: 'تفعيل صلاحية مشرف',
  disable_supervisor_permission: 'تعطيل صلاحية مشرف',
  permission_granted: 'منح صلاحية مشرف',
  permission_updated: 'تحديث صلاحية مشرف',
  permission_revoked: 'تعطيل صلاحية مشرف',
  category_created: 'إضافة تصنيف',
  category_updated: 'تعديل تصنيف',
  report_reviewed: 'مراجعة بلاغ',
  campaign_created: 'إنشاء حملة مناسبات ومواسم',
  campaign_updated: 'تعديل حملة مناسبات ومواسم',
  comment_deleted: 'حذف تعليق',
  product_archived: 'أرشفة منتج',
};

const AUDIT_TARGET_LABELS: Record<string, string> = {
  store: 'متجر',
  verificationdocument: 'وثيقة تحقق',
  verification_document: 'وثيقة تحقق',
  category: 'تصنيف',
  product: 'منتج',
  productcomment: 'تعليق',
  comment: 'تعليق',
  productreport: 'بلاغ',
  report: 'بلاغ',
  seasonalcampaign: 'حملة موسمية',
  campaign: 'حملة موسمية',
  adminpanelsecurity: 'أمان لوحة الإدارة',
  supervisorpermission: 'صلاحية مشرف',
  admin_permission: 'صلاحية مشرف',
  user: 'مستخدم',
};

function translateAuditAction(action: string): string {
  const normalized = action.trim().toLowerCase();
  return AUDIT_ACTION_LABELS[normalized] ?? action.replace(/_/g, ' ');
}

function translateAuditTarget(targetType: string): string {
  const normalized = targetType.trim().toLowerCase();
  return AUDIT_TARGET_LABELS[normalized] ?? targetType.replace(/_/g, ' ');
}

function StoreReviewModal({
  store,
  currentUserId,
  onReviewed,
  onClose,
}: {
  store: StoreDetails;
  currentUserId: number;
  onReviewed: () => Promise<void>;
  onClose: () => void;
}) {
  const [reviewNote, setReviewNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
    } catch (error) {
      setActionError(
        extractSubmissionError(error, 'تعذر حفظ قرار مراجعة المتجر.').message,
      );
    }
  }

  return (
    <div
      className="nataj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-store-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="nataj-modal-card nataj-emp-modal">
        <div className="nataj-emp-modal-head">
          <div className="nataj-confirm-dialog-title-wrap">
            <span className="nataj-confirm-icon-badge">
              <StoreIcon size={22} />
            </span>
            <div>
              <h3 id="review-store-modal-title" className="nataj-confirm-dialog-title">
                مراجعة المتجر: {store.name}
              </h3>
              <p className="muted-line">
                المالك: {store.owner_name ?? `#${store.owner_id}`}
                {store.district_name
                  ? ` — ${store.governorate_name ? `${store.governorate_name} / ` : ''}${store.district_name}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="nataj-modal-close-btn"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        {store.description ? (
          <p className="nataj-confirm-dialog-desc">{store.description}</p>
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
                className="nataj-pill-input"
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

            <div className="nataj-confirm-dialog-actions">
              <button
                type="button"
                className="nataj-confirm-btn-primary"
                disabled={reviewMutation.isPending}
                onClick={() => void submitDecision('approved')}
              >
                اعتماد المتجر
              </button>
              <button
                type="button"
                className="nataj-confirm-btn-danger"
                disabled={reviewMutation.isPending}
                onClick={() => void submitDecision('rejected')}
              >
                رفض المتجر
              </button>
              <button
                type="button"
                className="nataj-confirm-btn-cancel"
                disabled={reviewMutation.isPending}
                onClick={() => void submitDecision('suspended')}
              >
                إيقاف المتجر
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DocumentReviewModal({
  doc,
  isPreviewLoading,
  preview,
  previewError,
  onClearPreview,
  onPreview,
  onReviewed,
  onClose,
}: {
  doc: VerificationDocumentItem;
  isPreviewLoading: boolean;
  preview: DocumentPreviewState | null;
  previewError: string | null;
  onClearPreview: () => void;
  onPreview: (doc: VerificationDocumentItem) => Promise<void>;
  onReviewed: () => Promise<void>;
  onClose: () => void;
}) {
  const [reviewNote, setReviewNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const reviewMutation = useMutation({
    mutationFn: (payload: { status: 'approved' | 'rejected'; review_note?: string }) =>
      reviewAdminVerificationDocument(doc.id, payload),
  });

  async function submitDecision(status: 'approved' | 'rejected') {
    setNoteError(null);
    setActionError(null);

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
    } catch (error) {
      setActionError(
        extractSubmissionError(error, 'تعذر مراجعة وثيقة التحقق.').message,
      );
    }
  }

  return (
    <div
      className="nataj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-doc-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="nataj-modal-card nataj-emp-modal">
        <div className="nataj-emp-modal-head">
          <div className="nataj-confirm-dialog-title-wrap">
            <span className="nataj-confirm-icon-badge">
              <ShieldCheckIcon size={22} />
            </span>
            <div>
              <h3 id="review-doc-modal-title" className="nataj-confirm-dialog-title">
                {ADMIN_DOC_TYPE_LABELS[doc.document_type]} —{' '}
                {doc.store_name ?? `متجر #${doc.store_id}`}
              </h3>
              <p className="muted-line">رقم الوثيقة: #{doc.id}</p>
            </div>
          </div>

          <button
            type="button"
            className="nataj-modal-close-btn"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        {doc.review_note ? (
          <div className="form-banner-info" role="note">
            الملاحظة المحفوظة: {doc.review_note}
          </div>
        ) : null}

        {actionError ? (
          <div className="form-banner-error" role="alert">
            {actionError}
          </div>
        ) : null}

        <div>
          {doc.external_url ? (
            <div className="form-banner-info" role="note" style={{ marginBottom: '0.65rem' }}>
              <strong>الرابط المرفق:</strong>{' '}
              <a href={doc.external_url} target="_blank" rel="noreferrer" dir="ltr">
                {doc.external_url}
              </a>
            </div>
          ) : null}

          {doc.note ? (
            <div className="form-banner-info" role="note" style={{ marginBottom: '0.65rem' }}>
              <strong>النص التوضيحي:</strong> {doc.note}
            </div>
          ) : null}

          {doc.file ? (
            <button
              type="button"
              className="nataj-tune-btn"
              disabled={isPreviewLoading}
              onClick={() => void onPreview(doc)}
            >
              <EyeIcon size={17} />
              <span>
                {isPreviewLoading ? 'جاري التحميل الآمن...' : 'معاينة الملف المحمي'}
              </span>
            </button>
          ) : null}
        </div>

        {previewError ? (
          <div className="form-banner-error" role="alert">
            {previewError}
          </div>
        ) : null}

        {preview && preview.docId === doc.id ? (
          <div className="doc-preview-box">
            <div className="employee-row-header">
              <strong>معاينة الوثيقة المحمية #{preview.docId}</strong>
              <button
                type="button"
                className="btn-secondary"
                onClick={onClearPreview}
              >
                إغلاق المعاينة
              </button>
            </div>
            {preview.mimeType.startsWith('image/') ? (
              <img
                src={preview.url}
                alt={`وثيقة رقم ${preview.docId}`}
                style={{
                  maxWidth: '100%',
                  maxHeight: '320px',
                  borderRadius: '0.85rem',
                  objectFit: 'contain',
                }}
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

        <div className="form-stack">
          <div className="form-field">
            <label htmlFor={`doc_note_${doc.id}`}>
              ملاحظة المراجعة (إجبارية عند الرفض)
            </label>
            <input
              id={`doc_note_${doc.id}`}
              type="text"
              className="nataj-pill-input"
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

          <div className="nataj-confirm-dialog-actions">
            <button
              type="button"
              className="nataj-confirm-btn-primary"
              disabled={reviewMutation.isPending}
              onClick={() => void submitDecision('approved')}
            >
              اعتماد الوثيقة
            </button>
            <button
              type="button"
              className="nataj-confirm-btn-danger"
              disabled={reviewMutation.isPending}
              onClick={() => void submitDecision('rejected')}
            >
              رفض الوثيقة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type StoreDocGroup = {
  storeId: number;
  storeName: string;
  latestCreatedAt: string;
  docs: VerificationDocumentItem[];
};

function GroupedDocumentsReviewModal({
  group,
  previewLoadingId,
  preview,
  previewError,
  onClearPreview,
  onPreview,
  onReviewedDoc,
  onClose,
}: {
  group: StoreDocGroup;
  previewLoadingId: number | null;
  preview: DocumentPreviewState | null;
  previewError: string | null;
  onClearPreview: () => void;
  onPreview: (doc: VerificationDocumentItem) => Promise<void>;
  onReviewedDoc: (docId: number) => Promise<void>;
  onClose: () => void;
}) {
  const [notesByDocId, setNotesByDocId] = useState<Record<number, string>>({});
  const [errorsByDocId, setErrorsByDocId] = useState<Record<number, string>>({});
  const [pendingDocId, setPendingDocId] = useState<number | null>(null);

  const reviewMutation = useMutation({
    mutationFn: ({
      docId,
      status,
      review_note,
    }: {
      docId: number;
      status: 'approved' | 'rejected';
      review_note?: string;
    }) => reviewAdminVerificationDocument(docId, { status, review_note }),
  });

  async function submitDocDecision(
    docItem: VerificationDocumentItem,
    status: 'approved' | 'rejected',
  ) {
    const note = notesByDocId[docItem.id] ?? '';
    const parsed = documentReviewDecisionSchema.safeParse({
      status,
      review_note: note,
    });
    if (!parsed.success) {
      const fields = mapZodErrorToFieldErrors(parsed.error);
      setErrorsByDocId((prev) => ({
        ...prev,
        [docItem.id]: fields.review_note ?? 'يرجى كتابة سبب الرفض.',
      }));
      return;
    }

    setErrorsByDocId((prev) => ({ ...prev, [docItem.id]: '' }));
    setPendingDocId(docItem.id);
    try {
      await reviewMutation.mutateAsync({
        docId: docItem.id,
        status: parsed.data.status,
        review_note: parsed.data.review_note,
      });
      await onReviewedDoc(docItem.id);
    } catch (error) {
      setErrorsByDocId((prev) => ({
        ...prev,
        [docItem.id]: extractSubmissionError(
          error,
          'تعذر مراجعة هذه الوثيقة.',
        ).message,
      }));
    } finally {
      setPendingDocId(null);
    }
  }

  return (
    <div
      className="nataj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grouped-docs-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="nataj-modal-card nataj-emp-modal" style={{ maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="nataj-emp-modal-head">
          <div className="nataj-confirm-dialog-title-wrap">
            <span className="nataj-confirm-icon-badge">
              <ShieldCheckIcon size={22} />
            </span>
            <div>
              <h3 id="grouped-docs-modal-title" className="nataj-confirm-dialog-title">
                وثائق التوثيق — {group.storeName}
              </h3>
              <p className="muted-line">{group.docs.length} وثائق مرفوعة للمتجر</p>
            </div>
          </div>

          <button
            type="button"
            className="nataj-modal-close-btn"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        {previewError ? (
          <div className="form-banner-error" role="alert">
            {previewError}
          </div>
        ) : null}

        <div style={{ display: 'grid', gap: '1rem', marginTop: '0.75rem' }}>
          {group.docs.map((doc) => (
            <div
              key={doc.id}
              style={{
                border: '1px solid #e2dccf',
                borderRadius: '14px',
                padding: '0.9rem 1rem',
                background: '#fcfaf5',
                display: 'grid',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <strong>
                  {ADMIN_DOC_TYPE_LABELS[doc.document_type]} (#{doc.id})
                </strong>
                <span className={`status-badge ${doc.status}`}>
                  {ADMIN_DOC_STATUS_LABELS[doc.status]}
                </span>
              </div>

              {doc.external_url ? (
                <a href={doc.external_url} target="_blank" rel="noreferrer" dir="ltr">
                  {doc.external_url}
                </a>
              ) : null}

              {doc.note ? <p style={{ margin: 0 }}>{doc.note}</p> : null}

              {doc.file ? (
                <div>
                  <button
                    type="button"
                    className="nataj-tune-btn"
                    disabled={previewLoadingId === doc.id}
                    onClick={() => void onPreview(doc)}
                  >
                    <EyeIcon size={17} />
                    <span>
                      {previewLoadingId === doc.id
                        ? 'جاري التحميل الآمن...'
                        : 'معاينة الملف المحمي'}
                    </span>
                  </button>
                </div>
              ) : null}

              {preview && preview.docId === doc.id ? (
                <div className="doc-preview-box">
                  <div className="employee-row-header">
                    <strong>معاينة الوثيقة #{preview.docId}</strong>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={onClearPreview}
                    >
                      إغلاق المعاينة
                    </button>
                  </div>
                  {preview.mimeType.startsWith('image/') ? (
                    <img
                      src={preview.url}
                      alt={`وثيقة ${preview.docId}`}
                      style={{ maxWidth: '100%', maxHeight: '260px', borderRadius: '0.75rem', objectFit: 'contain' }}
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

              <input
                type="text"
                className="nataj-pill-input"
                aria-label={`ملاحظة المراجعة للوثيقة ${doc.id}`}
                placeholder="ملاحظة المراجعة (إجبارية عند الرفض)..."
                value={notesByDocId[doc.id] ?? ''}
                disabled={pendingDocId === doc.id}
                onChange={(event) =>
                  setNotesByDocId((prev) => ({
                    ...prev,
                    [doc.id]: event.target.value,
                  }))
                }
              />

              {errorsByDocId[doc.id] ? (
                <span className="field-error" role="alert">
                  {errorsByDocId[doc.id]}
                </span>
              ) : null}

              <div className="nataj-confirm-dialog-actions">
                <button
                  type="button"
                  className="nataj-confirm-btn-primary"
                  disabled={pendingDocId === doc.id}
                  onClick={() => void submitDocDecision(doc, 'approved')}
                >
                  اعتماد الوثيقة
                </button>
                <button
                  type="button"
                  className="nataj-confirm-btn-danger"
                  disabled={pendingDocId === doc.id}
                  onClick={() => void submitDocDecision(doc, 'rejected')}
                >
                  رفض الوثيقة
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const isSuperuser = Boolean(user?.isSuperuser);
  const permissions = user?.adminPermissions ?? [];

  const canManageStores = isSuperuser || permissions.includes('manage_stores');
  const canManageDocs =
    isSuperuser || permissions.includes('manage_verification_documents');
  const canManageProducts =
    isSuperuser || permissions.includes('manage_products');
  const canManageReports =
    isSuperuser || permissions.includes('manage_reports');
  const canManageCampaigns =
    isSuperuser || permissions.includes('manage_campaigns');
  const canViewAnalytics =
    isSuperuser || permissions.includes('view_platform_analytics');

  const availableTabs: AdminTab[] = [
    'overview',
    'profile_security',
    ...(canManageProducts
      ? (['products', 'offers', 'categories', 'product_engagement'] as const)
      : []),
    ...(canManageStores
      ? (['stores', 'store_requests', 'store_engagement', 'orders', 'locations'] as const)
      : []),
    ...(canManageDocs ? (['documents'] as const) : []),
    ...(canManageCampaigns ? (['campaigns'] as const) : []),
    ...(isSuperuser
      ? (['users', 'supervisors', 'store_employees', 'audit'] as const)
      : []),
    ...(canManageReports ? (['reports', 'merchant_chats', 'support'] as const) : []),
    'notifications',
    ...(canViewAnalytics ? (['analytics'] as const) : []),
    'settings',
  ];

  const tabFromUrl = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab =
    tabFromUrl && availableTabs.includes(tabFromUrl)
      ? tabFromUrl
      : (availableTabs[0] ?? 'overview');

  const [storeStatusFilter, setStoreStatusFilter] = useState<StoreStatus | ''>(
    'pending',
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [storeSearch, setStoreSearch] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<
    VerificationDocumentStatus | ''
  >('pending');
  const [docSearch, setDocSearch] = useState('');
  const [supervisorSearch, setSupervisorSearch] = useState('');
  const [supervisorFromDate, setSupervisorFromDate] = useState('');
  const [supervisorToDate, setSupervisorToDate] = useState('');
  const [supervisorStateFilter, setSupervisorStateFilter] = useState<
    'all' | 'active' | 'inactive'
  >('all');
  const [supervisorPermFilter, setSupervisorPermFilter] = useState<
    AdminPermissionCode | ''
  >('');
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');

  const [reviewingStore, setReviewingStore] = useState<StoreDetails | null>(null);
  const [reviewingDoc, setReviewingDoc] =
    useState<VerificationDocumentItem | null>(null);
  const [reviewingDocGroup, setReviewingDocGroup] =
    useState<StoreDocGroup | null>(null);
  const [confirmTogglePermission, setConfirmTogglePermission] =
    useState<SupervisorPermissionItem | null>(null);
  const [confirmToggleCategory, setConfirmToggleCategory] =
    useState<Category | null>(null);
  const [supervisorModal, setSupervisorModal] = useState<
    | { mode: 'add' }
    | { mode: 'edit'; supervisor: SupervisorPermissionItem }
    | null
  >(null);
  const [actionBannerState, setActionBannerState] = useState<{
    tab: AdminTab;
    message: string;
  } | null>(null);
  const adminActionBanner =
    actionBannerState?.tab === activeTab ? actionBannerState.message : null;
  const setAdminActionBanner = (message: string | null) =>
    setActionBannerState(message ? { tab: activeTab, message } : null);

  const [preview, setPreview] = useState<DocumentPreviewState | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);

  const [supervisorEmail, setSupervisorEmail] = useState('');
  const [supervisorCode, setSupervisorCode] =
    useState<AdminPermissionCode>('manage_stores');
  const [permFieldErrors, setPermFieldErrors] = useState<FieldErrorMap>({});
  const [permErrorState, setPermErrorState] = useState<{
    tab: AdminTab;
    message: string;
  } | null>(null);
  const [permSuccessState, setPermSuccessState] = useState<{
    tab: AdminTab;
    message: string;
  } | null>(null);
  const permError =
    permErrorState?.tab === activeTab ? permErrorState.message : null;
  const permSuccess =
    permSuccessState?.tab === activeTab ? permSuccessState.message : null;
  const setPermError = (message: string | null) =>
    setPermErrorState(message ? { tab: activeTab, message } : null);
  const setPermSuccess = (message: string | null) =>
    setPermSuccessState(message ? { tab: activeTab, message } : null);

  const [catSearch, setCatSearch] = useState('');
  const [catStatusFilter, setCatStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [catFromDate, setCatFromDate] = useState('');
  const [catToDate, setCatToDate] = useState('');
  const [categoryModal, setCategoryModal] = useState<
    | { mode: 'add' }
    | { mode: 'edit'; category: Category }
    | null
  >(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [catFieldErrors, setCatFieldErrors] = useState<FieldErrorMap>({});
  const [catError, setCatError] = useState<string | null>(null);

  const allStoresSummaryQuery = useQuery({
    queryKey: ['admin', 'stores', 'summary-all'],
    queryFn: () => listAdminStores(),
    enabled: Boolean(user && canManageStores),
  });

  const storesQuery = useQuery({
    queryKey: ['admin', 'stores', storeStatusFilter],
    queryFn: () => listAdminStores(storeStatusFilter || undefined),
    enabled: Boolean(user && canManageStores),
  });

  const allDocsSummaryQuery = useQuery({
    queryKey: ['admin', 'verification-documents', 'summary-all'],
    queryFn: () => listAdminVerificationDocuments(),
    enabled: Boolean(user && canManageDocs),
  });

  const docsQuery = useQuery({
    queryKey: ['admin', 'verification-documents', docStatusFilter],
    queryFn: () => listAdminVerificationDocuments(docStatusFilter || undefined),
    enabled: Boolean(user && canManageDocs),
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

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => listCategories(),
    enabled: Boolean(user && canManageProducts && activeTab === 'categories'),
  });

  const saveCategoryMutation = useMutation({
    mutationFn: async () => {
      if (categoryModal?.mode === 'edit') {
        return updateCategory(categoryModal.category.id, {
          name: catName.trim(),
          description: catDesc.trim(),
          is_active: catActive,
        });
      }
      return createCategory({
        name: catName.trim(),
        description: catDesc.trim(),
        is_active: catActive,
      });
    },
  });

  const toggleCategoryMutation = useMutation({
    mutationFn: ({ id, nextActive }: { id: number; nextActive: boolean }) =>
      updateCategory(id, { is_active: nextActive }),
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

  async function handleGrantSupervisorPermission(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!supervisorModal) return;

    const targetEmail =
      supervisorModal.mode === 'add'
        ? supervisorEmail
        : (supervisorModal.supervisor.user_email ?? '');

    if (!targetEmail && supervisorModal.mode === 'edit') {
      setPermError('تعذر تحديد البريد الإلكتروني للمشرف.');
      return;
    }

    setPermError(null);
    setPermSuccess(null);

    const parsed = grantSupervisorPermissionSchema.safeParse({
      email: targetEmail,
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
      setSupervisorModal(null);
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

  const matchesDateRange = (createdAt?: string) =>
    matchesDateRangeFilter(createdAt, dateFrom, dateTo);

  const storesList = storesQuery.data ?? [];
  const filteredStores = storesList.filter((store) => {
    if (!matchesDateRange(store.created_at)) return false;
    const q = storeSearch.trim().toLowerCase();
    if (!q) return true;
    return `${store.name} ${store.owner_name ?? ''}`.toLowerCase().includes(q);
  });

  const docsList = docsQuery.data ?? [];
  const filteredDocs = docsList.filter((doc) => {
    if (!matchesDateRange(doc.created_at)) return false;
    const q = docSearch.trim().toLowerCase();
    if (!q) return true;
    return `${doc.store_name ?? ''} ${ADMIN_DOC_TYPE_LABELS[doc.document_type]}`
      .toLowerCase()
      .includes(q);
  });

  const docGroupsMap = new Map<number, StoreDocGroup>();
  for (const doc of filteredDocs) {
    const existing = docGroupsMap.get(doc.store_id);
    if (!existing) {
      docGroupsMap.set(doc.store_id, {
        storeId: doc.store_id,
        storeName: doc.store_name ?? `متجر #${doc.store_id}`,
        latestCreatedAt: doc.created_at,
        docs: [doc],
      });
    } else {
      existing.docs.push(doc);
      if (doc.created_at > existing.latestCreatedAt) {
        existing.latestCreatedAt = doc.created_at;
      }
    }
  }
  const groupedDocsList = Array.from(docGroupsMap.values());

  const allStoresForSummary = allStoresSummaryQuery.data ?? storesList;
  const allDocsForSummary = allDocsSummaryQuery.data ?? docsList;

  const pendingStoresCount = allStoresForSummary.filter(
    (s) => s.status === 'pending',
  ).length;
  const approvedStoresCount = allStoresForSummary.filter(
    (s) => s.status === 'approved',
  ).length;
  const rejectedStoresCount = allStoresForSummary.filter(
    (s) => s.status === 'rejected' || s.status === 'suspended',
  ).length;
  const pendingDocsCount = allDocsForSummary.filter(
    (d) => d.status === 'pending',
  ).length;
  const approvedDocsCount = allDocsForSummary.filter(
    (d) => d.status === 'approved',
  ).length;
  const rejectedDocsCount = allDocsForSummary.filter(
    (d) => d.status === 'rejected',
  ).length;

  const filteredPermissions = (permissionsQuery.data ?? []).filter((perm) => {
    if (supervisorStateFilter === 'active' && !perm.is_active) return false;
    if (supervisorStateFilter === 'inactive' && perm.is_active) return false;
    if (supervisorPermFilter && perm.permission_code !== supervisorPermFilter) {
      return false;
    }
    if (!matchesDateRangeFilter(perm.created_at, supervisorFromDate, supervisorToDate)) {
      return false;
    }
    const q = supervisorSearch.trim().toLowerCase();
    if (!q) return true;
    const permLabel = ADMIN_PERMISSION_LABELS[perm.permission_code] ?? '';
    return `${perm.user_name ?? ''} ${perm.user_email ?? ''} ${permLabel}`
      .toLowerCase()
      .includes(q);
  });

  const filteredAuditLogs = (auditLogsQuery.data ?? []).filter((log) =>
    matchesDateRangeFilter(log.created_at, auditFromDate, auditToDate),
  );

  const formatDateCell = (iso?: string | null) =>
    iso ? iso.slice(0, 10).replace(/-/g, '/') : '—';

  return (
    <div className="nataj-admin-dashboard">
      {activeTab === 'supervisors' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ShieldCheckIcon size={32} />
            </span>
            <div>
              <h1>إدارة صلاحيات المشرفين</h1>
              <p className="nataj-admin-heading-sub">
                إدارة الصلاحيات وتحديد صلاحيات المشرفين في النظام
              </p>
            </div>
          </div>

          {isSuperuser ? (
            <button
              type="button"
              className="nataj-primary-pill-btn"
              onClick={() => {
                setPermError(null);
                setPermFieldErrors({});
                setSupervisorEmail('');
                setSupervisorCode('manage_stores');
                setSupervisorModal({ mode: 'add' });
              }}
            >
              <AddCircleIcon size={20} />
              <span>إضافة مشرف جديد</span>
            </button>
          ) : null}
        </header>
      ) : activeTab === 'audit' ? (
        <header className="nataj-admin-stitch-heading centered">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ClipboardOrdersIcon size={32} />
            </span>
            <h1>سجل التدقيق الأمني</h1>
          </div>
        </header>
      ) : activeTab === 'reports' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <FlagIcon size={30} />
            </span>
            <div>
              <h1>إدارة البلاغات</h1>
              <p className="nataj-admin-heading-sub">
                متابعة ومعالجة بلاغات المستخدمين والمتاجر
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'campaigns' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <MegaphoneIcon size={30} />
            </span>
            <div>
              <h1>إدارة حملات المناسبات الخاصة والمواسم</h1>
              <p className="nataj-admin-heading-sub is-dark">
                عرض وإدارة حملات المناسبات الخاصة والمواسم (حملة واحدة نشطة فقط في كل وقت)
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'categories' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <TagIcon size={30} />
            </span>
            <div>
              <h1>إدارة التصنيفات</h1>
              <p className="nataj-admin-heading-sub">
                إضافة وتعديل وتنظيم تصنيفات المنتجات في المنصة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'overview' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <BarChartIcon size={30} />
            </span>
            <div>
              <h1>نظرة عامة على المنصة</h1>
              <p className="nataj-admin-heading-sub">
                مؤشرات الأداء الرئيسية ونمو المستخدمين والمتاجر والطلبات والتوصيات الذكية
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'profile_security' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ShieldCheckIcon size={30} />
            </span>
            <div>
              <h1>الملف الشخصي وأمان المشرف</h1>
              <p className="nataj-admin-heading-sub">
                إدارة كلمة المرور الإدارية والتحقق الثنائي 2FA لحسابك
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'products' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <TagIcon size={30} />
            </span>
            <div>
              <h1>إدارة منتجات المنصة</h1>
              <p className="nataj-admin-heading-sub">
                استعراض ومراقبة منتجات الأسر المنتجة وحالتها ومخزونها
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'offers' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <TagIcon size={30} />
            </span>
            <div>
              <h1>العروض الترويجية</h1>
              <p className="nataj-admin-heading-sub">
                متابعة العروض والخصومات النشطة في المنصة بالريال اليمني والسعودي
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'product_engagement' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <BarChartIcon size={30} />
            </span>
            <div>
              <h1>تفاعل المنتجات</h1>
              <p className="nataj-admin-heading-sub">
                مؤشرات الإعجابات والتعليقات والمفضلة على منتجات المنصة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'store_requests' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ClipboardOrdersIcon size={30} />
            </span>
            <div>
              <h1>طلبات فتح المتاجر</h1>
              <p className="nataj-admin-heading-sub">
                مراجعة طلبات تسجيل متاجر الأسر المنتجة الجديدة واعتمادها
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'store_engagement' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <BarChartIcon size={30} />
            </span>
            <div>
              <h1>تفاعل المتاجر</h1>
              <p className="nataj-admin-heading-sub">
                المتابعات وترتيب أعلى المتاجر تفاعلًا وطلبًا على المنصة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'orders' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ClipboardOrdersIcon size={30} />
            </span>
            <div>
              <h1>إدارة الطلبات</h1>
              <p className="nataj-admin-heading-sub">
                متابعة طلبات المنصة وحالاتها بالريال اليمني (YER) والسعودي (SAR)
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'users' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <UserIcon size={30} />
            </span>
            <div>
              <h1>إدارة المستخدمين</h1>
              <p className="nataj-admin-heading-sub">
                البحث بالاسم أو @username أو البريد ومعاينة الحسابات والترقية لمشرف
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'store_employees' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <GroupIcon size={30} />
            </span>
            <div>
              <h1>موظفو المتاجر والدعوات</h1>
              <p className="nataj-admin-heading-sub">
                متابعة موظفي الأسر المنتجة ودعوات الانضمام النشطة والمعلّقة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'merchant_chats' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <SupportIcon size={30} />
            </span>
            <div>
              <h1>مراسلة التجار</h1>
              <p className="nataj-admin-heading-sub">
                محادثات الدعم المباشر مع متاجر الأسر المنتجة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'notifications' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <MegaphoneIcon size={30} />
            </span>
            <div>
              <h1>إشعارات الإدارة والرسائل الموجّهة</h1>
              <p className="nataj-admin-heading-sub">
                متابعة إشعارات النظام وإرسال بطاقات إشعار رسمية (ADMIN_NOTICE)
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'analytics' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <BarChartIcon size={30} />
            </span>
            <div>
              <h1>التقارير والإحصائيات</h1>
              <p className="nataj-admin-heading-sub">
                نظرة شاملة على نمو المنصة والمستخدمين والمتاجر والمنتجات والعروض
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'support' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <SupportIcon size={30} />
            </span>
            <div>
              <h1>تذاكر ومحادثات الدعم</h1>
              <p className="nataj-admin-heading-sub">
                متابعة تذاكر العملاء والرد المباشر على محادثات دعم المتاجر
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'locations' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <PinIcon size={30} />
            </span>
            <div>
              <h1>إدارة المحافظات والمديريات</h1>
              <p className="nataj-admin-heading-sub">
                إضافة وتعديل وتفعيل المناطق الجغرافية المتاحة في المنصة
              </p>
            </div>
          </div>
        </header>
      ) : activeTab === 'settings' ? (
        <header className="nataj-admin-stitch-heading">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <SettingsIcon size={30} />
            </span>
            <div>
              <h1>إعدادات لوحة الإدارة والأمان</h1>
              <p className="nataj-admin-heading-sub">
                إدارة كلمة مرور لوحة الإدارة والتحقق الثنائي 2FA
              </p>
            </div>
          </div>
        </header>
      ) : (
        <header className="nataj-admin-stitch-heading centered">
          <div className="nataj-admin-heading-main">
            <span className="nataj-admin-heading-icon">
              <ClipboardOrdersIcon size={32} />
            </span>
            <h1>مراجعة المتاجر والوثائق المعلّقة</h1>
          </div>
        </header>
      )}

      {!isSuperuser && permissions.length > 0 ? (
        <div className="filter-chips">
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

      {availableTabs.length === 0 ? (
        <section className="dashboard-card">
          <EmptyState
            title="صلاحياتك جاهزة"
            description="صلاحياتك الحالية مخصصة للوحدات المصرح لك بها في لوحة الإدارة."
          />
        </section>
      ) : null}

      {adminActionBanner ? (
        <div className="form-banner-success" role="status">
          {adminActionBanner}
        </div>
      ) : null}

      {(activeTab === 'stores' || activeTab === 'store_requests') && canManageStores ? (
        <section aria-label="ملخص الحالة الحية" className="nataj-admin-kpi-grid">
          <article className="nataj-kpi-card nataj-kpi-sage">
            <span className="nataj-kpi-corner-icon">
              <StoreApprovedIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allStoresSummaryQuery.isPending ? '—' : approvedStoresCount}
              </strong>
              <span>متجر معتمد</span>
            </div>
          </article>

          <article className="nataj-kpi-card nataj-kpi-beige">
            <span className="nataj-kpi-corner-icon warm">
              <StoreIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allStoresSummaryQuery.isPending ? '—' : pendingStoresCount}
              </strong>
              <span>متجر قيد المراجعة</span>
            </div>
          </article>

          <article className="nataj-kpi-card nataj-kpi-sage">
            <span className="nataj-kpi-corner-icon">
              <ClockIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allStoresSummaryQuery.isPending ? '—' : rejectedStoresCount}
              </strong>
              <span>متجر مرفوض / موقوف</span>
            </div>
          </article>
        </section>
      ) : activeTab === 'documents' && canManageDocs ? (
        <section aria-label="ملخص وثائق التحقق" className="nataj-admin-kpi-grid">
          <article className="nataj-kpi-card nataj-kpi-sage">
            <span className="nataj-kpi-corner-icon">
              <ShieldCheckIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allDocsSummaryQuery.isPending ? '—' : approvedDocsCount}
              </strong>
              <span>وثيقة مقبولة</span>
            </div>
          </article>

          <article className="nataj-kpi-card nataj-kpi-beige">
            <span className="nataj-kpi-corner-icon warm">
              <ClockIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allDocsSummaryQuery.isPending ? '—' : pendingDocsCount}
              </strong>
              <span>وثيقة معلّقة</span>
            </div>
          </article>

          <article className="nataj-kpi-card nataj-kpi-sage">
            <span className="nataj-kpi-corner-icon">
              <CloseIcon size={28} />
            </span>
            <div className="nataj-kpi-text">
              <strong>
                {allDocsSummaryQuery.isPending ? '—' : rejectedDocsCount}
              </strong>
              <span>وثيقة مرفوضة</span>
            </div>
          </article>
        </section>
      ) : null}

      {(activeTab === 'stores' || activeTab === 'store_requests') && canManageStores ? (
        <>
          <div className="nataj-admin-white-filters">
            <AdminDateFilterPopover
              fromDate={dateFrom}
              toDate={dateTo}
              variant="white"
              dialogLabel="تصفية المتاجر بالتاريخ"
              onChange={(nextFrom, nextTo) => {
                setDateFrom(nextFrom);
                setDateTo(nextTo);
              }}
            />

            {canManageDocs ? (
              <div className="nataj-white-select-wrap">
                <select
                  aria-label="جميع الأنواع"
                  className="nataj-white-select-pill"
                  value="stores"
                  onChange={(event) => {
                    if (event.target.value === 'documents') {
                      setSearchParams({ tab: 'documents' });
                    }
                  }}
                >
                  <option value="stores">جميع الأنواع (المتاجر)</option>
                  <option value="documents">وثائق التحقق</option>
                </select>
              </div>
            ) : null}

            <div className="nataj-white-select-wrap">
              <select
                aria-label="جميع الطلبات"
                className="nataj-white-select-pill"
                value={storeStatusFilter}
                onChange={(event) =>
                  setStoreStatusFilter(event.target.value as StoreStatus | '')
                }
              >
                <option value="pending">قيد المراجعة</option>
                <option value="approved">معتمد</option>
                <option value="rejected">مرفوض</option>
                <option value="suspended">موقوف</option>
                <option value="">جميع الطلبات</option>
              </select>
            </div>

            <div className="nataj-white-search-pill">
              <input
                type="search"
                placeholder="ابحث باسم المتجر أو التاجر..."
                aria-label="ابحث باسم المتجر أو التاجر"
                value={storeSearch}
                onChange={(event) => setStoreSearch(event.target.value)}
              />
              <SearchIcon size={18} />
            </div>
          </div>

          <section className="nataj-table-card" aria-label="جدول مراجعة المتاجر">
            {storesQuery.isPending ? (
              <LoadingState label="جاري تحميل قائمة المتاجر..." />
            ) : storesQuery.isError ? (
              <ErrorState
                message="تعذر تحميل متاجر المراجعة."
                onRetry={() => void storesQuery.refetch()}
              />
            ) : filteredStores.length === 0 ? (
              <EmptyState
                title="لا توجد متاجر مطابقة للتصفية"
                description="جرّب اختيار حالة أخرى أو اعرض جميع الطلبات."
              />
            ) : (
              <div className="nataj-table-scroll">
                <table className="nataj-emp-table">
                  <thead>
                    <tr>
                      <th scope="col">المتجر</th>
                      <th scope="col">صاحب المتجر</th>
                      <th scope="col">الموقع</th>
                      <th scope="col">تاريخ الطلب</th>
                      <th scope="col" className="text-center">الحالة</th>
                      <th scope="col" className="text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStores.map((store) => (
                      <tr key={store.id}>
                        <td>
                          <div className="nataj-work-card-main">
                            {store.logo ? (
                              <img
                                src={store.logo}
                                alt={store.name}
                                className="nataj-admin-store-avatar"
                              />
                            ) : (
                              <span className="nataj-admin-store-avatar-fallback">
                                {store.name.trim().charAt(0) || 'م'}
                              </span>
                            )}
                            <div className="nataj-emp-name-cell">
                              <strong>{store.name}</strong>
                              {store.description ? <span>{store.description}</span> : null}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="nataj-inline-user-cell">
                            <UserIcon size={16} />
                            <span>{store.owner_name ?? `#${store.owner_id}`}</span>
                          </span>
                        </td>

                        <td>
                          <span>
                            {store.district_name
                              ? `${store.governorate_name ? `${store.governorate_name} / ` : ''}${store.district_name}`
                              : '—'}
                          </span>
                        </td>

                        <td className="tabular-nums">
                          {formatDateCell(store.created_at)}
                        </td>

                        <td className="text-center">
                          <span className={`status-badge ${store.status}`}>
                            {STORE_STATUS_LABELS[store.status]}
                          </span>
                        </td>

                        <td className="text-center">
                          <button
                            type="button"
                            className="nataj-review-pill-btn"
                            onClick={() => setReviewingStore(store)}
                          >
                            <ChevronLeftIcon size={16} />
                            <span>مراجعة</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {activeTab === 'documents' && canManageDocs ? (
        <>
          <div className="nataj-admin-white-filters">
            <AdminDateFilterPopover
              fromDate={dateFrom}
              toDate={dateTo}
              variant="white"
              dialogLabel="تصفية الوثائق بالتاريخ"
              onChange={(nextFrom, nextTo) => {
                setDateFrom(nextFrom);
                setDateTo(nextTo);
              }}
            />

            {canManageStores ? (
              <div className="nataj-white-select-wrap">
                <select
                  aria-label="جميع الأنواع"
                  className="nataj-white-select-pill"
                  value="documents"
                  onChange={(event) => {
                    if (event.target.value === 'stores') {
                      setSearchParams({ tab: 'stores' });
                    }
                  }}
                >
                  <option value="documents">جميع الأنواع (الوثائق)</option>
                  <option value="stores">طلبات المتاجر</option>
                </select>
              </div>
            ) : null}

            <div className="nataj-white-select-wrap">
              <select
                aria-label="جميع الطلبات"
                className="nataj-white-select-pill"
                value={docStatusFilter}
                onChange={(event) =>
                  setDocStatusFilter(
                    event.target.value as VerificationDocumentStatus | '',
                  )
                }
              >
                <option value="pending">قيد المراجعة</option>
                <option value="approved">مقبولة</option>
                <option value="rejected">مرفوضة</option>
                <option value="">جميع الطلبات</option>
              </select>
            </div>

            <div className="nataj-white-search-pill">
              <input
                type="search"
                placeholder="ابحث باسم المتجر أو نوع الوثيقة..."
                aria-label="ابحث في الوثائق"
                value={docSearch}
                onChange={(event) => setDocSearch(event.target.value)}
              />
              <SearchIcon size={18} />
            </div>
          </div>

          <section className="nataj-table-card" aria-label="جدول مراجعة وثائق التحقق">
            {docsQuery.isPending ? (
              <LoadingState label="جاري تحميل وثائق التحقق..." />
            ) : docsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل وثائق التحقق."
                onRetry={() => void docsQuery.refetch()}
              />
            ) : filteredDocs.length === 0 ? (
              <EmptyState
                title="لا توجد وثائق مطابقة للتصفية"
                description="لا توجد وثائق تحقق في هذه الحالة حاليًا."
              />
            ) : (
              <div className="nataj-table-scroll">
                <table className="nataj-emp-table">
                  <thead>
                    <tr>
                      <th scope="col">الوثيقة</th>
                      <th scope="col">المتجر</th>
                      <th scope="col">تاريخ الرفع</th>
                      <th scope="col" className="text-center">الحالة</th>
                      <th scope="col" className="text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docStatusFilter === ''
                      ? groupedDocsList.map((group) => {
                          const pendingCount = group.docs.filter(
                            (d) => d.status === 'pending',
                          ).length;
                          const allApproved = group.docs.every(
                            (d) => d.status === 'approved',
                          );
                          return (
                            <tr key={`store-doc-group-${group.storeId}`}>
                              <td>
                                <div className="nataj-emp-name-cell">
                                  <strong>{group.storeName}</strong>
                                  <span>{group.docs.length} وثائق مرفوعة</span>
                                </div>
                              </td>

                              <td>{group.storeName}</td>

                              <td className="tabular-nums">
                                {formatDateCell(group.latestCreatedAt)}
                              </td>

                              <td className="text-center">
                                <span
                                  className={`status-badge ${
                                    pendingCount > 0
                                      ? 'pending'
                                      : allApproved
                                        ? 'approved'
                                        : 'rejected'
                                  }`}
                                >
                                  {pendingCount > 0
                                    ? `${pendingCount} قيد المراجعة`
                                    : allApproved
                                      ? 'مقبولة بالكامل'
                                      : 'تحتاج متابعة'}
                                </span>
                              </td>

                              <td className="text-center">
                                <button
                                  type="button"
                                  className="nataj-review-pill-btn"
                                  onClick={() => setReviewingDocGroup(group)}
                                >
                                  <ChevronLeftIcon size={16} />
                                  <span>مراجعة</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      : filteredDocs.map((doc) => (
                          <tr key={doc.id}>
                            <td>
                              <div className="nataj-emp-name-cell">
                                <strong>
                                  {ADMIN_DOC_TYPE_LABELS[doc.document_type]} —{' '}
                                  {doc.store_name ?? `متجر #${doc.store_id}`}
                                </strong>
                                <span>وثيقة رقم #{doc.id}</span>
                              </div>
                            </td>

                            <td>{doc.store_name ?? `متجر #${doc.store_id}`}</td>

                            <td className="tabular-nums">
                              {formatDateCell(doc.created_at)}
                            </td>

                            <td className="text-center">
                              <span className={`status-badge ${doc.status}`}>
                                {ADMIN_DOC_STATUS_LABELS[doc.status]}
                              </span>
                            </td>

                            <td className="text-center">
                              <button
                                type="button"
                                className="nataj-review-pill-btn"
                                onClick={() => setReviewingDoc(doc)}
                              >
                                <ChevronLeftIcon size={16} />
                                <span>مراجعة</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {activeTab === 'supervisors' && isSuperuser ? (
        <>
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

          <div className="nataj-admin-beige-filters">
            <div className="nataj-beige-select-wrap">
              <select
                aria-label="حالة الحساب"
                className="nataj-beige-select-pill"
                value={supervisorStateFilter}
                onChange={(event) =>
                  setSupervisorStateFilter(
                    event.target.value as 'all' | 'active' | 'inactive',
                  )
                }
              >
                <option value="all">حالة الحساب</option>
                <option value="active">مفعل</option>
                <option value="inactive">موقوف</option>
              </select>
            </div>

            <div className="nataj-beige-select-wrap">
              <select
                aria-label="جميع الأدوار"
                className="nataj-beige-select-pill"
                value={supervisorPermFilter}
                onChange={(event) =>
                  setSupervisorPermFilter(
                    event.target.value as AdminPermissionCode | '',
                  )
                }
              >
                <option value="">جميع الأدوار</option>
                {ADMIN_PERMISSION_VALUES.map((code) => (
                  <option key={code} value={code}>
                    {ADMIN_ROLE_BADGE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>

            <div className="nataj-beige-search-pill">
              <input
                type="search"
                placeholder="البحث باسم المشرف..."
                aria-label="البحث باسم المشرف"
                value={supervisorSearch}
                onChange={(event) => setSupervisorSearch(event.target.value)}
              />
              <SearchIcon size={18} />
            </div>

            <AdminDateFilterPopover
              fromDate={supervisorFromDate}
              toDate={supervisorToDate}
              variant="beige"
              dialogLabel="تصفية المشرفين بالتاريخ"
              onChange={(nextFrom, nextTo) => {
                setSupervisorFromDate(nextFrom);
                setSupervisorToDate(nextTo);
              }}
            />
          </div>

          <section className="nataj-table-card" aria-label="سجل صلاحيات المشرفين">
            {permissionsQuery.isPending ? (
              <LoadingState label="جاري تحميل صلاحيات المشرفين..." />
            ) : permissionsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل قائمة الصلاحيات."
                onRetry={() => void permissionsQuery.refetch()}
              />
            ) : filteredPermissions.length === 0 ? (
              <EmptyState
                title="لا توجد صلاحيات مطابقة حاليًا"
                description="اضغط على زر «إضافة مشرف جديد» بالأعلى لمنح صلاحية لمستخدم مسجل."
              />
            ) : (
              <div className="nataj-table-scroll">
                <table className="nataj-emp-table">
                  <thead>
                    <tr>
                      <th scope="col">المشرف</th>
                      <th scope="col">الدور</th>
                      <th scope="col">الصلاحيات</th>
                      <th scope="col" className="text-center">حالة الحساب</th>
                      <th scope="col">تاريخ الإضافة</th>
                      <th scope="col" className="text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPermissions.map((perm) => (
                      <tr key={perm.id}>
                        <td>
                          <div className="nataj-work-card-main">
                            <span className="nataj-admin-store-avatar-fallback">
                              <UserIcon size={18} />
                            </span>
                            <div className="nataj-emp-name-cell">
                              <strong>
                                {perm.user_name ??
                                  perm.user_email ??
                                  `مستخدم #${perm.user_id}`}
                              </strong>
                              {perm.user_email && perm.user_name ? (
                                <span>{perm.user_email}</span>
                              ) : null}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="nataj-role-chip">
                            {ADMIN_ROLE_BADGE_LABELS[perm.permission_code] ?? 'مشرف'}
                          </span>
                        </td>

                        <td>
                          <span className="nataj-perm-item-chip">
                            {ADMIN_PERMISSION_LABELS[perm.permission_code]}
                          </span>
                        </td>

                        <td className="text-center">
                          <span
                            className={`nataj-dot-status ${perm.is_active ? 'active' : 'ended'}`}
                          >
                            <span className="nataj-status-dot" />
                            <span>{perm.is_active ? 'مفعل' : 'موقوف'}</span>
                          </span>
                        </td>

                        <td className="tabular-nums">
                          {formatDateCell(perm.created_at)}
                        </td>

                        <td className="text-center">
                          <div className="nataj-emp-actions-cell">
                            <button
                              type="button"
                              className="nataj-circle-soft-btn"
                              aria-label="تعديل الصلاحيات"
                              title="تعديل الصلاحيات"
                              onClick={() => {
                                setPermError(null);
                                setPermFieldErrors({});
                                setSupervisorCode(perm.permission_code);
                                setSupervisorModal({ mode: 'edit', supervisor: perm });
                              }}
                            >
                              <PencilIcon size={17} />
                            </button>

                            <button
                              type="button"
                              className="nataj-trash-icon-btn"
                              aria-label={
                                perm.is_active ? 'تعطيل الصلاحية' : 'تفعيل الصلاحية'
                              }
                              title={
                                perm.is_active ? 'تعطيل الصلاحية' : 'تفعيل الصلاحية'
                              }
                              disabled={togglePermMutation.isPending}
                              onClick={() => setConfirmTogglePermission(perm)}
                            >
                              <TrashIcon size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {filteredPermissions.length > 0 ? (
            <p className="nataj-table-count-footer">
              عرض 1 – {filteredPermissions.length} من {filteredPermissions.length} مشرفين
            </p>
          ) : null}

          <AdminUsersPromoteSection
            permissionLabels={ADMIN_PERMISSION_LABELS}
            onPromoted={(msg) => setAdminActionBanner(msg)}
          />
        </>
      ) : null}

      {activeTab === 'audit' && isSuperuser ? (
        <>
          <div className="nataj-admin-white-filters" style={{ marginBottom: '0.85rem' }}>
            <AdminDateFilterPopover
              fromDate={auditFromDate}
              toDate={auditToDate}
              variant="white"
              dialogLabel="تصفية سجل التدقيق بالتاريخ"
              onChange={(nextFrom, nextTo) => {
                setAuditFromDate(nextFrom);
                setAuditToDate(nextTo);
              }}
            />
          </div>

          <section className="nataj-table-card" aria-label="سجل التدقيق الأمني">
            {auditLogsQuery.isPending ? (
              <LoadingState label="جاري تحميل سجل التدقيق..." />
            ) : auditLogsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل سجل التدقيق."
                onRetry={() => void auditLogsQuery.refetch()}
              />
            ) : filteredAuditLogs.length === 0 ? (
              <EmptyState
                title="لا توجد سجلات تدقيق بعد"
                description="تُسجل هنا تلقائيًا العمليات الإدارية الحساسة ومحاولات المصادقة الثنائية."
              />
            ) : (
              <div className="nataj-table-scroll">
                <table className="nataj-emp-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">العملية</th>
                      <th scope="col">المنفذ</th>
                      <th scope="col">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td>
                          <span className="status-badge">#{log.id}</span>
                        </td>
                        <td>
                          <strong>
                            {log.action_label || translateAuditAction(log.action)}{' '}
                            —{' '}
                            {log.target_label ||
                              translateAuditTarget(log.target_type)}
                            {log.target_id !== null ? ` #${log.target_id}` : ''}
                          </strong>
                        </td>
                        <td>
                          <span>
                            {log.actor_email ??
                              log.actor_name ??
                              `#${log.actor_id ?? '-'}`}
                            {log.ip_address
                              ? ` • عنوان الشبكة: ${log.ip_address}`
                              : ''}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          {formatDateCell(log.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {activeTab === 'categories' && canManageProducts ? (
        <>
          <section aria-label="ملخص التصنيفات" className="nataj-admin-kpi-grid">
            <article className="nataj-kpi-card nataj-kpi-sage">
              <span className="nataj-kpi-corner-icon">
                <TagIcon size={28} />
              </span>
              <div className="nataj-kpi-text">
                <strong>
                  {categoriesQuery.isPending
                    ? '—'
                    : (categoriesQuery.data?.results.length ?? 0)}
                </strong>
                <span>عدد التصنيفات</span>
              </div>
            </article>

            <article className="nataj-kpi-card nataj-kpi-beige">
              <span className="nataj-kpi-corner-icon warm">
                <TagIcon size={28} />
              </span>
              <div className="nataj-kpi-text">
                <strong>
                  {categoriesQuery.isPending
                    ? '—'
                    : (categoriesQuery.data?.results ?? []).filter(
                        (c) => c.is_active,
                      ).length}
                </strong>
                <span>التصنيفات النشطة</span>
              </div>
            </article>
          </section>

          <div className="nataj-admin-cat-toolbar">
            <button
              type="button"
              className="nataj-primary-pill-btn"
              onClick={() => {
                setCatError(null);
                setCatFieldErrors({});
                setCatName('');
                setCatDesc('');
                setCatActive(true);
                setCategoryModal({ mode: 'add' });
              }}
            >
              <span>+ إضافة تصنيف جديد</span>
            </button>

            <div className="nataj-white-search-pill">
              <SearchIcon size={18} />
              <input
                type="search"
                placeholder="ابحث عن تصنيف..."
                aria-label="ابحث عن تصنيف"
                value={catSearch}
                onChange={(event) => setCatSearch(event.target.value)}
              />
            </div>

            <div className="nataj-white-select-wrap">
              <select
                aria-label="حالة التصنيف"
                className="nataj-white-select-pill"
                value={catStatusFilter}
                onChange={(event) =>
                  setCatStatusFilter(
                    event.target.value as 'all' | 'active' | 'inactive',
                  )
                }
              >
                <option value="all">جميع الحالات</option>
                <option value="active">نشط</option>
                <option value="inactive">غير نشط</option>
              </select>
            </div>

            <AdminDateFilterPopover
              fromDate={catFromDate}
              toDate={catToDate}
              variant="white"
              dialogLabel="تصفية التصنيفات بالتاريخ"
              onChange={(nextFrom, nextTo) => {
                setCatFromDate(nextFrom);
                setCatToDate(nextTo);
              }}
            />
          </div>

          <section className="nataj-table-card" aria-label="جدول التصنيفات">
            {categoriesQuery.isPending ? (
              <LoadingState label="جاري تحميل التصنيفات..." />
            ) : categoriesQuery.isError ? (
              <ErrorState
                message="تعذر تحميل قائمة التصنيفات."
                onRetry={() => void categoriesQuery.refetch()}
              />
            ) : (
              (() => {
                const filteredCategories = (
                  categoriesQuery.data?.results ?? []
                ).filter((cat) => {
                  if (catStatusFilter === 'active' && !cat.is_active)
                    return false;
                  if (catStatusFilter === 'inactive' && cat.is_active)
                    return false;
                  const createdDate = cat.created_at.slice(0, 10);
                  if (catFromDate && createdDate < catFromDate) return false;
                  if (catToDate && createdDate > catToDate) return false;
                  const q = catSearch.trim().toLowerCase();
                  if (!q) return true;
                  return `${cat.name} ${cat.description ?? ''}`
                    .toLowerCase()
                    .includes(q);
                });

                if (filteredCategories.length === 0) {
                  return (
                    <EmptyState
                      title="لا توجد تصنيفات مطابقة"
                      description="أضف تصنيفًا جديدًا أو عدّل خيارات البحث."
                    />
                  );
                }

                return (
                  <div className="nataj-table-scroll">
                    <table className="nataj-emp-table">
                      <thead>
                        <tr>
                          <th scope="col">اسم التصنيف</th>
                          <th scope="col" className="text-center">
                            عدد المنتجات
                          </th>
                          <th scope="col" className="text-center">
                            الحالة
                          </th>
                          <th scope="col" className="text-center">
                            تاريخ الإضافة
                          </th>
                          <th scope="col" className="text-center">
                            الإجراءات
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCategories.map((cat) => {
                          const catProductsCount = (
                            cat as Category & { products_count?: number }
                          ).products_count;
                          return (
                            <tr key={cat.id}>
                              <td>
                                <strong>{cat.name}</strong>
                              </td>
                              <td className="text-center tabular-nums">
                                {typeof catProductsCount === 'number'
                                  ? `${catProductsCount} منتج`
                                  : '0 منتج'}
                              </td>
                              <td className="text-center">
                                <span
                                  className={`status-badge ${cat.is_active ? 'approved' : 'suspended'}`}
                                >
                                  {cat.is_active ? 'نشط' : 'غير نشط'}
                                </span>
                              </td>
                              <td className="tabular-nums text-center">
                                {formatDateCell(cat.created_at)}
                              </td>
                              <td className="text-center">
                                <div className="nataj-inline-actions-cell">
                                  <button
                                    type="button"
                                    className="nataj-cat-edit-btn"
                                    onClick={() => {
                                      setCatError(null);
                                      setCatFieldErrors({});
                                      setCatName(cat.name);
                                      setCatDesc(cat.description ?? '');
                                      setCatActive(cat.is_active);
                                      setCategoryModal({
                                        mode: 'edit',
                                        category: cat,
                                      });
                                    }}
                                  >
                                    <PencilIcon size={15} />
                                    <span>تعديل</span>
                                  </button>

                                  <button
                                    type="button"
                                    className={`nataj-cat-trash-btn${cat.is_active ? '' : ' is-restore'}`}
                                    aria-label={
                                      cat.is_active
                                        ? `تعطيل ${cat.name}`
                                        : `تفعيل ${cat.name}`
                                    }
                                    title={cat.is_active ? 'تعطيل التصنيف' : 'تفعيل التصنيف'}
                                    disabled={toggleCategoryMutation.isPending}
                                    onClick={() => setConfirmToggleCategory(cat)}
                                  >
                                    <TrashIcon size={16} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()
            )}
          </section>

          {categoryModal ? (
            <div
              className="nataj-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-modal-title"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setCategoryModal(null);
                }
              }}
            >
              <div className="nataj-modal-card nataj-emp-modal">
                <div className="nataj-emp-modal-head">
                  <div className="nataj-confirm-dialog-title-wrap">
                    <span className="nataj-confirm-icon-badge">
                      <TagIcon size={22} />
                    </span>
                    <h2
                      id="category-modal-title"
                      className="nataj-confirm-dialog-title"
                    >
                      {categoryModal.mode === 'add'
                        ? 'إضافة تصنيف جديد'
                        : 'تعديل التصنيف'}
                    </h2>
                  </div>

                  <button
                    type="button"
                    className="nataj-modal-close-btn"
                    aria-label="إغلاق"
                    onClick={() => setCategoryModal(null)}
                  >
                    <CloseIcon size={20} />
                  </button>
                </div>

                {catError ? (
                  <div className="form-banner-error" role="alert">
                    {catError}
                  </div>
                ) : null}

                <form
                  className="form-stack"
                  noValidate
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setCatError(null);
                    setCatFieldErrors({});

                    const parsed = categoryFormSchema.safeParse({
                      name: catName,
                      description: catDesc,
                      is_active: catActive,
                    });

                    if (!parsed.success) {
                      setCatFieldErrors(mapZodErrorToFieldErrors(parsed.error));
                      return;
                    }

                    try {
                      await saveCategoryMutation.mutateAsync();
                      await Promise.all([
                        queryClient.invalidateQueries({
                          queryKey: ['admin', 'categories'],
                        }),
                        queryClient.invalidateQueries({
                          queryKey: ['catalog', 'categories'],
                        }),
                      ]);
                      setAdminActionBanner(
                        categoryModal.mode === 'add'
                          ? 'تمت إضافة التصنيف بنجاح.'
                          : 'تم تعديل التصنيف بنجاح.',
                      );
                      setCategoryModal(null);
                    } catch (error) {
                      const extracted = extractSubmissionError(
                        error,
                        'تعذر حفظ التصنيف.',
                      );
                      setCatError(extracted.message);
                      setCatFieldErrors(extracted.fieldErrors);
                    }
                  }}
                >
                  <div className="form-field">
                    <label htmlFor="cat-name-input">اسم التصنيف *</label>
                    <input
                      id="cat-name-input"
                      type="text"
                      className="nataj-pill-input"
                      placeholder="مثال: حلويات ومخبوزات"
                      value={catName}
                      onChange={(event) => setCatName(event.target.value)}
                    />
                    {catFieldErrors.name ? (
                      <span className="field-error" role="alert">
                        {catFieldErrors.name}
                      </span>
                    ) : null}
                  </div>

                  <div className="form-field">
                    <label htmlFor="cat-desc-input">وصف التصنيف</label>
                    <textarea
                      id="cat-desc-input"
                      rows={3}
                      className="nataj-pill-input"
                      placeholder="وصف مختصر للتصنيف..."
                      value={catDesc}
                      onChange={(event) => setCatDesc(event.target.value)}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="cat-active-select">الحالة</label>
                    <select
                      id="cat-active-select"
                      className="nataj-pill-input"
                      value={catActive ? 'active' : 'inactive'}
                      onChange={(event) =>
                        setCatActive(event.target.value === 'active')
                      }
                    >
                      <option value="active">نشط</option>
                      <option value="inactive">غير نشط</option>
                    </select>
                  </div>

                  <div className="nataj-confirm-dialog-actions">
                    <button
                      type="button"
                      className="nataj-confirm-btn-cancel"
                      onClick={() => setCategoryModal(null)}
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      className="nataj-confirm-btn-primary"
                      disabled={saveCategoryMutation.isPending}
                    >
                      {saveCategoryMutation.isPending
                        ? 'جاري الحفظ...'
                        : 'حفظ التصنيف'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {activeTab === 'overview' ? <AdminOverviewSection /> : null}

      {activeTab === 'profile_security' ? (
        <AdminSettingsSection onBanner={setAdminActionBanner} />
      ) : null}

      {activeTab === 'products' && canManageProducts ? (
        <AdminProductsSection />
      ) : null}

      {activeTab === 'offers' && canManageProducts ? (
        <AdminOffersSection />
      ) : null}

      {activeTab === 'product_engagement' && canManageProducts ? (
        <AdminProductEngagementSection />
      ) : null}

      {activeTab === 'store_engagement' && canManageStores ? (
        <AdminStoreEngagementSection />
      ) : null}

      {activeTab === 'orders' && (isSuperuser || canManageStores) ? (
        <AdminOrdersSection />
      ) : null}

      {activeTab === 'users' && isSuperuser ? (
        <AdminUsersPromoteSection
          permissionLabels={ADMIN_PERMISSION_LABELS}
          onPromoted={async (email) => {
            await queryClient.invalidateQueries({
              queryKey: ['admin', 'supervisor-permissions'],
            });
            setAdminActionBanner(`تمت ترقية ${email} بنجاح.`);
          }}
        />
      ) : null}

      {activeTab === 'store_employees' && isSuperuser ? (
        <AdminStoreEmployeesSection />
      ) : null}

      {activeTab === 'notifications' ? (
        <AdminNotificationsSection onBanner={setAdminActionBanner} />
      ) : null}

      {activeTab === 'reports' && canManageReports ? (
        <AdminReportsSection onBanner={setAdminActionBanner} />
      ) : null}

      {activeTab === 'merchant_chats' && canManageReports ? (
        <AdminSupportSection
          key="merchant-chats"
          initialSubTab="store_chats"
          onBanner={setAdminActionBanner}
        />
      ) : null}

      {activeTab === 'support' && canManageReports ? (
        <AdminSupportSection
          key="support-tickets"
          initialSubTab="tickets"
          onBanner={setAdminActionBanner}
        />
      ) : null}

      {activeTab === 'locations' && canManageStores ? (
        <AdminLocationsSection onBanner={setAdminActionBanner} />
      ) : null}

      {activeTab === 'campaigns' && canManageCampaigns ? (
        <AdminCampaignsSection onBanner={setAdminActionBanner} />
      ) : null}

      {activeTab === 'analytics' && canViewAnalytics ? (
        <AdminAnalyticsSection />
      ) : null}

      {activeTab === 'settings' ? (
        <AdminSettingsSection onBanner={setAdminActionBanner} />
      ) : null}

      {reviewingStore ? (
        <StoreReviewModal
          store={reviewingStore}
          currentUserId={user?.id ?? 0}
          onReviewed={async () => {
            await queryClient.invalidateQueries({ queryKey: ['admin', 'stores'] });
            setAdminActionBanner(
              `تم حفظ قرار مراجعة المتجر «${reviewingStore.name}» بنجاح.`,
            );
            setReviewingStore(null);
          }}
          onClose={() => setReviewingStore(null)}
        />
      ) : null}

      {reviewingDoc ? (
        <DocumentReviewModal
          doc={reviewingDoc}
          isPreviewLoading={previewLoadingId === reviewingDoc.id}
          preview={preview}
          previewError={previewError}
          onClearPreview={() => {
            if (preview?.url) {
              URL.revokeObjectURL(preview.url);
            }
            setPreview(null);
          }}
          onPreview={handlePreviewDocument}
          onReviewed={async () => {
            await queryClient.invalidateQueries({
              queryKey: ['admin', 'verification-documents'],
            });
            setAdminActionBanner(
              `تم تحديث حالة الوثيقة #${reviewingDoc.id} بنجاح.`,
            );
            setReviewingDoc(null);
          }}
          onClose={() => setReviewingDoc(null)}
        />
      ) : null}

      {reviewingDocGroup ? (
        <GroupedDocumentsReviewModal
          group={reviewingDocGroup}
          previewLoadingId={previewLoadingId}
          preview={preview}
          previewError={previewError}
          onClearPreview={() => {
            if (preview?.url) {
              URL.revokeObjectURL(preview.url);
            }
            setPreview(null);
          }}
          onPreview={handlePreviewDocument}
          onReviewedDoc={async (docId) => {
            await queryClient.invalidateQueries({
              queryKey: ['admin', 'verification-documents'],
            });
            setAdminActionBanner(`تم تحديث حالة الوثيقة #${docId} بنجاح.`);
            setReviewingDocGroup((prev) =>
              prev
                ? { ...prev, docs: prev.docs.filter((item) => item.id !== docId) }
                : null,
            );
          }}
          onClose={() => setReviewingDocGroup(null)}
        />
      ) : null}

      <ActionConfirmModal
        isOpen={Boolean(confirmTogglePermission)}
        title={
          confirmTogglePermission?.is_active
            ? 'تأكيد تعطيل الصلاحية'
            : 'تأكيد تفعيل الصلاحية'
        }
        description={
          confirmTogglePermission
            ? `هل أنت متأكد من ${
                confirmTogglePermission.is_active ? 'تعطيل' : 'تفعيل'
              } صلاحية «${
                ADMIN_PERMISSION_LABELS[confirmTogglePermission.permission_code]
              }» للمشرف «${
                confirmTogglePermission.user_name ??
                confirmTogglePermission.user_email ??
                `#${confirmTogglePermission.user_id}`
              }»؟`
            : ''
        }
        danger={Boolean(confirmTogglePermission?.is_active)}
        confirmLabel={confirmTogglePermission?.is_active ? 'تعطيل الصلاحية' : 'تفعيل'}
        cancelLabel="تراجع"
        isPending={togglePermMutation.isPending}
        onConfirm={() => {
          if (confirmTogglePermission) {
            const target = confirmTogglePermission;
            setConfirmTogglePermission(null);
            void handleTogglePermission(target.id, target.is_active);
          }
        }}
        onClose={() => setConfirmTogglePermission(null)}
      />

      <ActionConfirmModal
        isOpen={Boolean(confirmToggleCategory)}
        title={
          confirmToggleCategory?.is_active
            ? 'تأكيد تعطيل التصنيف'
            : 'تأكيد تفعيل التصنيف'
        }
        description={
          confirmToggleCategory
            ? `هل أنت متأكد من ${
                confirmToggleCategory.is_active ? 'تعطيل' : 'تفعيل'
              } التصنيف «${confirmToggleCategory.name}»؟`
            : ''
        }
        danger={Boolean(confirmToggleCategory?.is_active)}
        confirmLabel={confirmToggleCategory?.is_active ? 'تعطيل' : 'تفعيل'}
        cancelLabel="تراجع"
        isPending={toggleCategoryMutation.isPending}
        onConfirm={async () => {
          if (!confirmToggleCategory) return;
          const cat = confirmToggleCategory;
          setConfirmToggleCategory(null);
          try {
            await toggleCategoryMutation.mutateAsync({
              id: cat.id,
              nextActive: !cat.is_active,
            });
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] }),
              queryClient.invalidateQueries({ queryKey: ['catalog', 'categories'] }),
            ]);
            setAdminActionBanner(
              `تم ${cat.is_active ? 'تعطيل' : 'تفعيل'} التصنيف «${cat.name}».`,
            );
          } catch (error) {
            setAdminActionBanner(
              extractSubmissionError(error, 'تعذر تحديث حالة التصنيف.').message,
            );
          }
        }}
        onClose={() => setConfirmToggleCategory(null)}
      />

      {supervisorModal ? (
        <div
          className="nataj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supervisor-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSupervisorModal(null);
            }
          }}
        >
          <div className="nataj-modal-card nataj-emp-modal">
            <div className="nataj-emp-modal-head">
              <div className="nataj-confirm-dialog-title-wrap">
                <span className="nataj-confirm-icon-badge">
                  <GroupIcon size={22} />
                </span>
                <div>
                  <h2 id="supervisor-modal-title" className="nataj-confirm-dialog-title">
                    {supervisorModal.mode === 'add'
                      ? 'إضافة مشرف جديد'
                      : 'تعديل صلاحيات المشرف'}
                  </h2>
                  {supervisorModal.mode === 'edit' ? (
                    <p className="muted-line">
                      {supervisorModal.supervisor.user_name ??
                        supervisorModal.supervisor.user_email ??
                        `مستخدم #${supervisorModal.supervisor.user_id}`}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="nataj-modal-close-btn"
                aria-label="إغلاق"
                onClick={() => setSupervisorModal(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            {permError ? (
              <div className="form-banner-error" role="alert">
                {permError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(event) => void handleGrantSupervisorPermission(event)}
              noValidate
            >
              {supervisorModal.mode === 'add' ? (
                <div className="form-field">
                  <label htmlFor="supervisor_email">البريد الإلكتروني للمشرف</label>
                  <input
                    id="supervisor_email"
                    type="email"
                    dir="ltr"
                    className="nataj-pill-input"
                    placeholder="supervisor@example.com"
                    value={supervisorEmail}
                    onChange={(event) => setSupervisorEmail(event.target.value)}
                    required
                  />
                  {permFieldErrors.email ? (
                    <span className="field-error" role="alert">
                      {permFieldErrors.email}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="form-field">
                <label htmlFor="supervisor_permission_code">الصلاحية الإدارية</label>
                <select
                  id="supervisor_permission_code"
                  className="nataj-pill-input"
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

              {(supervisorModal.mode === 'add' ? supervisorEmail.trim() : true) ? (
                <div className="form-banner-info" role="note">
                  <strong>تأكيد قبل الحفظ:</strong> سيتم منح البريد{' '}
                  <span dir="ltr">
                    {supervisorModal.mode === 'add'
                      ? supervisorEmail.trim()
                      : supervisorModal.supervisor.user_email ??
                        `#${supervisorModal.supervisor.user_id}`}
                  </span>{' '}
                  صلاحية <strong>«{ADMIN_PERMISSION_LABELS[supervisorCode]}»</strong>.
                </div>
              ) : null}

              <div className="nataj-confirm-dialog-actions">
                <button
                  type="button"
                  className="nataj-confirm-btn-cancel"
                  onClick={() => setSupervisorModal(null)}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="nataj-confirm-btn-primary"
                  disabled={grantMutation.isPending}
                >
                  {grantMutation.isPending ? 'جاري الحفظ...' : 'منح الصلاحية'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
