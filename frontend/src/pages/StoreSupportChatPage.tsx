import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeftIcon,
  ShieldCheckIcon,
  SupportIcon,
} from '../components/AppIcons';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  getStoreSupportChat,
  sendStoreSupportChatMessage,
} from '../services/supportService';
import { extractSubmissionError } from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './commercePages.css';
import './messagesDesign.css';

function PaperPlaneIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21.5 3.5L2.5 11.2L10 14L12.8 21.5L21.5 3.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function StoreSupportChatPage() {
  const { activeStoreId, storeQuery } = useActiveStore();
  const navigate = useNavigate();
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
    <div className="nataj-chat-app-page">
      <div className="nataj-chat-frame">
        {/* العمود الأيمن: قناة دعم الإدارة */}
        <aside className="nataj-chat-sidebar" aria-label="قنوات دعم المتجر">
          <div className="nataj-chat-sidebar-head">
            <SupportIcon size={24} />
            <h1>دعم الإدارة</h1>
          </div>

          <div className="nataj-chat-threads-scroll">
            <div className="nataj-chat-thread-row is-active">
              <span className="nataj-chat-avatar" aria-hidden="true">
                <ShieldCheckIcon size={22} />
              </span>
              <span className="nataj-chat-thread-body">
                <span className="nataj-chat-thread-name">فريق دعم إدارة نتاج</span>
                <span className="nataj-chat-thread-preview">
                  محادثة مباشرة لمتجر {store?.name ?? ''}
                </span>
              </span>
            </div>
          </div>
        </aside>

        {/* العمود الأيسر: ساحة المحادثة المباشرة */}
        <section
          className="nataj-chat-stage"
          aria-label="محادثة الدعم المباشر مع إدارة نتاج"
        >
          <header className="nataj-chat-stage-header">
            <div className="nataj-chat-peer-info">
              <span className="nataj-chat-avatar" aria-hidden="true">
                <ShieldCheckIcon size={22} />
              </span>
              <div>
                <h2 className="nataj-chat-peer-title">فريق دعم إدارة نتاج</h2>
                <span className="nataj-chat-online-status">
                  <span className="nataj-chat-online-dot" aria-hidden="true" />
                  <span>متاح للمساعدة</span>
                </span>
              </div>
            </div>

            <button
              type="button"
              className="nataj-chat-back-chevron"
              aria-label="العودة للوحة المتجر"
              onClick={() => navigate(`/store/${activeStoreId}`)}
            >
              <ChevronLeftIcon size={22} />
            </button>
          </header>

          {sendError ? (
            <div className="form-banner-error" role="alert" style={{ margin: '0.6rem 1.2rem 0' }}>
              {sendError}
            </div>
          ) : null}

          <div className="nataj-chat-canvas" role="log" aria-live="polite">
            <div className="nataj-chat-msg-row is-other">
              <span className="nataj-chat-avatar is-sm" aria-hidden="true">
                <ShieldCheckIcon size={17} />
              </span>
              <div className="nataj-chat-bubble-v2 is-other">
                مرحبًا بك! هذه قناة التواصل المباشر بين متجرك وإدارة المنصة. اكتب استفسارك وسنرد عليك في أقرب وقت.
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
              messages.map((msg) => {
                const isMine = msg.sender_role === 'store';
                return (
                  <div
                    key={msg.id}
                    className={`nataj-chat-msg-row ${isMine ? 'is-mine' : 'is-other'}`}
                  >
                    {!isMine ? (
                      <span className="nataj-chat-avatar is-sm" aria-hidden="true">
                        <ShieldCheckIcon size={17} />
                      </span>
                    ) : null}
                    <div
                      className={`nataj-chat-bubble-v2 ${isMine ? 'is-mine' : 'is-other'}`}
                    >
                      <div>{msg.body}</div>
                      {msg.created_at ? (
                        <div className="nataj-chat-bubble-meta">
                          <span>
                            {new Date(msg.created_at).toLocaleTimeString('ar-YE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isMine ? <span className="nataj-chat-ticks">✓✓</span> : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form className="nataj-chat-composer-bar" onSubmit={handleSubmit}>
            <input
              type="text"
              className="nataj-chat-input-pill"
              aria-label="اكتب رسالتك لفريق دعم الإدارة"
              placeholder="اكتب رسالتك لفريق دعم إدارة نتاج..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={sendMutation.isPending}
            />
            <button
              type="submit"
              className="nataj-chat-send-circle"
              aria-label="إرسال"
              disabled={!draft.trim() || sendMutation.isPending}
            >
              <PaperPlaneIcon />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
