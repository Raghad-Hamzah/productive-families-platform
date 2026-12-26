import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { ChatIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  blockStoreCustomerById,
  listConversationMessages,
  listCustomerConversations,
  listStoreConversations,
  markConversationRead,
  sendConversationMessage,
  unblockStoreCustomerById,
} from '../services/messagingService';
import { extractSubmissionError } from '../utils/formErrors';
import './commercePages.css';

export function MessagesPage({ mode = 'customer' }: { mode?: 'customer' | 'store' }) {
  const { user } = useAuth();
  const { storeId } = useParams();
  const parsedStoreId = storeId ? Number(storeId) : 0;
  const isStoreMode = mode === 'store' && parsedStoreId > 0;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialConvParam = Number(searchParams.get('conversation') ?? 0);
  const [selectedConvId, setSelectedConvId] = useState<number>(
    initialConvParam > 0 ? initialConvParam : 0,
  );
  const [draftBody, setDraftBody] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const conversationsQuery = useQuery({
    queryKey: isStoreMode
      ? ['conversations', 'store', parsedStoreId]
      : ['conversations', 'customer'],
    queryFn: () =>
      isStoreMode
        ? listStoreConversations(parsedStoreId)
        : listCustomerConversations(),
    refetchInterval: 10_000,
  });

  const conversations = conversationsQuery.data ?? [];
  const activeConv =
    conversations.find((c) => c.id === selectedConvId) ??
    conversations[0] ??
    null;
  const activeConvId = activeConv?.id ?? 0;

  const messagesQuery = useQuery({
    queryKey: ['conversations', 'messages', activeConvId],
    queryFn: () => listConversationMessages(activeConvId),
    enabled: activeConvId > 0,
    refetchInterval: 5_000,
  });

  useEffect(() => {
    if (activeConvId > 0 && activeConv && activeConv.unread_count > 0) {
      void markConversationRead(activeConvId).then(() => {
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      });
    }
  }, [activeConvId, activeConv, queryClient]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messagesQuery.data?.length]);

  const sendMutation = useMutation({
    mutationFn: (body: string) => sendConversationMessage(activeConvId, body),
    onSuccess: async () => {
      setDraftBody('');
      setSendError(null);
      await queryClient.invalidateQueries({
        queryKey: ['conversations', 'messages', activeConvId],
      });
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (err) => {
      setSendError(
        extractSubmissionError(err, 'تعذر إرسال الرسالة حاليًا.').message,
      );
    },
  });

  const blockMutation = useMutation({
    mutationFn: async (currentlyBlocked: boolean) => {
      if (!activeConv || !isStoreMode) return;
      if (currentlyBlocked) {
        await unblockStoreCustomerById(parsedStoreId, activeConv.customer_id);
      } else {
        await blockStoreCustomerById(parsedStoreId, activeConv.customer_id);
      }
    },
    onSuccess: async (_res, currentlyBlocked) => {
      setBlockModalOpen(false);
      setBannerSuccess(
        currentlyBlocked
          ? 'تم إلغاء حظر العميل بنجاح.'
          : 'تم حظر العميل ولن يتمكن من مراسلة المتجر.',
      );
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      await queryClient.invalidateQueries({
        queryKey: ['store-blocks', parsedStoreId],
      });
    },
    onError: (err) => {
      setSendError(
        extractSubmissionError(err, 'تعذر تحديث حالة حظر العميل حاليًا.').message,
      );
      setBlockModalOpen(false);
    },
  });

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftBody.trim() || !activeConvId || sendMutation.isPending) return;
    sendMutation.mutate(draftBody);
  }

  const messages = messagesQuery.data ?? [];
  const customerBlockedInCustomerView =
    !isStoreMode && Boolean(activeConv?.is_customer_blocked);

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ChatIcon size={28} />
              <h1>{isStoreMode ? 'محادثات المتجر' : 'محادثاتي'}</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton
            fallbackTo={isStoreMode ? `/store/${parsedStoreId}` : '/profile'}
            label="العودة"
          />
        </header>

        {bannerSuccess ? (
          <div className="form-banner-success" role="status">
            {bannerSuccess}
          </div>
        ) : null}

        {conversationsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل المحادثات..." />
        ) : conversationsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة المحادثات حاليًا."
            onRetry={() => void conversationsQuery.refetch()}
          />
        ) : conversations.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="لا توجد محادثات بعد"
              description={
                isStoreMode
                  ? 'ستظهر هنا رسائل العملاء واستفساراتهم حول منتجاتك وطلباتك.'
                  : 'يمكنك بدء محادثة مع أي متجر من صفحته أو من داخل تفاصيل طلبك.'
              }
            />
          </section>
        ) : (
          <div className="nataj-messages-shell">
            {/* Conversations List */}
            <aside className="nataj-messages-list-pane" aria-label="قائمة المحادثات">
              <div className="nataj-messages-list-scroll">
                {conversations.map((conv) => {
                  const title = isStoreMode ? conv.customer_name : conv.store_name;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      className={`nataj-conv-row${conv.id === activeConvId ? ' is-active' : ''}`}
                      onClick={() => {
                        setSelectedConvId(conv.id);
                        setSearchParams({ conversation: String(conv.id) });
                        setSendError(null);
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <strong style={{ color: '#1f2b1f', fontSize: '0.94rem' }}>
                          {title}
                        </strong>
                        {conv.unread_count > 0 ? (
                          <span className="status-badge active">
                            {conv.unread_count}
                          </span>
                        ) : null}
                      </div>
                      {conv.order_number ? (
                        <span style={{ fontSize: '0.76rem', color: '#3d6e4c', fontWeight: 700 }}>
                          طلب #{conv.order_number}
                        </span>
                      ) : null}
                      <span
                        style={{
                          fontSize: '0.82rem',
                          color: '#6b7166',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {conv.last_message || 'لا توجد رسائل بعد'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active Conversation Thread */}
            <section className="nataj-messages-thread-pane" aria-label="الرسائل">
              {activeConv ? (
                <>
                  <header className="nataj-messages-thread-head">
                    <div>
                      <strong style={{ color: '#1f2b1f', fontSize: '1.02rem' }}>
                        {isStoreMode
                          ? activeConv.customer_name
                          : activeConv.store_name}
                      </strong>
                      {activeConv.order_number ? (
                        <span
                          style={{
                            marginInlineStart: '0.5rem',
                            fontSize: '0.82rem',
                            color: '#3d6e4c',
                            fontWeight: 700,
                          }}
                        >
                          (طلب {activeConv.order_number})
                        </span>
                      ) : null}
                    </div>

                    {isStoreMode ? (
                      <button
                        type="button"
                        className="nataj-sage-pill"
                        style={
                          activeConv.is_customer_blocked
                            ? { color: '#244b22', borderColor: '#9cb99e' }
                            : { color: '#9e1c1c', borderColor: '#efb4b2' }
                        }
                        onClick={() => setBlockModalOpen(true)}
                      >
                        {activeConv.is_customer_blocked
                          ? 'إلغاء حظر العميل'
                          : 'حظر العميل'}
                      </button>
                    ) : null}
                  </header>

                  <div className="nataj-messages-thread-feed">
                    {messagesQuery.isPending ? (
                      <LoadingState label="جارٍ تحميل الرسائل..." />
                    ) : messages.length === 0 ? (
                      <p style={{ textAlign: 'center', color: '#778073' }}>
                        ابدأ المحادثة بكتابة رسالتك الأولى بالأسفل.
                      </p>
                    ) : (
                      messages.map((m) => {
                        const isMine =
                          user?.id !== undefined && m.sender_id === user.id;
                        return (
                          <div
                            key={m.id}
                            className={`nataj-msg-bubble${isMine ? ' is-mine' : ' is-other'}`}
                          >
                            <div>{m.body}</div>
                            <div
                              style={{
                                fontSize: '0.72rem',
                                color: '#778073',
                                marginTop: '0.2rem',
                              }}
                            >
                              {m.created_at
                                ? new Date(m.created_at).toLocaleTimeString(
                                    'ar-YE',
                                    { hour: '2-digit', minute: '2-digit' },
                                  )
                                : ''}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {sendError ? (
                    <div
                      className="form-banner-error"
                      role="alert"
                      style={{ margin: '0 1rem 0.5rem' }}
                    >
                      {sendError}
                    </div>
                  ) : null}

                  {customerBlockedInCustomerView ? (
                    <div
                      className="form-banner-error"
                      role="alert"
                      style={{ margin: '0.75rem 1rem' }}
                    >
                      لا يمكنك إرسال رسائل لهذا المتجر حاليًا لأن حسابك محظور من
                      قبل المتجر.
                    </div>
                  ) : (
                    <form
                      className="nataj-messages-composer"
                      onSubmit={handleSend}
                    >
                      <input
                        type="text"
                        className="nataj-pill-input"
                        style={{ flex: 1 }}
                        aria-label="اكتب رسالتك"
                        placeholder="اكتب رسالتك هنا..."
                        value={draftBody}
                        disabled={sendMutation.isPending}
                        onChange={(e) => setDraftBody(e.target.value)}
                      />
                      <button
                        type="submit"
                        className="nataj-olive-pill"
                        disabled={
                          sendMutation.isPending || !draftBody.trim()
                        }
                      >
                        إرسال
                      </button>
                    </form>
                  )}
                </>
              ) : null}
            </section>
          </div>
        )}
      </main>

      {isStoreMode && activeConv ? (
        <ActionConfirmModal
          isOpen={blockModalOpen}
          title={
            activeConv.is_customer_blocked
              ? 'إلغاء حظر العميل'
              : 'تأكيد حظر العميل'
          }
          description={
            activeConv.is_customer_blocked
              ? `هل تريد إلغاء حظر العميل «${activeConv.customer_name}» والسماح له بمراسلة المتجر مجددًا؟`
              : `هل تريد حظر العميل «${activeConv.customer_name}»؟ لن يتمكن من إرسال رسائل جديدة لمتجرك.`
          }
          confirmLabel={
            activeConv.is_customer_blocked ? 'إلغاء الحظر' : 'تأكيد الحظر'
          }
          cancelLabel="تراجع"
          danger={!activeConv.is_customer_blocked}
          isPending={blockMutation.isPending}
          onConfirm={() =>
            blockMutation.mutate(Boolean(activeConv.is_customer_blocked))
          }
          onClose={() => setBlockModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
