import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CloseIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  listAdminSupportTickets,
  SUPPORT_STATUS_LABELS,
  updateAdminSupportTicket,
  type SupportTicketItem,
  type SupportTicketStatus,
} from '../services/supportService';
import { extractSubmissionError } from '../utils/formErrors';

export function AdminSupportSection({
  onBanner,
}: {
  onBanner: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(
    null,
  );
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('resolved');
  const [replyError, setReplyError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['admin', 'support-tickets'],
    queryFn: listAdminSupportTickets,
    retry: false,
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateAdminSupportTicket(activeTicket!.id, {
        status: nextStatus,
        admin_reply: replyText.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'support-tickets'],
      });
      onBanner(`تم حفظ الرد وتحديث حالة التذكرة #${activeTicket?.id} بنجاح.`);
      setActiveTicket(null);
      setReplyText('');
      setReplyError(null);
    },
    onError: (err) => {
      setReplyError(
        extractSubmissionError(err, 'تعذر حفظ الرد على التذكرة حاليًا.').message,
      );
    },
  });

  if (ticketsQuery.isPending) {
    return <LoadingState label="جارٍ تحميل تذاكر الدعم..." />;
  }

  if (ticketsQuery.isError) {
    return (
      <ErrorState
        message="تعذر تحميل تذاكر الدعم حاليًا."
        onRetry={() => void ticketsQuery.refetch()}
      />
    );
  }

  const tickets = ticketsQuery.data ?? [];

  return (
    <section className="nataj-table-card" aria-label="جدول تذاكر الدعم الفني">
      {tickets.length === 0 ? (
        <EmptyState
          title="لا توجد تذاكر دعم فني"
          description="ستظهر هنا تذاكر المستخدمين والمتاجر فور إرسالها."
        />
      ) : (
        <div className="nataj-table-scroll">
          <table className="nataj-emp-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">الموضوع والرسالة</th>
                <th scope="col">المرسل</th>
                <th scope="col" className="text-center">الحالة</th>
                <th scope="col" className="text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td>#{t.id}</td>
                  <td>
                    <strong>{t.subject}</strong>
                    <div style={{ fontSize: '0.84rem', color: '#5b6157' }}>
                      {t.message}
                    </div>
                    {t.admin_reply ? (
                      <div style={{ fontSize: '0.82rem', color: '#244b22', marginTop: '0.2rem' }}>
                        <strong>الرد:</strong> {t.admin_reply}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {t.user_name || t.user_email || 'مستخدم'}
                    {t.store_name ? ` (${t.store_name})` : ''}
                  </td>
                  <td className="text-center">
                    <span className="status-badge active">
                      {SUPPORT_STATUS_LABELS[t.status]}
                    </span>
                  </td>
                  <td className="text-center">
                    <button
                      type="button"
                      className="nataj-olive-pill"
                      style={{ padding: '0.35rem 0.8rem', fontSize: '0.84rem' }}
                      onClick={() => {
                        setActiveTicket(t);
                        setReplyText(t.admin_reply ?? '');
                        setNextStatus(t.status === 'open' ? 'resolved' : t.status);
                        setReplyError(null);
                      }}
                    >
                      رد وتحديث
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTicket ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setActiveTicket(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-ticket-reply-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '500px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="admin-ticket-reply-heading">
                الرد على التذكرة #{activeTicket.id}
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setActiveTicket(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {replyError ? (
              <div className="form-banner-error" role="alert">
                {replyError}
              </div>
            ) : null}

            <div className="form-stack">
              <div className="form-field">
                <label htmlFor="ticket_status_select">حالة التذكرة</label>
                <select
                  id="ticket_status_select"
                  className="nataj-pill-input"
                  value={nextStatus}
                  onChange={(e) =>
                    setNextStatus(e.target.value as SupportTicketStatus)
                  }
                >
                  <option value="open">مفتوحة</option>
                  <option value="in_progress">قيد المعالجة</option>
                  <option value="resolved">تم الحل</option>
                  <option value="closed">مغلقة</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="ticket_admin_reply">رد الإدارة</label>
                <textarea
                  id="ticket_admin_reply"
                  rows={4}
                  className="nataj-pill-input"
                  style={{ borderRadius: '14px' }}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveTicket(null)}
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  className="nataj-olive-pill"
                  disabled={updateMutation.isPending}
                  onClick={() => updateMutation.mutate()}
                >
                  {updateMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ الرد'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
