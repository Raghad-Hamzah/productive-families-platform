import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArchiveIcon,
  CloseIcon,
  EyeIcon,
  FlagIcon,
  SearchIcon,
} from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { adminReportReviewSchema } from '../schemas/interactionsSchemas';
import { updateProduct } from '../services/catalogService';
import {
  deleteProductComment,
  listAdminReports,
  reviewAdminReport,
} from '../services/interactionsService';
import type {
  ProductReport,
  ProductReportStatus,
} from '../types/interactions';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
} from '../utils/formErrors';
import './storeManagement.css';
import './promotionsPages.css';

const REPORT_STATUS_LABELS: Record<ProductReportStatus, string> = {
  pending: 'مفتوح',
  under_review: 'قيد المراجعة',
  resolved: 'تمت المعالجة',
  rejected: 'مرفوض',
};

const REASON_LABEL_MAP: Record<string, string> = {
  inappropriate_content: 'محتوى غير لائق',
  wrong_information: 'معلومات مضللة أو غير دقيقة',
  fake_product: 'منتج وهمي أو احتيالي',
  copyright_issue: 'انتهاك حقوق الملكية',
  offensive_comment: 'تعليق مسيء',
  abusive_behavior: 'سلوك مسيء أو ألفاظ غير لائقة',
  other: 'سبب آخر',
};

