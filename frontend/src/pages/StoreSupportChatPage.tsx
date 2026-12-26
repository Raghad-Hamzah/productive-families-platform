import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { SupportIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  getStoreSupportChat,
  sendStoreSupportChatMessage,
} from '../services/supportService';
import { extractSubmissionError } from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './commercePages.css';

export function StoreSupportChatPage() {
  const { activeStoreId, storeQuery } = useActiveStore();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);

  const chatQuery = useQuery({
    queryKey: ['stores', 'support-chat', activeStoreId],
    queryFn: () => getStoreSupportChat(activeStoreId!),
    enabled: Boolean(activeStoreId),
    refetchInterval: 5000,
    retry: false,
  });

  const sendMutation = useMutation({
    mutationFn: (text: string) =>
      sendStoreSupportChatMessage(activeStoreId!, text),
    onSuccess: async () => {
      setDraft('');
      setSendError(null);
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'support-chat', activeStoreId],
      });
    },
    onError: (err) => {
      setSendError(
        extractSubmissionError(err, 'تعذر إرسال الرسالة إلى فريق الدعم حاليًا.')
          .message,
      );
    },
  });

  if (!activeStoreId || storeQuery.isPending) {
    return <LoadingState label="جارٍ فتح محادثة دعم المتجر..." />;
  }

  const store = storeQuery.data;
  const messages = chatQuery.data ?? [];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sendMutation.isPending) return;
    setSendError(null);
    sendMutation.mutate(trimmed);
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <SupportIcon size={28} />
              <h1>محادثة الدعم المباشر — {store?.name ?? 'متجرك'}</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton
            to={`/store/${activeStoreId}`}
            label="العودة للوحة المتجر"
          />
        </header>

        <section
          className="nataj-commerce-card nataj-chat-panel"
          aria-label="محادثة الدعم المباشر مع إدارة نتاج"
          style={{ minHeight: '460px' }}
        >
          <div className="nataj-commerce-card-head">
            <div>
              <strong>فريق دعم إدارة نتاج</strong>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: '#5b6157' }}>
                تواصل مباشرة مع إدارة المنصة لأي استفسار حول متجرك أو توثيقك أو طلباتك
              </p>
            </div>
          </div>

          {chatQuery.isPending ? (
            <LoadingState label="جارٍ تحميل رسائل محادثة الدعم..." />
          ) : chatQuery.isError ? (
            <ErrorState
              message="تعذر تحميل محادثة الدعم المباشر حاليًا."
              onRetry={() => void chatQuery.refetch()}
            />
          ) : (
            <div className="nataj-chat-messages" role="log" aria-live="polite">
              <div className="nataj-chat-bubble is-received">
                <strong style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.2rem' }}>
                  فريق دعم نتاج
                </strong>
                مرحبًا بك! هذه قناة التواصل المباشر بين متجرك وإدارة المنصة. اكتب استفسارك وسنرد عليك في أقرب وقت.
              </div>

              {messages.map((msg) => {
                const isMine = msg.sender_role === 'store';
                return (
                  <div
                    key={msg.id}
                    className={`nataj-chat-bubble ${isMine ? 'is-sent' : 'is-received'}`}
                  >
                    <strong
                      style={{
                        display: 'block',
                        fontSize: '0.78rem',
                        marginBottom: '0.2rem',
                        opacity: 0.85,
                      }}
                    >
                      {msg.sender_name}
                    </strong>
                    <span>{msg.body}</span>
                    {msg.created_at ? (
                      <time
                        style={{
                          display: 'block',
                          fontSize: '0.72rem',
                          opacity: 0.72,
                          marginTop: '0.25rem',
                        }}
                      >
                        {new Date(msg.created_at).toLocaleString('ar-YE')}
                      </time>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {sendError ? (
            <div className="form-banner-error" role="alert">
              {sendError}
            </div>
          ) : null}

          <form className="nataj-chat-compose" onSubmit={handleSubmit}>
            <input
              type="text"
              className="nataj-pill-input"
              aria-label="اكتب رسالتك لفريق دعم الإدارة"
              placeholder="اكتب رسالتك لفريق دعم إدارة نتاج..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={sendMutation.isPending}
            />
            <button
              type="submit"
              className="nataj-olive-pill"
              disabled={!draft.trim() || sendMutation.isPending}
            >
              {sendMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
