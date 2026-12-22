import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { AdminDateFilterPopover } from '../components/AdminDateFilterPopover';
import { matchesDateRangeFilter } from '../utils/dateFilters';
import {
  ArchiveIcon,
  CheckCircleIcon,
  CloseIcon,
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
  ProductReportReason,
  ProductReportStatus,
} from '../types/interactions';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
} from '../utils/formErrors';
import './storeManagement.css';
import './promotionsPages.css';

const REPORT_STATUS_LABELS: Record<ProductReportStatus, string> = {
  pending: 'قيد المراجعة',
  under_review: 'قيد المراجعة',
  resolved: 'تم الحل',
  rejected: 'مرفوض',
};

const REASON_LABEL_MAP: Record<string, string> = {
  inappropriate_content: 'منتج مخالف',
  wrong_information: 'احتيال في السعر',
  fake_product: 'منتج غير مطابق',
  copyright_issue: 'انتهاك حقوق الملكية',
  offensive_comment: 'تلف في الطلبية',
  abusive_behavior: 'سوء تعامل',
  other: 'سبب آخر',
};

function HourglassIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6.5 4H17.5M6.5 20H17.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M8 4V7.2C8 9.2 10.2 10.9 12 12C13.8 10.9 16 9.2 16 7.2V4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M8 20V16.8C8 14.8 10.2 13.1 12 12C13.8 13.1 16 14.8 16 16.8V20"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatSlashDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.slice(0, 10).replace(/-/g, '/');
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

