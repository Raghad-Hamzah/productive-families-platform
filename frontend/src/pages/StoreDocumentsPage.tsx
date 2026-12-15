import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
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
  UploadFileIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { verificationDocumentUploadSchema } from '../schemas/storeManagementSchemas';
import {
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
  const [docFieldErrors, setDocFieldErrors] = useState<FieldErrorMap>({});
  const [docSubmitError, setDocSubmitError] = useState<string | null>(null);
  const [docSuccessMessage, setDocSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<DocumentPreviewState | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);

  const docsQuery = useQuery({
    queryKey: ['store-documents', activeStoreId],
    queryFn: () => listVerificationDocuments(activeStoreId!),
    enabled: Boolean(activeStoreId && isOwner),
  });

  const uploadDocMutation = useMutation({
    mutationFn: (payload: Parameters<typeof uploadVerificationDocument>[1]) =>
      uploadVerificationDocument(activeStoreId!, payload),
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
  const filteredDocs = docs.filter((doc) => doc.status === activeTab);

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ShieldCheckIcon size={30} />
              <h1>وثائق التحقق</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <button
            type="button"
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
                        <p>
                          {doc.review_note
                            ? `ملاحظة المراجعة: ${doc.review_note}`
                            : doc.status === 'pending'
                              ? 'مستند قيد المراجعة من قِبل فريق المنصة'
                              : doc.status === 'approved'
                                ? 'وثيقة معتمدة وموثقة بنجاح'
                                : 'يرجى رفع نسخة واضحة ومقروءة وإعادة التقديم'}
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
                  <option value="identity">هوية وطنية</option>
                  <option value="license">رخصة / تصريح</option>
                  <option value="other">وثيقة أخرى</option>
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
    </div>
  );
}
