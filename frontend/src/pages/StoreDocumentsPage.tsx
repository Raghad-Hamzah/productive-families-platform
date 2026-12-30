import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  AddCircleIcon,
  BadgeIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ClockIcon,
  CloseIcon,
  DocumentIcon,
  EyeIcon,
  ShieldCheckIcon,
  TrashIcon,
  UploadFileIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { verificationDocumentUploadSchema } from '../schemas/storeManagementSchemas';
import { listNotifications } from '../services/notificationsService';
import {
  deleteVerificationDocument,
  fetchProtectedDocumentBlob,
  listVerificationDocuments,
  uploadVerificationDocument,
  type VerificationDocumentItem,
} from '../services/storeManagementService';
import type {
  VerificationDocumentStatus,
  VerificationDocumentType,
} from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS } from './storeLabels';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';

type DocumentPreviewState = {
  docId: number;
  url: string;
  mimeType: string;
};

const TAB_CONFIG: {
  key: VerificationDocumentStatus;
  label: string;
}[] = [
  { key: 'approved', label: 'الوثائق المقبولة' },
  { key: 'pending', label: 'وثائق قيد المراجعة' },
  { key: 'rejected', label: 'الوثائق المرفوضة' },
];

export function StoreDocumentsPage() {
  const queryClient = useQueryClient();
  const { activeStoreId, myStoresQuery, storeQuery, isOwner } = useActiveStore();

  const [activeTab, setActiveTab] =
    useState<VerificationDocumentStatus>('pending');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [documentType, setDocumentType] =
    useState<VerificationDocumentType>('identity');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [docNote, setDocNote] = useState('');
  const [docFieldErrors, setDocFieldErrors] = useState<FieldErrorMap>({});
  const [docSubmitError, setDocSubmitError] = useState<string | null>(null);
  const [docSuccessMessage, setDocSuccessMessage] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] =
    useState<VerificationDocumentItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<DocumentPreviewState | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);

  const docsQuery = useQuery({
    queryKey: ['store-documents', activeStoreId],
    queryFn: () => listVerificationDocuments(activeStoreId!),
    enabled: Boolean(activeStoreId && isOwner),
  });

  const adminNoticesQuery = useQuery({
    queryKey: ['notifications', 'admin-notices', 'documents', activeStoreId],
    queryFn: listNotifications,
    enabled: Boolean(activeStoreId && isOwner),
    retry: false,
  });

  const verificationNotices = (adminNoticesQuery.data ?? []).filter((n) => {
    if ((n.notification_type ?? '').toLowerCase() !== 'admin_notice') {
      return false;
    }
    const ctx = (n.context ?? '').toLowerCase();
    return ctx === 'verification' && n.store_id === activeStoreId;
  });

  const uploadDocMutation = useMutation({
    mutationFn: (payload: Parameters<typeof uploadVerificationDocument>[1]) =>
      uploadVerificationDocument(activeStoreId!, payload),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: number) =>
      deleteVerificationDocument(activeStoreId!, docId),
    onSuccess: () => {
      setDocToDelete(null);
      setDocSuccessMessage('تم حذف وثيقة التحقق بنجاح.');
      void queryClient.invalidateQueries({
        queryKey: ['store-documents', activeStoreId],
      });
    },
    onError: (err) => {
      setPreviewError(
        extractSubmissionError(err, 'تعذر حذف الوثيقة حاليًا.').message,
      );
      setDocToDelete(null);
    },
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
      file:
        documentType === 'social_link' || documentType === 'text_note'
          ? null
          : documentFile,
      external_url:
        documentType === 'social_link' ? externalUrl.trim() : undefined,
      note: documentType === 'text_note' ? docNote.trim() : undefined,
    });

    if (!parsed.success) {
      setDocFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setDocFieldErrors({});

    try {
      await uploadDocMutation.mutateAsync({
        document_type: parsed.data.document_type,
        file: parsed.data.file ?? undefined,
        external_url: parsed.data.external_url,
        note: parsed.data.note,
      });
      await queryClient.invalidateQueries({
        queryKey: ['store-documents', activeStoreId],
      });
      setDocumentFile(null);
      setExternalUrl('');
      setDocNote('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setUploadOpen(false);
      setActiveTab('pending');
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

  if (!activeStoreId && myStoresQuery.isPending) {
    return <LoadingState label="جاري تحميل الوثائق..." />;
  }

  if (!activeStoreId) {
    return <EmptyState title="لا يوجد متجر محدد" />;
  }

  if (storeQuery.isPending) {
    return <LoadingState label="جاري تحميل المتجر..." />;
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
              title="وثائق التحقق متاحة لمالك المتجر فقط"
              description="تُحفظ الوثائق في مسار محمي خاص بالمالك والإدارة فقط."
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

  const docs = docsQuery.data ?? [];
  const activeDocsCount = docs.filter((doc) => doc.status !== 'rejected').length;
  const reachedMaxDocs = activeDocsCount >= 5;
  const filteredDocs = docs.filter((doc) => doc.status === activeTab);

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ShieldCheckIcon size={30} />
              <h1>وثائق التحقق ({activeDocsCount} / 5)</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <button
            type="button"
            disabled={reachedMaxDocs}
            title={
              reachedMaxDocs
                ? 'تم بلوغ الحد الأقصى للوثائق النشطة (5 وثائق)'
                : 'رفع وثيقة تحقق'
            }
            className="nataj-primary-pill-btn"
            onClick={() => {
              setDocSubmitError(null);
              setDocFieldErrors({});
              setUploadOpen(true);
            }}
          >
            <AddCircleIcon size={20} />
            <span>رفع وثيقة تحقق</span>
          </button>

          <Link
            to={`/store/${store.id}`}
            className="nataj-round-back-btn"
            aria-label="العودة"
            title="العودة"
          >
            <ChevronLeftIcon size={24} />
          </Link>
        </header>

        {verificationNotices.length > 0 ? (
          <section
            aria-label="تنبيهات إدارة التوثيق"
            style={{
              marginBottom: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            {verificationNotices.map((notice) => (
              <article
                key={notice.id}
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '14px',
                  backgroundColor: '#fdf6e7',
                  border: '1px solid #e5cf9b',
                }}
              >
                <strong style={{ color: '#7a4d0e', display: 'block' }}>
                  تنبيه إداري: {notice.title}
                </strong>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.88rem', color: '#4c4637' }}>
                  {notice.body}
                </p>
              </article>
            ))}
          </section>
        ) : null}

        {docSuccessMessage ? (
          <div className="form-banner-success" role="status">
            {docSuccessMessage}
          </div>
        ) : null}

        {previewError ? (
          <div className="form-banner-error" role="alert">
            {previewError}
          </div>
        ) : null}

        <nav
          aria-label="تصنيف وثائق التحقق"
          className="nataj-docs-tabs-bar"
          role="tablist"
        >
          {TAB_CONFIG.map((tab) => {
            const count = docs.filter((doc) => doc.status === tab.key).length;
            const isSelected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`nataj-doc-tab-btn${isSelected ? ' active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.key === 'approved' ? (
                  <CheckCircleIcon size={18} />
                ) : tab.key === 'pending' ? (
                  <ClockIcon size={18} />
                ) : (
                  <CloseIcon size={16} />
                )}
                <span>{tab.label}</span>
                <span className="nataj-tab-count">{count}</span>
              </button>
            );
          })}
        </nav>

        {preview ? (
          <div
            className="nataj-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doc-preview-modal-title"
          >
            <div className="nataj-modal-card nataj-emp-modal doc-preview-box">
              <div className="nataj-emp-modal-head">
                <strong id="doc-preview-modal-title">
                  معاينة الوثيقة المحمية #{preview.docId}
                </strong>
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
                  alt={`وثيقة #${preview.docId}`}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '420px',
                    borderRadius: '0.75rem',
                    objectFit: 'contain',
                  }}
                />
              ) : preview.mimeType === 'application/pdf' ? (
                <iframe
                  title={`معاينة وثيقة #${preview.docId}`}
                  src={preview.url}
                  style={{ width: '100%', height: '420px', border: 0 }}
                />
              ) : (
                <a
                  href={preview.url}
                  download={`document-${preview.docId}`}
                  className="btn-secondary"
                >
                  تنزيل ملف الوثيقة
                </a>
              )}
            </div>
          </div>
        ) : null}

        <section aria-label="قائمة وثائق التحقق" className="nataj-docs-panel">

          {docsQuery.isPending ? (
            <LoadingState label="جاري تحميل وثائق التحقق..." />
          ) : docsQuery.isError ? (
            <ErrorState
              message="تعذر تحميل قائمة وثائق التحقق."
              onRetry={() => void docsQuery.refetch()}
            />
          ) : filteredDocs.length === 0 ? (
            <EmptyState
              title={`لا توجد ${TAB_CONFIG.find((t) => t.key === activeTab)?.label ?? 'وثائق'} حاليًا`}
              description="يمكنك رفع وثيقة جديدة بصيغة PDF أو صورة واضحة لإتمام توثيق المتجر."
            />
          ) : (
            <div className="nataj-docs-list">
              {filteredDocs.map((doc) => {
                const formattedDate = doc.created_at
                  ? doc.created_at.slice(0, 10).replace(/-/g, '/')
                  : '—';

                return (
                  <article key={doc.id} className="nataj-doc-item-card">
                    <div className="nataj-doc-item-main">
                      <div className="nataj-doc-thumb-box">
                        {doc.document_type === 'identity' ? (
                          <BadgeIcon size={34} />
                        ) : (
                          <DocumentIcon size={34} />
                        )}
                      </div>

                      <div className="nataj-doc-item-info">
                        <h2>
                          {DOC_TYPE_LABELS[doc.document_type]} #{doc.id}
                        </h2>
                        {doc.external_url ? (
                          <p dir="ltr">
                            <a
                              href={doc.external_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {doc.external_url}
                            </a>
                          </p>
                        ) : null}
                        {doc.note ? <p>{doc.note}</p> : null}
                        <p>
                          {doc.review_note
                            ? `ملاحظة المراجعة: ${doc.review_note}`
                            : doc.status === 'pending'
                              ? 'مستند قيد المراجعة من قِبل فريق المنصة'
                              : doc.status === 'approved'
                                ? 'وثيقة معتمدة وموثقة بنجاح'
                                : 'يرجى مراجعة الملاحظات وإعادة التقديم'}
                        </p>
                      </div>
                    </div>

                    <div className="nataj-doc-item-meta">
                      <span className="nataj-doc-date">
                        <CalendarIcon size={16} />
                        <span>{formattedDate}</span>
                      </span>

                      <span className={`status-badge ${doc.status}`}>
                        {DOC_STATUS_LABELS[doc.status]}
                      </span>

                      {doc.file ? (
                        <button
                          type="button"
                          className="nataj-tune-btn"
                          disabled={previewLoadingId === doc.id}
                          onClick={() => void handlePreviewDocument(doc)}
                        >
                          <EyeIcon size={17} />
                          <span>
                            {previewLoadingId === doc.id
                              ? 'جاري التحميل...'
                              : 'معاينة الوثيقة'}
                          </span>
                        </button>
                      ) : null}

                      {doc.status !== 'approved' ? (
                        <button
                          type="button"
                          className="nataj-comment-action-btn is-danger"
                          onClick={() => setDocToDelete(doc)}
                        >
                          <TrashIcon size={15} />
                          <span>حذف</span>
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {uploadOpen ? (
        <div
          className="nataj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-doc-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setUploadOpen(false);
            }
          }}
        >
          <div className="nataj-modal-card nataj-emp-modal">
            <div className="nataj-emp-modal-head">
              <div className="nataj-confirm-dialog-title-wrap">
                <span className="nataj-confirm-icon-badge">
                  <UploadFileIcon size={22} />
                </span>
                <h2 id="upload-doc-modal-title" className="nataj-confirm-dialog-title">
                  رفع وثيقة تحقق جديدة
                </h2>
              </div>
              <button
                type="button"
                className="nataj-modal-close-btn"
                aria-label="إغلاق"
                onClick={() => setUploadOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <p className="nataj-confirm-dialog-desc">
              الصيغ المقبولة: PDF أو JPG أو PNG أو WebP بحد أقصى 5MB.
            </p>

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
                  className="nataj-pill-input"
                  value={documentType}
                  onChange={(event) =>
                    setDocumentType(event.target.value as VerificationDocumentType)
                  }
                >
                  <option value="identity">هوية وطنية (ملف)</option>
                  <option value="license">رخصة / تصريح (ملف)</option>
                  <option value="social_link">رابط حساب تواصل اجتماعي</option>
                  <option value="text_note">مذكرة / تعريف نصي</option>
                  <option value="other">وثيقة أخرى (ملف)</option>
                </select>
                {docFieldErrors.document_type ? (
                  <span className="field-error" role="alert">
                    {docFieldErrors.document_type}
                  </span>
                ) : null}
              </div>

              {documentType === 'social_link' ? (
                <div className="form-field">
                  <label htmlFor="doc_external_url">رابط الحساب الرسمي *</label>
                  <input
                    id="doc_external_url"
                    type="url"
                    dir="ltr"
                    className="nataj-pill-input"
                    placeholder="https://instagram.com/your_store"
                    value={externalUrl}
                    onChange={(event) => setExternalUrl(event.target.value)}
                  />
                  {docFieldErrors.external_url ? (
                    <span className="field-error" role="alert">
                      {docFieldErrors.external_url}
                    </span>
                  ) : null}
                </div>
              ) : documentType === 'text_note' ? (
                <div className="form-field">
                  <label htmlFor="doc_text_note">نص التعريف أو رقم الترخيص *</label>
                  <textarea
                    id="doc_text_note"
                    rows={3}
                    className="nataj-rounded-textarea"
                    placeholder="اكتبي تفاصيل مزاولة النشاط أو المرجع التوثيقي..."
                    value={docNote}
                    onChange={(event) => setDocNote(event.target.value)}
                  />
                  {docFieldErrors.note ? (
                    <span className="field-error" role="alert">
                      {docFieldErrors.note}
                    </span>
                  ) : null}
                </div>
              ) : (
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
              )}

              <div className="nataj-confirm-dialog-actions">
                <button
                  type="button"
                  className="nataj-confirm-btn-cancel"
                  onClick={() => setUploadOpen(false)}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="nataj-confirm-btn-primary"
                  disabled={uploadDocMutation.isPending}
                >
                  {uploadDocMutation.isPending ? 'جاري الرفع...' : 'رفع الوثيقة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      <ActionConfirmModal
        isOpen={Boolean(docToDelete)}
        title="حذف وثيقة التحقق"
        description={`هل أنت متأكد من حذف وثيقة «${docToDelete ? DOC_TYPE_LABELS[docToDelete.document_type] : ''}»؟`}
        danger
        confirmLabel="تأكيد الحذف"
        cancelLabel="إلغاء"
        isPending={deleteDocMutation.isPending}
        onConfirm={() => {
          if (docToDelete) {
            deleteDocMutation.mutate(docToDelete.id);
          }
        }}
        onClose={() => setDocToDelete(null)}
      />
    </div>
  );
}
