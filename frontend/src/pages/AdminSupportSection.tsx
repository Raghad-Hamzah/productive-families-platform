import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { CloseIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  getAdminStoreSupportChatMessages,
  listAdminStoreSupportChats,
  listAdminSupportTickets,
  sendAdminStoreSupportChatReply,
  SUPPORT_STATUS_LABELS,
  updateAdminSupportTicket,
  type SupportTicketItem,
  type SupportTicketStatus,
} from '../services/supportService';
import { extractSubmissionError } from '../utils/formErrors';
import './commercePages.css';

type AdminSupportSubTab = 'tickets' | 'store_chats';

export function AdminSupportSection({
  onBanner,
  initialSubTab = 'tickets',
}: {
  onBanner: (msg: string) => void;
  initialSubTab?: AdminSupportSubTab;
}) {
  const queryClient = useQueryClient();
  const [subTab, setSubTab] = useState<AdminSupportSubTab>(initialSubTab);

  // --- Tickets State ---
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(
    null,
  );
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('resolved');
  const [replyError, setReplyError] = useState<string | null>(null);

  // --- Store Support Chats State ---
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [chatSendError, setChatSendError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['admin', 'support-tickets'],
    queryFn: listAdminSupportTickets,
    enabled: subTab === 'tickets',
    retry: false,
  });

  const storeChatsQuery = useQuery({
    queryKey: ['admin', 'support-store-chats'],
    queryFn: listAdminStoreSupportChats,
    enabled: subTab === 'store_chats',
    refetchInterval: subTab === 'store_chats' ? 6000 : false,
    retry: false,
  });

  const threads = storeChatsQuery.data ?? [];
  const activeStoreId = selectedStoreId ?? threads[0]?.store_id ?? null;
  const activeThread =
    threads.find((t) => t.store_id === activeStoreId) ?? null;

  const storeMessagesQuery = useQuery({
    queryKey: ['admin', 'support-store-chat-messages', activeStoreId],
    queryFn: () => getAdminStoreSupportChatMessages(activeStoreId!),
    enabled: subTab === 'store_chats' && Boolean(activeStoreId),
    refetchInterval: subTab === 'store_chats' ? 5000 : false,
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

  const sendChatReplyMutation = useMutation({
    mutationFn: (body: string) =>
      sendAdminStoreSupportChatReply(activeStoreId!, body),
    onSuccess: async () => {
      setChatDraft('');
      setChatSendError(null);
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'support-store-chat-messages', activeStoreId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'support-store-chats'],
      });
    },
    onError: (err) => {
      setChatSendError(
        extractSubmissionError(err, 'تعذر إرسال الرد للمتجر حاليًا.').message,
      );
    },
  });

  function handleSendStoreReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = chatDraft.trim();
    if (!trimmed || !activeStoreId || sendChatReplyMutation.isPending) return;
    setChatSendError(null);
    sendChatReplyMutation.mutate(trimmed);
  }

  return (
    <div className="nataj-commerce-stack">
      <nav
        className="nataj-analytics-subtabs"
        role="tablist"
        aria-label="أقسام الدعم الفني"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'tickets'}
          className={`nataj-analytics-subtab-btn${subTab === 'tickets' ? ' is-active' : ''}`}
          onClick={() => setSubTab('tickets')}
        >
          تذاكر الدعم
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'store_chats'}
          className={`nataj-analytics-subtab-btn${subTab === 'store_chats' ? ' is-active' : ''}`}
          onClick={() => setSubTab('store_chats')}
        >
          محادثات دعم المتاجر
        </button>
      </nav>

      {subTab === 'tickets' ? (
        ticketsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل تذاكر الدعم..." />
        ) : ticketsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل تذاكر الدعم حاليًا."
            onRetry={() => void ticketsQuery.refetch()}
          />
        ) : (
          <section className="nataj-table-card" aria-label="جدول تذاكر الدعم الفني">
            {(ticketsQuery.data ?? []).length === 0 ? (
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
                    {(ticketsQuery.data ?? []).map((t) => (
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
        )
      ) : storeChatsQuery.isPending ? (
        <LoadingState label="جارٍ تحميل محادثات دعم المتاجر..." />
      ) : storeChatsQuery.isError ? (
        <ErrorState
          message="تعذر تحميل محادثات دعم المتاجر حاليًا."
          onRetry={() => void storeChatsQuery.refetch()}
        />
      ) : threads.length === 0 ? (
        <section className="nataj-table-card">
          <EmptyState
            title="لا توجد محادثات دعم متاجر بعد"
            description="ستظهر هنا رسائل الدعم المباشر المرسلة من لوحات تحكم المتاجر."
          />
        </section>
      ) : (
        <section
          className="nataj-messages-grid"
          aria-label="محادثات دعم المتاجر المباشرة"
        >
          <aside className="nataj-commerce-card" style={{ padding: '0.85rem' }}>
            <strong style={{ color: '#2f4329', marginBottom: '0.4rem' }}>
              المتاجر ({threads.length})
            </strong>
            <div className="nataj-thread-list">
              {threads.map((thread) => (
                <button
                  key={thread.store_id}
                  type="button"
                  className={`nataj-thread-btn${thread.store_id === activeStoreId ? ' is-active' : ''}`}
                  onClick={() => setSelectedStoreId(thread.store_id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{thread.store_name}</strong>
                    {thread.unread_count > 0 ? (
                      <span className="nataj-header-badge" style={{ position: 'static' }}>
                        {thread.unread_count}
                      </span>
                    ) : null}
                  </div>
                  {thread.last_message_preview ? (
                    <span style={{ fontSize: '0.8rem', color: '#5b6157' }}>
                      {thread.last_message_preview}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </aside>

          <div className="nataj-commerce-card nataj-chat-panel">
            <div className="nataj-commerce-card-head">
              <strong>
                محادثة المتجر: {activeThread?.store_name ?? `#${activeStoreId}`}
              </strong>
            </div>

            {storeMessagesQuery.isPending ? (
              <LoadingState label="جارٍ تحميل الرسائل..." />
            ) : (
              <div className="nataj-chat-messages" role="log" aria-live="polite">
                {(storeMessagesQuery.data ?? []).map((msg) => {
                  const isAdmin = msg.sender_role === 'admin';
                  return (
                    <div
                      key={msg.id}
                      className={`nataj-chat-bubble ${isAdmin ? 'is-sent' : 'is-received'}`}
                    >
                      <strong style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.2rem' }}>
                        {msg.sender_name}
                      </strong>
                      <span>{msg.body}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {chatSendError ? (
              <div className="form-banner-error" role="alert">
                {chatSendError}
              </div>
            ) : null}

            <form className="nataj-chat-compose" onSubmit={handleSendStoreReply}>
              <input
                type="text"
                className="nataj-pill-input"
                aria-label="اكتب رد الإدارة للمتجر"
                placeholder="اكتب رد الإدارة المباشر للمتجر..."
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                disabled={sendChatReplyMutation.isPending}
              />
              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={!chatDraft.trim() || sendChatReplyMutation.isPending}
              >
                {sendChatReplyMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال الرد'}
              </button>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
