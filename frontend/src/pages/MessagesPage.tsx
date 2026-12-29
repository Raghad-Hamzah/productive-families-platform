import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  CameraIcon,
  ChatIcon,
  ChevronLeftIcon,
  ClipboardOrdersIcon,
  CloseIcon,
  SearchIcon,
  StoreIcon,
} from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ImageLightbox } from '../components/ImageLightbox';
import { LoadingState } from '../components/LoadingState';
import {
  blockStoreCustomerById,
  listConversationMessages,
  listCustomerConversations,
  listStoreConversations,
  markConversationRead,
  sendConversationMessage,
  unblockStoreCustomerById,
  type ConversationItem,
} from '../services/messagingService';
import {
  cancelOrder,
  listMyOrders,
  listStoreOrders,
  updateStoreOrderStatus,
  type OrderRecord,
} from '../services/ordersService';
import { extractSubmissionError } from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './commercePages.css';
import './messagesDesign.css';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

function formatArabicTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ar-YE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatArabicDatePill(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('ar-YE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function ChatLeafSvg({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 160 160"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 148C48 112 88 76 138 22"
        stroke="#92a787"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M66 96C46 92 32 78 28 58C48 62 62 76 66 96Z"
        fill="#b8c9ad"
      />
      <path
        d="M92 70C74 62 64 46 64 28C82 36 92 52 92 70Z"
        fill="#9fb592"
      />
      <path
        d="M84 96C104 92 122 82 134 64C114 66 96 78 84 96Z"
        fill="#c6d5bc"
      />
      <path
        d="M52 124C72 122 90 112 104 96C84 98 66 108 52 124Z"
        fill="#b8c9ad"
      />
    </svg>
  );
}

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