export function AdminReportsSection({
  onBanner,
}: {
  onBanner: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ProductReportStatus | ''>(
    'pending',
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedReport, setSelectedReport] = useState<ProductReport | null>(
    null,
  );
  const [reviewNote, setReviewNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const allReportsSummaryQuery = useQuery({
    queryKey: ['admin', 'reports', 'summary-all'],
    queryFn: () => listAdminReports(),
  });

  const reportsQuery = useQuery({
    queryKey: ['admin', 'reports', statusFilter],
    queryFn: () =>
      listAdminReports(
        statusFilter ? { status: statusFilter } : undefined,
      ),
  });

  const reviewMutation = useMutation({
    mutationFn: async (vars: {
      report: ProductReport;
      action: 'under_review' | 'rejected' | 'archive_product' | 'delete_comment';
      note: string;
    }) => {
      if (vars.action === 'under_review' || vars.action === 'rejected') {
        const parsed = adminReportReviewSchema.safeParse({
          status: vars.action,
          review_note: vars.note,
        });
        if (!parsed.success) {
          const errs = mapZodErrorToFieldErrors(parsed.error);
          throw new Error(errs.review_note ?? 'بيانات المراجعة غير مكتملة.');
        }
        return reviewAdminReport(vars.report.id, {
          status: parsed.data.status,
          ...(parsed.data.review_note
            ? { review_note: parsed.data.review_note }
            : {}),
        });
      }

      if (vars.action === 'archive_product' && vars.report.product_id) {
        await updateProduct(vars.report.product_id, {
          availability_status: 'archived',
          is_active: false,
        });
        return reviewAdminReport(vars.report.id, {
          status: 'resolved',
          review_note:
            vars.note.trim() || 'تمت أرشفة المنتج وإغلاق البلاغ.',
        });
      }

      if (
        vars.action === 'delete_comment' &&
        vars.report.product_id &&
        vars.report.comment_id
      ) {
        await deleteProductComment(
          vars.report.product_id,
          vars.report.comment_id,
        );
        return reviewAdminReport(vars.report.id, {
          status: 'resolved',
          review_note:
            vars.note.trim() || 'تم حذف التعليق المخالف وإغلاق البلاغ.',
        }).catch(() => vars.report);
      }

      throw new Error('تعذر تنفيذ الإجراء المطلوب على هذا البلاغ.');
    },
    onSuccess: async (_data, vars) => {
      setSelectedReport(null);
      setReviewNote('');
      setModalError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      onBanner(`تمت معالجة البلاغ #${vars.report.id} بنجاح.`);
    },
    onError: (err) => {
      if (err instanceof Error && !('status' in err)) {
        setModalError(err.message);
        return;
      }
      setModalError(
        extractSubmissionError(err, 'تعذر حفظ قرار مراجعة البلاغ.').message,
      );
    },
  });

  const allSummaryReports = allReportsSummaryQuery.data?.results ?? [];
  const openReportsByStore = new Map<string, number>();
  for (const rep of allSummaryReports) {
    if (rep.status === 'pending' || rep.status === 'under_review') {
      const key = String(rep.store_id ?? rep.store_name ?? '');
      if (key) {
        openReportsByStore.set(key, (openReportsByStore.get(key) ?? 0) + 1);
      }
    }
  }

  const alertedStores = Array.from(openReportsByStore.entries()).filter(
    ([, count]) => count >= 5,
  );

  const reports = reportsQuery.data?.results ?? [];
  const filteredReports = reports.filter((rep) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${rep.product_name ?? ''} ${rep.store_name ?? ''} ${rep.reported_by_email ?? ''} ${rep.description ?? ''}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <>
      {alertedStores.length > 0 ? (
        <div role="alert" className="nataj-alert-banner-warning">
          تنبيه رقابي: يوجد متجر أو أكثر لديه 5 بلاغات مفتوحة أو أكثر تحتاج مراجعة عاجلة.
        </div>
      ) : null}

      <div className="nataj-admin-white-filters">
        <div className="nataj-white-select-wrap">
          <select
            aria-label="تصفية البلاغات حسب الحالة"
            className="nataj-white-select-pill"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as ProductReportStatus | '')
            }
          >
            <option value="pending">بلاغات مفتوحة</option>
            <option value="under_review">قيد المراجعة</option>
            <option value="resolved">تمت المعالجة</option>
            <option value="rejected">مرفوضة</option>
            <option value="">جميع البلاغات</option>
          </select>
        </div>

        <div className="nataj-white-search-pill">
          <input
            type="search"
            placeholder="ابحث باسم المنتج أو المتجر أو المُبلِّغ..."
            aria-label="ابحث في البلاغات"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
          <SearchIcon size={18} />
        </div>
      </div>

      <section className="nataj-table-card" aria-label="جدول البلاغات">
        {reportsQuery.isPending ? (
          <LoadingState label="جاري تحميل البلاغات..." />
        ) : reportsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة البلاغات."
            onRetry={() => void reportsQuery.refetch()}
          />
        ) : filteredReports.length === 0 ? (
          <EmptyState
            title="لا توجد بلاغات مطابقة"
            description="سجل البلاغات في هذه الحالة فارغ حاليًا."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th scope="col">العنصر المبلّغ عنه</th>
                  <th scope="col">السبب</th>
                  <th scope="col">المتجر</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {filteredReports.map((rep) => {
                  const storeOpenCount =
                    rep.store_pending_reports_count ??
                    openReportsByStore.get(
                      String(rep.store_id ?? rep.store_name ?? ''),
                    ) ??
                    0;

                  return (
                    <tr key={rep.id}>
                      <td>
                        <div className="nataj-emp-name-cell">
                          <strong>
                            {rep.comment_id
                              ? `تعليق #${rep.comment_id}`
                              : rep.product_name || `منتج #${rep.product_id ?? rep.id}`}
                          </strong>
                          <span>بلاغ #{rep.id}</span>
                        </div>
                      </td>
                      <td>{REASON_LABEL_MAP[rep.reason] ?? rep.reason}</td>
                      <td>
                        <div className="nataj-emp-name-cell">
                          <span>{rep.store_name ?? '—'}</span>
                          {storeOpenCount >= 5 ? (
                            <span className="status-badge rejected">
                              {storeOpenCount} بلاغات مفتوحة
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="text-center">
                        <span className={`status-badge ${rep.status}`}>
                          {REPORT_STATUS_LABELS[rep.status]}
                        </span>
                      </td>
                      <td className="text-center">
                        <button
                          type="button"
                          className="nataj-review-pill-btn"
                          onClick={() => {
                            setReviewNote(rep.review_note ?? '');
                            setModalError(null);
                            setSelectedReport(rep);
                          }}
                        >
                          <EyeIcon size={16} />
                          <span>مراجعة</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedReport ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-detail-title"
          className="nataj-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedReport(null);
            }
          }}
        >
          <div className="nataj-modal-card">
            <div className="nataj-modal-head">
              <div className="nataj-modal-title-group">
                <FlagIcon size={22} />
                <h2 id="report-detail-title">
                  تفاصيل البلاغ #{selectedReport.id}
                </h2>
              </div>
              <button
                type="button"
                className="nataj-modal-close-icon-btn"
                aria-label="إغلاق"
                onClick={() => setSelectedReport(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="nataj-user-row-info">
              <strong>
                السبب: {REASON_LABEL_MAP[selectedReport.reason] ?? selectedReport.reason}
              </strong>
              <span>
                المتجر: {selectedReport.store_name ?? '—'} • المبلِّغ:{' '}
                {selectedReport.reported_by_email ?? `#${selectedReport.reported_by_id}`}
              </span>
              {selectedReport.description ? (
                <span>التفاصيل: {selectedReport.description}</span>
              ) : null}
              {selectedReport.product_id ? (
                <span>
                  <Link
                    to={`/products/${selectedReport.product_id}`}
                    className="nataj-inline-note-link"
                  >
                    معاينة صفحة المنتج
                  </Link>
                </span>
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="report-review-note">
                ملاحظة المراجعة (إلزامية عند رفض البلاغ)
              </label>
              <textarea
                id="report-review-note"
                rows={3}
                className="nataj-report-textarea"
                placeholder="اكتب سبب القرار أو الإجراء المتخذ..."
                value={reviewNote}
                onChange={(event) => setReviewNote(event.target.value)}
              />
            </div>

            {modalError ? (
              <div role="alert" className="form-banner-error">
                {modalError}
              </div>
            ) : null}

            <div className="nataj-user-row-actions">
              {selectedReport.comment_id && selectedReport.product_id ? (
                <button
                  type="button"
                  disabled={reviewMutation.isPending}
                  className="btn-primary"
                  onClick={() =>
                    reviewMutation.mutate({
                      report: selectedReport,
                      action: 'delete_comment',
                      note: reviewNote,
                    })
                  }
                >
                  حذف التعليق وحل البلاغ
                </button>
              ) : selectedReport.product_id ? (
                <button
                  type="button"
                  disabled={reviewMutation.isPending}
                  className="btn-primary"
                  onClick={() =>
                    reviewMutation.mutate({
                      report: selectedReport,
                      action: 'archive_product',
                      note: reviewNote,
                    })
                  }
                >
                  <ArchiveIcon size={16} />
                  <span>أرشفة المنتج وحل البلاغ</span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={reviewMutation.isPending}
                className="btn-secondary"
                onClick={() =>
                  reviewMutation.mutate({
                    report: selectedReport,
                    action: 'under_review',
                    note: reviewNote,
                  })
                }
              >
                قيد المراجعة
              </button>

              <button
                type="button"
                disabled={reviewMutation.isPending}
                className="nataj-comment-action-btn is-danger"
                onClick={() =>
                  reviewMutation.mutate({
                    report: selectedReport,
                    action: 'rejected',
                    note: reviewNote,
                  })
                }
              >
                رفض البلاغ
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