export function AdminReportsSection({
  onBanner,
}: {
  onBanner: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ProductReportStatus | ''>('');
  const [reasonFilter, setReasonFilter] = useState<ProductReportReason | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedReport, setSelectedReport] = useState<ProductReport | null>(
    null,
  );
  const [reviewNote, setReviewNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [pendingReportConfirm, setPendingReportConfirm] = useState<{
    report: ProductReport;
    action: 'archive_product' | 'delete_comment' | 'rejected';
    note: string;
    title: string;
    description: string;
  } | null>(null);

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
  const apiAlertedStoreKeys = new Set<string>();
  let underReviewCount = 0;
  let resolvedCount = 0;

  for (const rep of allSummaryReports) {
    if (rep.status === 'pending' || rep.status === 'under_review') {
      underReviewCount += 1;
      const key = String(rep.store_id ?? rep.store_name ?? '');
      if (key) {
        openReportsByStore.set(key, (openReportsByStore.get(key) ?? 0) + 1);
      }
    } else if (rep.status === 'resolved') {
      resolvedCount += 1;
    }

    if (rep.has_report_alert || (rep.store_pending_reports_count ?? 0) >= 5) {
      const key = String(rep.store_id ?? rep.store_name ?? rep.id);
      apiAlertedStoreKeys.add(key);
    }
  }

  const alertedStores = new Set<string>([
    ...Array.from(openReportsByStore.entries())
      .filter(([, count]) => count >= 5)
      .map(([key]) => key),
    ...Array.from(apiAlertedStoreKeys),
  ]);

  const reports = reportsQuery.data?.results ?? [];
  const filteredReports = reports.filter((rep) => {
    if (reasonFilter && rep.reason !== reasonFilter) return false;
    if (!matchesDateRangeFilter(rep.created_at, fromDate, toDate)) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${rep.id} #${rep.id} ${rep.product_name ?? ''} ${rep.store_name ?? ''} ${rep.reported_by_email ?? ''} ${rep.description ?? ''}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <>
      <section aria-label="ملخص البلاغات" className="nataj-reports-kpi-grid">
        <article className="nataj-kpi-card nataj-kpi-pink">
          <span className="nataj-kpi-corner-icon pink">
            <FlagIcon size={26} />
          </span>
          <div className="nataj-kpi-text">
            <span>عدد البلاغات</span>
            <strong>{allSummaryReports.length} بلاغ</strong>
          </div>
        </article>

        <article className="nataj-kpi-card nataj-kpi-amber">
          <span className="nataj-kpi-corner-icon amber">
            <HourglassIcon size={26} />
          </span>
          <div className="nataj-kpi-text">
            <span>قيد المراجعة</span>
            <strong>{underReviewCount} بلاغ</strong>
          </div>
        </article>

        <article className="nataj-kpi-card nataj-kpi-sage">
          <span className="nataj-kpi-corner-icon">
            <CheckCircleIcon size={26} />
          </span>
          <div className="nataj-kpi-text">
            <span>تم الحل</span>
            <strong>{resolvedCount} بلاغ</strong>
          </div>
        </article>
      </section>

      {alertedStores.size > 0 ? (
        <div role="alert" className="nataj-alert-banner-warning">
          تنبيه رقابي: يوجد متجر أو أكثر لديه 5 بلاغات مفتوحة أو أكثر تحتاج مراجعة عاجلة.
        </div>
      ) : null}

      <div className="nataj-reports-beige-filters">
        <div className="nataj-beige-search-pill">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder="ابحث برقم البلاغ أو اسم المبلغ..."
            aria-label="ابحث في البلاغات"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <div className="nataj-beige-select-wrap">
          <select
            aria-label="نوع البلاغ"
            className="nataj-beige-select-pill"
            value={reasonFilter}
            onChange={(event) =>
              setReasonFilter(event.target.value as ProductReportReason | '')
            }
          >
            <option value="">نوع البلاغ</option>
            {Object.entries(REASON_LABEL_MAP).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="nataj-beige-select-wrap">
          <select
            aria-label="تصفية البلاغات حسب الحالة"
            className="nataj-beige-select-pill"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as ProductReportStatus | '')
            }
          >
            <option value="">جميع الحالات</option>
            <option value="under_review">قيد المراجعة</option>
            <option value="pending">مفتوح</option>
            <option value="resolved">تم الحل</option>
            <option value="rejected">مرفوض</option>
          </select>
        </div>

        <AdminDateFilterPopover
          fromDate={fromDate}
          toDate={toDate}
          variant="beige"
          dialogLabel="تصفية البلاغات بالتاريخ"
          onChange={(nextFrom, nextTo) => {
            setFromDate(nextFrom);
            setToDate(nextTo);
          }}
        />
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
                  <th scope="col">رقم البلاغ</th>
                  <th scope="col">نوع البلاغ</th>
                  <th scope="col">المبلغ</th>
                  <th scope="col">الجهة المبلغ عنها</th>
                  <th scope="col" className="text-center">تاريخ البلاغ</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراءات</th>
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
                  const statusTone =
                    rep.status === 'resolved'
                      ? 'approved'
                      : rep.status === 'rejected'
                        ? 'rejected'
                        : 'pending';

                  return (
                    <tr key={rep.id}>
                      <td className="tabular-nums">
                        <strong>#{rep.id}</strong>
                      </td>
                      <td>{REASON_LABEL_MAP[rep.reason] ?? rep.reason}</td>
                      <td>
                        {rep.reported_by_email ?? `مستخدم #${rep.reported_by_id}`}
                      </td>
                      <td>
                        <div className="nataj-emp-name-cell">
                          <span>
                            {rep.store_name || rep.product_name || '—'}
                          </span>
                          {storeOpenCount >= 5 ? (
                            <span className="status-badge rejected">
                              {storeOpenCount} بلاغات مفتوحة
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="tabular-nums text-center">
                        {formatSlashDate(rep.created_at)}
                      </td>
                      <td className="text-center">
                        <span className={`status-badge ${statusTone}`}>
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
                          <span>عرض التفاصيل</span>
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
                    setPendingReportConfirm({
                      report: selectedReport,
                      action: 'delete_comment',
                      note: reviewNote,
                      title: 'تأكيد حذف التعليق وحل البلاغ',
                      description: `هل أنت متأكد من حذف التعليق المرتبط بالبلاغ #${selectedReport.id} وإغلاق البلاغ كمحلول؟`,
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
                    setPendingReportConfirm({
                      report: selectedReport,
                      action: 'archive_product',
                      note: reviewNote,
                      title: 'تأكيد أرشفة المنتج وحل البلاغ',
                      description: `هل أنت متأكد من أرشفة المنتج وإخفائه عن المتجر لحل البلاغ #${selectedReport.id}؟`,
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
                  setPendingReportConfirm({
                    report: selectedReport,
                    action: 'rejected',
                    note: reviewNote,
                    title: 'تأكيد رفض البلاغ',
                    description: `هل تريد رفض البلاغ #${selectedReport.id}؟`,
                  })
                }
              >
                رفض البلاغ
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ActionConfirmModal
        isOpen={Boolean(pendingReportConfirm)}
        title={pendingReportConfirm?.title ?? ''}
        description={pendingReportConfirm?.description ?? ''}
        danger
        confirmLabel="تأكيد الإجراء"
        cancelLabel="تراجع"
        isPending={reviewMutation.isPending}
        onConfirm={() => {
          if (pendingReportConfirm) {
            const target = pendingReportConfirm;
            setPendingReportConfirm(null);
            reviewMutation.mutate({
              report: target.report,
              action: target.action,
              note: target.note,
            });
          }
        }}
        onClose={() => setPendingReportConfirm(null)}
      />
    </>
  );
}