export function MessagesPage({ mode }: { mode: 'customer' | 'store' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const storeCtx = useActiveStore();
  const activeStoreId = mode === 'store' ? storeCtx.activeStoreId : null;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramConvId = Number(searchParams.get('conversation') ?? 0);

  const [threadSearch, setThreadSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [attachedImage, setAttachedImage] = useState<File | null>(null);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [ordersDrawerOpen, setOrdersDrawerOpen] = useState(false);
  const [rejectOrderTarget, setRejectOrderTarget] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; alt: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (attachedPreviewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(attachedPreviewUrl);
      }
    };
  }, [attachedPreviewUrl]);

  const conversationsQuery = useQuery({
    queryKey:
      mode === 'store'
        ? ['messaging', 'store', activeStoreId]
        : ['messaging', 'customer'],
    queryFn: () =>
      mode === 'store'
        ? listStoreConversations(activeStoreId!)
        : listCustomerConversations(),
    enabled: mode === 'customer' || Boolean(activeStoreId),
    refetchInterval: 8_000,
    retry: false,
  });

  const conversations = useMemo(
    () => conversationsQuery.data ?? [],
    [conversationsQuery.data],
  );
  const filteredConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const hay = `${conv.store_name} ${conv.customer_name} ${conv.last_message ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [conversations, threadSearch]);

  const selectedConv: ConversationItem | null =
    conversations.find((c) => c.id === paramConvId) ??
    filteredConversations[0] ??
    conversations[0] ??
    null;

  const messagesQuery = useQuery({
    queryKey: ['messaging', 'messages', selectedConv?.id ?? 0],
    queryFn: () => listConversationMessages(selectedConv!.id),
    enabled: Boolean(selectedConv?.id),
    refetchInterval: 5_000,
    retry: false,
  });

  const relatedOrdersQuery = useQuery({
    queryKey:
      mode === 'store'
        ? ['orders', 'store', activeStoreId, 'chat-drawer']
        : ['orders', 'customer', 'chat-drawer'],
    queryFn: () =>
      mode === 'store' ? listStoreOrders(activeStoreId!) : listMyOrders(),
    enabled: ordersDrawerOpen && Boolean(selectedConv),
    retry: false,
  });

  useEffect(() => {
    if (selectedConv && selectedConv.unread_count > 0) {
      void markConversationRead(selectedConv.id).then(() => {
        void queryClient.invalidateQueries({ queryKey: ['messaging'] });
      });
    }
  }, [selectedConv, queryClient]);

  const sendMutation = useMutation({
    mutationFn: () =>
      sendConversationMessage(selectedConv!.id, draft, attachedImage),
    onSuccess: async () => {
      setDraft('');
      clearAttachedImage();
      setSendError(null);
      await queryClient.invalidateQueries({
        queryKey: ['messaging', 'messages', selectedConv?.id ?? 0],
      });
      await queryClient.invalidateQueries({ queryKey: ['messaging'] });
    },
    onError: (err) => {
      setSendError(
        extractSubmissionError(err, 'تعذر إرسال الرسالة حاليًا.').message,
      );
    },
  });

  const blockMutation = useMutation({
    mutationFn: async () => {
      if (!activeStoreId || !selectedConv) return;
      if (selectedConv.is_customer_blocked) {
        await unblockStoreCustomerById(activeStoreId, selectedConv.customer_id);
      } else {
        await blockStoreCustomerById(activeStoreId, selectedConv.customer_id);
      }
    },
    onSuccess: async () => {
      setBlockModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['messaging'] });
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'blocks', activeStoreId],
      });
    },
    onError: (err) => {
      setBlockModalOpen(false);
      setSendError(
        extractSubmissionError(err, 'تعذر تحديث حالة الحظر حاليًا.').message,
      );
    },
  });

  const cancelOrderMutation = useMutation({
    mutationFn: (orderId: number) => cancelOrder(orderId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err) => {
      setSendError(extractSubmissionError(err, 'تعذر إلغاء الطلب.').message);
    },
  });

  const storeOrderDecisionMutation = useMutation({
    mutationFn: (vars: { orderId: number; status: 'accepted' | 'rejected'; note?: string }) =>
      updateStoreOrderStatus(activeStoreId!, vars.orderId, {
        status: vars.status,
        merchant_note: vars.note,
      }),
    onSuccess: async () => {
      setRejectOrderTarget(null);
      setRejectReason('');
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err) => {
      setSendError(extractSubmissionError(err, 'تعذر تحديث حالة الطلب.').message);
    },
  });

  function clearAttachedImage() {
    if (attachedPreviewUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(attachedPreviewUrl);
    }
    setAttachedImage(null);
    setAttachedPreviewUrl(null);
  }

  function handleSelectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setSendError('يرجى اختيار صورة بصيغة JPEG أو PNG أو WEBP فقط.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setSendError('حجم الصورة يجب ألا يتجاوز 5 ميجابايت.');
      return;
    }
    clearAttachedImage();
    setSendError(null);
    setAttachedImage(file);
    if (typeof URL.createObjectURL === 'function') {
      setAttachedPreviewUrl(URL.createObjectURL(file));
    }
  }

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!draft.trim() && !attachedImage) || !selectedConv || sendMutation.isPending) {
      return;
    }
    setSendError(null);
    sendMutation.mutate();
  }

  const drawerOrders = (relatedOrdersQuery.data ?? []).filter((ord) => {
    if (!selectedConv) return false;
    if (mode === 'store') {
      return !selectedConv.customer_id || ord.customer_id === selectedConv.customer_id;
    }
    return ord.store_id === selectedConv.store_id;
  });

  const messages = messagesQuery.data ?? [];
  const activePeerName = selectedConv
    ? mode === 'store'
      ? selectedConv.customer_name
      : selectedConv.store_name
    : '';

  return (
    <div className="nataj-chat-app-page">
      <div className="nataj-chat-frame">
        {/* العمود الأيمن: قائمة المحادثات */}
        <aside className="nataj-chat-sidebar" aria-label="قائمة المحادثات">
          <div className="nataj-chat-sidebar-head">
            <ChatIcon size={24} />
            <h1>المحادثات</h1>
          </div>

          <div className="nataj-chat-search-wrap">
            <div className="nataj-chat-search-pill">
              <SearchIcon size={16} />
              <input
                type="search"
                aria-label="بحث عن محادثة"
                placeholder="بحث عن محادثة..."
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="nataj-chat-threads-scroll">
            {conversationsQuery.isPending ? (
              <LoadingState label="جارٍ تحميل المحادثات..." />
            ) : conversationsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل المحادثات حاليًا."
                onRetry={() => void conversationsQuery.refetch()}
              />
            ) : filteredConversations.length === 0 ? (
              <EmptyState
                title="لا توجد محادثات"
                description={
                  mode === 'store'
                    ? 'ستظهر هنا رسائل العملاء الواردة لمتجرك.'
                    : 'ابدئي محادثة من صفحة أي متجر لتظهر هنا.'
                }
              />
            ) : (
              filteredConversations.map((conv) => {
                const title = mode === 'store' ? conv.customer_name : conv.store_name;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    className={`nataj-chat-thread-row${selectedConv?.id === conv.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setSearchParams({ conversation: String(conv.id) });
                      setSendError(null);
                      setOrdersDrawerOpen(false);
                    }}
                  >
                    <span className="nataj-chat-avatar" aria-hidden="true">
                      <StoreIcon size={22} />
                    </span>

                    <span className="nataj-chat-thread-body">
                      <span className="nataj-chat-thread-name">{title}</span>
                      <span className="nataj-chat-thread-preview">
                        {conv.last_message || 'اضغط لفتح المحادثة'}
                      </span>
                    </span>

                    <span className="nataj-chat-thread-meta">
                      {conv.last_message_at ? (
                        <span className="nataj-chat-thread-time">
                          {formatArabicTime(conv.last_message_at)}
                        </span>
                      ) : null}
                      {conv.unread_count > 0 ? (
                        <span className="nataj-chat-unread-dot">
                          {conv.unread_count}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <ChatLeafSvg className="nataj-chat-leaf-decor is-sidebar-bottom" />
        </aside>

        {/* العمود الأيسر: ساحة المحادثة */}
        <section className="nataj-chat-stage" aria-label="ساحة المحادثة">
          <ChatLeafSvg className="nataj-chat-leaf-decor is-stage-left" />
          <ChatLeafSvg className="nataj-chat-leaf-decor is-stage-bottom-left" />

          <header className="nataj-chat-stage-header">
            {selectedConv ? (
              <div className="nataj-chat-peer-info">
                <span className="nataj-chat-avatar" aria-hidden="true">
                  <StoreIcon size={22} />
                </span>
                <div>
                  <h2 className="nataj-chat-peer-title">{activePeerName}</h2>
                  <span className="nataj-chat-online-status">
                    <span className="nataj-chat-online-dot" aria-hidden="true" />
                    <span>
                      {selectedConv.is_customer_blocked ? 'محظور حاليًا' : 'متصل الآن'}
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="nataj-chat-peer-info">
                <h2 className="nataj-chat-peer-title">اختر محادثة للبدء</h2>
              </div>
            )}

            <div className="nataj-chat-header-actions">
              {selectedConv ? (
                <>
                  <button
                    type="button"
                    className={ordersDrawerOpen ? 'nataj-olive-pill' : 'nataj-sage-pill'}
                    style={{ padding: '0.35rem 0.78rem', fontSize: '0.82rem' }}
                    onClick={() => setOrdersDrawerOpen((prev) => !prev)}
                  >
                    <ClipboardOrdersIcon size={15} />
                    <span>الطلبات</span>
                  </button>

                  {mode === 'store' ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        padding: '0.34rem 0.75rem',
                        fontSize: '0.8rem',
                        color: selectedConv.is_customer_blocked ? '#1f4d1e' : '#a62b2b',
                      }}
                      onClick={() => setBlockModalOpen(true)}
                    >
                      {selectedConv.is_customer_blocked ? 'إلغاء الحظر' : 'حظر العميل'}
                    </button>
                  ) : null}
                </>
              ) : null}

              <button
                type="button"
                className="nataj-chat-back-chevron"
                aria-label="العودة"
                title="العودة"
                onClick={() =>
                  navigate(
                    mode === 'store' && activeStoreId
                      ? `/store/${activeStoreId}`
                      : '/profile',
                  )
                }
              >
                <ChevronLeftIcon size={22} />
              </button>
            </div>
          </header>

          {/* لوحة الطلبات المرتبطة بالمحادثة */}
          {selectedConv && ordersDrawerOpen ? (
            <div
              role="region"
              aria-label="الطلبات المرتبطة بهذه المحادثة"
              style={{
                margin: '0.7rem 1.2rem 0',
                borderRadius: '14px',
                border: '1px solid #d7e2cf',
                backgroundColor: '#f7faf4',
                padding: '0.7rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                maxHeight: '210px',
                overflowY: 'auto',
                position: 'relative',
                zIndex: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#244b22', fontSize: '0.86rem' }}>
                  أحدث الطلبات ({drawerOrders.length})
                </strong>
                <button
                  type="button"
                  aria-label="إغلاق قائمة الطلبات"
                  onClick={() => setOrdersDrawerOpen(false)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#5b6157' }}
                >
                  <CloseIcon size={16} />
                </button>
              </div>

              {relatedOrdersQuery.isPending ? (
                <span style={{ fontSize: '0.84rem', color: '#5b6157' }}>جارٍ تحميل الطلبات...</span>
              ) : drawerOrders.length === 0 ? (
                <span style={{ fontSize: '0.84rem', color: '#6b7166' }}>
                  لا توجد طلبات مرتبطة بهذه المحادثة حاليًا.
                </span>
              ) : (
                drawerOrders.slice(0, 6).map((ord) => {
                  const firstItem = ord.items[0];
                  return (
                    <div
                      key={ord.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        backgroundColor: '#ffffff',
                        border: '1px solid #e4decb',
                        borderRadius: '12px',
                        padding: '0.45rem 0.65rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                        <img
                          src={firstItem?.product_image || '/images/hero-banner.jpg'}
                          alt={firstItem?.product_name || 'منتج'}
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '10px',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                        />
                        <strong style={{ fontSize: '0.88rem', color: '#2f4329' }}>
                          {firstItem?.product_name || 'منتج'}
                        </strong>
                      </div>

                      {ord.status === 'pending' ? (
                        mode === 'customer' ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ color: '#a62b2b', padding: '0.28rem 0.65rem', fontSize: '0.8rem' }}
                            disabled={cancelOrderMutation.isPending}
                            onClick={() => cancelOrderMutation.mutate(ord.id)}
                          >
                            إلغاء الطلب
                          </button>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <button
                              type="button"
                              className="nataj-olive-pill"
                              style={{ padding: '0.28rem 0.65rem', fontSize: '0.8rem' }}
                              disabled={storeOrderDecisionMutation.isPending}
                              onClick={() =>
                                storeOrderDecisionMutation.mutate({
                                  orderId: ord.id,
                                  status: 'accepted',
                                })
                              }
                            >
                              قبول الطلب
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ color: '#a62b2b', padding: '0.28rem 0.65rem', fontSize: '0.8rem' }}
                              disabled={storeOrderDecisionMutation.isPending}
                              onClick={() => {
                                setRejectOrderTarget(ord);
                                setRejectReason('');
                              }}
                            >
                              رفض الطلب
                            </button>
                          </div>
                        )
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {selectedConv?.is_customer_blocked ? (
            <div className="form-banner-error" role="status" style={{ margin: '0.6rem 1.2rem 0', position: 'relative', zIndex: 4 }}>
              {mode === 'store'
                ? 'هذا العميل محظور حاليًا من مراسلة المتجر.'
                : 'لا يمكنك إرسال رسائل في هذه المحادثة حاليًا بسبب الحظر.'}
            </div>
          ) : null}

          {sendError ? (
            <div className="form-banner-error" role="alert" style={{ margin: '0.6rem 1.2rem 0', position: 'relative', zIndex: 4 }}>
              {sendError}
            </div>
          ) : null}

          {/* الرسائل */}
          <div className="nataj-chat-canvas" role="log" aria-live="polite">
            {!selectedConv ? (
              <EmptyState
                title="اختر محادثة من القائمة"
                description="اضغط على أي محادثة على اليمين لاستعراض الرسائل."
              />
            ) : messagesQuery.isPending ? (
              <LoadingState label="جارٍ تحميل الرسائل..." />
            ) : messages.length === 0 ? (
              <EmptyState
                title="ابدأ المحادثة الآن"
                description="اكتب رسالتك الأولى في الأسفل للتواصل المباشر."
              />
            ) : (
              messages.map((msg, idx) => {
                const isMine = user?.id !== undefined && msg.sender_id === user.id;
                const dateLabel = formatArabicDatePill(msg.created_at);
                const prevDateLabel =
                  idx > 0 ? formatArabicDatePill(messages[idx - 1].created_at) : '';
                const showDatePill = Boolean(dateLabel) && dateLabel !== prevDateLabel;

                return (
                  <Fragment key={msg.id}>
                    {showDatePill ? (
                      <div className="nataj-chat-date-divider">{dateLabel}</div>
                    ) : null}

                    <div
                      className={`nataj-chat-msg-row ${isMine ? 'is-mine' : 'is-other'}`}
                    >
                      {!isMine ? (
                        <span className="nataj-chat-avatar is-sm" aria-hidden="true">
                          <StoreIcon size={17} />
                        </span>
                      ) : null}

                      <div
                        className={`nataj-chat-bubble-v2 ${isMine ? 'is-mine' : 'is-other'}`}
                      >
                        {msg.image ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: msg.image!,
                                alt: msg.body || 'صورة مرفقة في المحادثة',
                              })
                            }
                            style={{
                              border: 'none',
                              background: 'transparent',
                              padding: 0,
                              marginBottom: msg.body ? '0.45rem' : 0,
                              cursor: 'zoom-in',
                              display: 'block',
                            }}
                          >
                            <img
                              src={msg.image}
                              alt={msg.body || 'صورة مرفقة'}
                              style={{
                                maxWidth: '230px',
                                maxHeight: '230px',
                                borderRadius: '12px',
                                objectFit: 'cover',
                                display: 'block',
                              }}
                            />
                          </button>
                        ) : null}

                        {msg.body ? <div>{msg.body}</div> : null}

                        <div className="nataj-chat-bubble-meta">
                          <span>{formatArabicTime(msg.created_at)}</span>
                          {isMine ? (
                            <span className="nataj-chat-ticks">
                              {msg.is_read ? '✓✓' : '✓'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </Fragment>
                );
              })
            )}
          </div>

          {attachedPreviewUrl ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.35rem 0.65rem',
                margin: '0 1.2rem 0.45rem',
                borderRadius: '12px',
                backgroundColor: '#ece7da',
                alignSelf: 'flex-start',
                position: 'relative',
                zIndex: 4,
              }}
            >
              <img
                src={attachedPreviewUrl}
                alt="معاينة الصورة المرفقة"
                style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover' }}
              />
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                onClick={clearAttachedImage}
              >
                إزالة
              </button>
            </div>
          ) : null}

          {/* شريط الإرسال السفلي */}
          <form className="nataj-chat-composer-bar" onSubmit={handleSend}>
            <button
              type="button"
              className="nataj-chat-cam-btn"
              aria-label="إرفاق صورة في المحادثة"
              title="إرفاق صورة"
              disabled={!selectedConv || selectedConv.is_customer_blocked || sendMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              <CameraIcon size={21} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              aria-label="اختيار صورة لإرسالها في المحادثة"
              onChange={handleSelectImage}
            />

            <input
              type="text"
              className="nataj-chat-input-pill"
              placeholder={
                selectedConv?.is_customer_blocked
                  ? 'المحادثة مقيدة بسبب الحظر'
                  : 'اكتب رسالة...'
              }
              value={draft}
              disabled={!selectedConv || selectedConv.is_customer_blocked || sendMutation.isPending}
              onChange={(e) => setDraft(e.target.value)}
            />

            <button
              type="submit"
              className="nataj-chat-send-circle"
              aria-label="إرسال"
              title="إرسال"
              disabled={
                !selectedConv ||
                selectedConv.is_customer_blocked ||
                sendMutation.isPending ||
                (!draft.trim() && !attachedImage)
              }
            >
              <PaperPlaneIcon />
            </button>
          </form>
        </section>
      </div>

      <ActionConfirmModal
        isOpen={blockModalOpen && Boolean(selectedConv)}
        title={
          selectedConv?.is_customer_blocked
            ? 'إلغاء حظر العميل'
            : 'حظر العميل من المتجر'
        }
        description={
          selectedConv?.is_customer_blocked
            ? `هل تريد السماح للعميل «${selectedConv?.customer_name}» بالتواصل والطلب من متجرك مرة أخرى؟`
            : `هل أنت متأكد من حظر العميل «${selectedConv?.customer_name}»؟ لن يتمكن من مراسلة المتجر أو متابعته حتى يتم إلغاء الحظر.`
        }
        confirmLabel={
          selectedConv?.is_customer_blocked ? 'نعم، إلغاء الحظر' : 'نعم، حظر العميل'
        }
        danger={!selectedConv?.is_customer_blocked}
        isPending={blockMutation.isPending}
        onClose={() => setBlockModalOpen(false)}
        onConfirm={() => blockMutation.mutate()}
      />

      {rejectOrderTarget ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setRejectOrderTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-reject-order-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '440px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="chat-reject-order-heading">رفض الطلب</h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setRejectOrderTarget(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="form-field">
              <label htmlFor="chat_reject_reason">سبب الرفض للعميل</label>
              <textarea
                id="chat_reject_reason"
                rows={3}
                className="nataj-pill-input"
                style={{ borderRadius: '14px' }}
                placeholder="مثال: نفاد الكمية حاليًا..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setRejectOrderTarget(null)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="nataj-olive-pill"
                disabled={storeOrderDecisionMutation.isPending}
                onClick={() =>
                  storeOrderDecisionMutation.mutate({
                    orderId: rejectOrderTarget.id,
                    status: 'rejected',
                    note: rejectReason.trim() || undefined,
                  })
                }
              >
                تأكيد الرفض
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ImageLightbox
        open={Boolean(lightboxImage)}
        images={lightboxImage ? [{ url: lightboxImage.url, alt: lightboxImage.alt }] : []}
        currentIndex={0}
        onChangeIndex={() => undefined}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
