import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  CameraIcon,
  ChatIcon,
  ClipboardOrdersIcon,
  CloseIcon,
  StoreIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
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

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export function MessagesPage({ mode }: { mode: 'customer' | 'store' }) {
  const { user } = useAuth();
  const storeCtx = useActiveStore();
  const activeStoreId = mode === 'store' ? storeCtx.activeStoreId : null;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramConvId = Number(searchParams.get('conversation') ?? 0);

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

  const conversations = conversationsQuery.data ?? [];
  const selectedConv: ConversationItem | null =
    conversations.find((c) => c.id === paramConvId) ?? conversations[0] ?? null;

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

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ChatIcon size={28} />
              <h1>
                {mode === 'store' ? 'محادثات المتجر مع العملاء' : 'المحادثات'}
              </h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton
            fallbackTo={mode === 'store' && activeStoreId ? `/store/${activeStoreId}` : '/profile'}
            label="العودة"
          />
        </header>

        {conversationsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل المحادثات..." />
        ) : conversationsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل المحادثات حاليًا."
            onRetry={() => void conversationsQuery.refetch()}
          />
        ) : conversations.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="لا توجد محادثات بعد"
              description={
                mode === 'store'
                  ? 'ستظهر هنا رسائل العملاء الواردة لمتجرك.'
                  : 'يمكنك بدء محادثة مباشرة من أي صفحة متجر أو من تفاصيل طلبك.'
              }
            />
          </section>
        ) : (
          <div className="nataj-messages-grid">
            {/* Sidebar threads list */}
            <aside className="nataj-commerce-card" style={{ padding: '0.75rem' }}>
              <div className="nataj-thread-list">
                {conversations.map((conv) => {
                  const title = mode === 'store' ? conv.customer_name : conv.store_name;
                  const initial = title.trim().charAt(0) || 'ن';
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      className={`nataj-thread-btn${selectedConv?.id === conv.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setSearchParams({ conversation: String(conv.id) });
                        setSendError(null);
                        setOrdersDrawerOpen(false);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span
                          aria-hidden="true"
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '50%',
                            backgroundColor: '#e4eedd',
                            color: '#244b22',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {initial}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                            <strong style={{ color: '#2f4329', fontSize: '0.92rem' }}>{title}</strong>
                            {conv.unread_count > 0 ? (
                              <span
                                style={{
                                  minWidth: '20px',
                                  height: '20px',
                                  borderRadius: '999px',
                                  backgroundColor: '#2f6f3b',
                                  color: '#ffffff',
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: '0 6px',
                                }}
                              >
                                {conv.unread_count}
                              </span>
                            ) : null}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem', marginTop: '0.15rem' }}>
                            <span
                              style={{
                                fontSize: '0.8rem',
                                color: '#646b60',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {conv.last_message || 'اضغط لفتح المحادثة'}
                            </span>
                            {conv.last_message_at ? (
                              <span style={{ fontSize: '0.72rem', color: '#8a9185', flexShrink: 0 }}>
                                {new Date(conv.last_message_at).toLocaleTimeString('ar-YE', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active Chat Panel */}
            <section className="nataj-commerce-card nataj-chat-panel" style={{ padding: '0.9rem' }}>
              {selectedConv ? (
                <>
                  <div className="nataj-commerce-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <StoreIcon size={20} />
                      <div>
                        <strong>
                          {mode === 'store'
                            ? selectedConv.customer_name
                            : selectedConv.store_name}
                        </strong>
                        {selectedConv.order_number ? (
                          <div style={{ fontSize: '0.78rem', color: '#5b6157' }}>
                            مرتبط بالطلب {selectedConv.order_number}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={ordersDrawerOpen ? 'nataj-olive-pill' : 'nataj-sage-pill'}
                        style={{ padding: '0.35rem 0.78rem', fontSize: '0.82rem' }}
                        onClick={() => setOrdersDrawerOpen((prev) => !prev)}
                      >
                        <ClipboardOrdersIcon size={16} />
                        <span>الطلبات</span>
                      </button>

                      {mode === 'store' ? (
                        <button
                          type="button"
                          className={
                            selectedConv.is_customer_blocked
                              ? 'nataj-sage-pill'
                              : 'btn-secondary'
                          }
                          style={{
                            padding: '0.35rem 0.8rem',
                            fontSize: '0.82rem',
                            color: selectedConv.is_customer_blocked
                              ? '#1f4d1e'
                              : '#a62b2b',
                          }}
                          onClick={() => setBlockModalOpen(true)}
                        >
                          {selectedConv.is_customer_blocked
                            ? 'إلغاء حظر العميل'
                            : 'حظر العميل'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* In-Chat Orders Drawer */}
                  {ordersDrawerOpen ? (
                    <div
                      role="region"
                      aria-label="الطلبات المرتبطة بهذه المحادثة"
                      style={{
                        borderRadius: '14px',
                        border: '1px solid #d7e2cf',
                        backgroundColor: '#f7faf4',
                        padding: '0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                        maxHeight: '220px',
                        overflowY: 'auto',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ color: '#244b22', fontSize: '0.88rem' }}>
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
                                padding: '0.5rem 0.65rem',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                                <img
                                  src={firstItem?.product_image || '/images/hero-banner.jpg'}
                                  alt={firstItem?.product_name || 'منتج'}
                                  style={{
                                    width: '42px',
                                    height: '42px',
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

                  {selectedConv.is_customer_blocked ? (
                    <div className="form-banner-error" role="status">
                      {mode === 'store'
                        ? 'هذا العميل محظور حاليًا من مراسلة المتجر.'
                        : 'لا يمكنك إرسال رسائل في هذه المحادثة حاليًا بسبب الحظر.'}
                    </div>
                  ) : null}

                  {sendError ? (
                    <div className="form-banner-error" role="alert">
                      {sendError}
                    </div>
                  ) : null}

                  <div className="nataj-chat-messages">
                    {messagesQuery.isPending ? (
                      <LoadingState label="جارٍ تحميل الرسائل..." />
                    ) : messages.length === 0 ? (
                      <EmptyState
                        title="ابدأ المحادثة الآن"
                        description="اكتب رسالتك الأولى في الأسفل للتواصل المباشر."
                      />
                    ) : (
                      messages.map((msg) => {
                        const isMine =
                          user?.id !== undefined && msg.sender_id === user.id;
                        return (
                          <div
                            key={msg.id}
                            className={`nataj-chat-bubble ${isMine ? 'is-sent' : 'is-received'}`}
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
                                  marginBottom: msg.body ? '0.4rem' : 0,
                                  cursor: 'zoom-in',
                                  display: 'block',
                                }}
                              >
                                <img
                                  src={msg.image}
                                  alt={msg.body || 'صورة مرفقة'}
                                  style={{
                                    maxWidth: '220px',
                                    maxHeight: '220px',
                                    borderRadius: '10px',
                                    objectFit: 'cover',
                                    display: 'block',
                                  }}
                                />
                              </button>
                            ) : null}
                            {msg.body ? <div>{msg.body}</div> : null}
                            <div
                              style={{
                                fontSize: '0.7rem',
                                opacity: 0.72,
                                marginTop: '0.2rem',
                                textAlign: 'end',
                              }}
                            >
                              {msg.created_at
                                ? new Date(msg.created_at).toLocaleTimeString('ar-YE', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : ''}{' '}
                              {isMine ? (msg.is_read ? '✓✓' : '✓') : ''}
                            </div>
                          </div>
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
                        padding: '0.35rem 0.6rem',
                        borderRadius: '12px',
                        backgroundColor: '#f5f2e9',
                        alignSelf: 'flex-start',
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
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.78rem' }}
                        onClick={clearAttachedImage}
                      >
                        إزالة
                      </button>
                    </div>
                  ) : null}

                  <form className="nataj-chat-compose" onSubmit={handleSend}>
                    <button
                      type="button"
                      aria-label="إرفاق صورة في المحادثة"
                      title="إرفاق صورة"
                      className="nataj-sage-pill"
                      style={{ padding: '0.48rem 0.65rem' }}
                      disabled={selectedConv.is_customer_blocked || sendMutation.isPending}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <CameraIcon size={19} />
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
                      className="nataj-pill-input"
                      placeholder={
                        selectedConv.is_customer_blocked
                          ? 'المحادثة مقيدة بسبب الحظر'
                          : 'اكتب رسالتك هنا...'
                      }
                      value={draft}
                      disabled={selectedConv.is_customer_blocked || sendMutation.isPending}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="nataj-olive-pill"
                      disabled={
                        selectedConv.is_customer_blocked ||
                        sendMutation.isPending ||
                        (!draft.trim() && !attachedImage)
                      }
                    >
                      {sendMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال'}
                    </button>
                  </form>
                </>
              ) : null}
            </section>
          </div>
        )}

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
      </main>
    </div>
  );
}
