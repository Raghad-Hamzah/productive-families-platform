import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChatIcon,
  ClipboardOrdersIcon,
  CloseIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ImageLightbox } from '../components/ImageLightbox';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic } from '../services/catalogService';
import { openStoreConversation } from '../services/messagingService';
import {
  listStoreOrders,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  updateStoreOrderStatus,
  type OrderRecord,
  type OrderStatus,
} from '../services/ordersService';
import { extractSubmissionError } from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './commercePages.css';

const STORE_ORDER_TABS: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'الكل' },
  { value: 'pending', label: ORDER_STATUS_LABELS.pending },
  { value: 'accepted', label: ORDER_STATUS_LABELS.accepted },
  { value: 'preparing', label: ORDER_STATUS_LABELS.preparing },
  { value: 'ready', label: ORDER_STATUS_LABELS.ready },
  { value: 'completed', label: ORDER_STATUS_LABELS.completed },
  { value: 'rejected', label: ORDER_STATUS_LABELS.rejected },
  { value: 'cancelled', label: ORDER_STATUS_LABELS.cancelled },
];

export function StoreOrdersPage() {
  const { activeStoreId, storeQuery } = useActiveStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'' | OrderStatus>('');
  const [rejectTarget, setRejectTarget] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['orders', 'store', activeStoreId, statusFilter],
    queryFn: () => listStoreOrders(activeStoreId!, statusFilter || undefined),
    enabled: Boolean(activeStoreId),
  });

  const pendingCountQuery = useQuery({
    queryKey: ['orders', 'store', activeStoreId, 'pending-count'],
    queryFn: () => listStoreOrders(activeStoreId!, 'pending'),
    enabled: Boolean(activeStoreId),
  });

  const statusMutation = useMutation({
    mutationFn: (vars: {
      orderId: number;
      status: OrderStatus;
      merchant_note?: string;
    }) =>
      updateStoreOrderStatus(activeStoreId!, vars.orderId, {
        status: vars.status,
        merchant_note: vars.merchant_note,
      }),
    onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({
        queryKey: ['orders', 'store', activeStoreId],
      });
      setRejectTarget(null);
      setRejectReason('');
      setBannerError(null);
      setBannerSuccess(
        `تم تحديث حالة الطلب إلى «${ORDER_STATUS_LABELS[vars.status]}».`,
      );
    },
    onError: (err) => {
      setBannerError(
        extractSubmissionError(err, 'تعذر تحديث حالة الطلب حاليًا.').message,
      );
    },
  });

  const chatMutation = useMutation({
    mutationFn: (order: OrderRecord) =>
      openStoreConversation(activeStoreId!, {
        customer_id: order.customer_id ?? 0,
        order_id: order.id,
      }),
    onSuccess: (conv) => {
      navigate(`/store/${activeStoreId}/messages?conversation=${conv.id}`);
    },
    onError: (err) => {
      setBannerError(
        extractSubmissionError(err, 'تعذر فتح المحادثة مع العميل حاليًا.').message,
      );
    },
  });

  if (!activeStoreId || storeQuery.isPending) {
    return <LoadingState label="جارٍ تحميل طلبات المتجر..." />;
  }

  const orders = ordersQuery.data ?? [];
  const pendingCount = pendingCountQuery.data?.length ?? 0;

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ClipboardOrdersIcon size={28} />
              <h1>
                إدارة طلبات المتجر
                {pendingCount > 0 ? (
                  <span
                    className="nataj-order-status-pill is-pending"
                    style={{ marginInlineStart: '0.6rem', fontSize: '0.85rem' }}
                  >
                    {pendingCount} قيد الانتظار
                  </span>
                ) : null}
              </h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton to={`/store/${activeStoreId}`} label="العودة للوحة المتجر" />
        </header>

        {bannerSuccess ? (
          <div className="form-banner-success" role="status">
            {bannerSuccess}
          </div>
        ) : null}

        {bannerError ? (
          <div className="form-banner-error" role="alert">
            {bannerError}
          </div>
        ) : null}

        <div className="nataj-status-filter-row" role="tablist">
          {STORE_ORDER_TABS.map((tab) => (
            <button
              key={tab.value || 'all'}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.value}
              className={
                statusFilter === tab.value
                  ? 'nataj-olive-pill'
                  : 'nataj-sage-pill'
              }
              onClick={() => setStatusFilter(tab.value)}
            >
              {tab.label}
              {tab.value === 'pending' && pendingCount > 0
                ? ` (${pendingCount})`
                : ''}
            </button>
          ))}
        </div>

        {ordersQuery.isPending ? (
          <LoadingState label="جارٍ تحميل الطلبات..." />
        ) : ordersQuery.isError ? (
          <ErrorState
            message="تعذر تحميل طلبات المتجر حاليًا."
            onRetry={() => void ordersQuery.refetch()}
          />
        ) : orders.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="لا توجد طلبات مطابقة"
              description="ستظهر هنا طلبات العملاء الواردة لمتجرك فور إرسالها."
            />
          </section>
        ) : (
          <div className="nataj-commerce-stack">
            {orders.map((order) => {
              const cur = formatCurrencyArabic(order.currency);
              return (
                <article key={order.id} className="nataj-commerce-card">
                  <div className="nataj-commerce-card-head">
                    <div>
                      <strong>طلب رقم {order.order_number}</strong>
                      <div style={{ fontSize: '0.86rem', color: '#5b6157' }}>
                        العميل: {order.customer_name || order.recipient_name || 'عميل'} •{' '}
                        {PAYMENT_METHOD_LABELS[order.payment_method]}
                      </div>
                    </div>
                    <span className={`nataj-order-status-pill is-${order.status}`}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </div>

                  <div>
                    {order.items.map((it) => (
                      <div
                        key={it.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.9rem',
                          padding: '0.25rem 0',
                        }}
                      >
                        <span>
                          {it.product_name} × {it.quantity}
                        </span>
                        <strong>
                          {Number(it.line_total).toLocaleString('en-US')} {cur}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#4b5046' }}>
                    <strong>التوصيل:</strong>{' '}
                    {[order.governorate_name, order.district_name, order.address_line]
                      .filter(Boolean)
                      .join(' — ') || '—'}
                  </p>

                  {order.payment_reference || order.payment_receipt ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.6rem',
                        fontSize: '0.86rem',
                        color: '#2f4329',
                      }}
                    >
                      {order.payment_reference ? (
                        <span>
                          <strong>مرجع الحوالة:</strong>{' '}
                          <span dir="ltr">{order.payment_reference}</span>
                        </span>
                      ) : null}
                      {order.payment_receipt ? (
                        <button
                          type="button"
                          className="nataj-sage-pill"
                          style={{ padding: '0.28rem 0.7rem', fontSize: '0.8rem' }}
                          onClick={() => setReceiptPreviewUrl(order.payment_receipt ?? null)}
                        >
                          معاينة إيصال التحويل البنكي
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {order.customer_note ? (
                    <p style={{ margin: 0, fontSize: '0.88rem' }}>
                      <strong>ملاحظة العميل:</strong> {order.customer_note}
                    </p>
                  ) : null}

                  <div className="nataj-cart-group-footer">
                    <strong style={{ color: '#1f4d1e', fontSize: '1.1rem' }}>
                      الإجمالي: {Number(order.total_amount).toLocaleString('en-US')}{' '}
                      {cur}
                    </strong>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {order.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            className="nataj-olive-pill"
                            disabled={statusMutation.isPending}
                            onClick={() =>
                              statusMutation.mutate({
                                orderId: order.id,
                                status: 'accepted',
                              })
                            }
                          >
                            قبول الطلب
                          </button>
                          <button
                            type="button"
                            className="nataj-sage-pill"
                            style={{ color: '#9e1c1c', borderColor: '#efb4b2' }}
                            disabled={statusMutation.isPending}
                            onClick={() => {
                              setRejectTarget(order);
                              setRejectReason('');
                            }}
                          >
                            رفض الطلب
                          </button>
                        </>
                      ) : null}

                      {order.status === 'accepted' ? (
                        <button
                          type="button"
                          className="nataj-olive-pill"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              orderId: order.id,
                              status: 'preparing',
                            })
                          }
                        >
                          بدء التحضير
                        </button>
                      ) : null}

                      {order.status === 'preparing' ? (
                        <button
                          type="button"
                          className="nataj-olive-pill"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              orderId: order.id,
                              status: 'ready',
                            })
                          }
                        >
                          جاهز للتسليم
                        </button>
                      ) : null}

                      {order.status === 'ready' ? (
                        <button
                          type="button"
                          className="nataj-olive-pill"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              orderId: order.id,
                              status: 'completed',
                            })
                          }
                        >
                          تم التسليم / إكمال الطلب
                        </button>
                      ) : null}

                      <button
                        type="button"
                        className="nataj-sage-pill"
                        disabled={chatMutation.isPending}
                        onClick={() => chatMutation.mutate(order)}
                      >
                        <ChatIcon size={16} />
                        <span>مراسلة العميل</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {rejectTarget ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setRejectTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-order-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '460px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="reject-order-heading">
                رفض الطلب {rejectTarget.order_number}
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setRejectTarget(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="form-field">
              <label htmlFor="reject_order_note">سبب الرفض (يظهر للعميل)</label>
              <textarea
                id="reject_order_note"
                rows={3}
                className="nataj-pill-input"
                style={{ borderRadius: '14px' }}
                placeholder="مثال: نفاد الكمية المطلوبة حاليًا..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.5rem',
                marginTop: '0.85rem',
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setRejectTarget(null)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="nataj-olive-pill"
                style={{ backgroundColor: '#b91c1c' }}
                disabled={statusMutation.isPending || !rejectReason.trim()}
                onClick={() =>
                  statusMutation.mutate({
                    orderId: rejectTarget.id,
                    status: 'rejected',
                    merchant_note: rejectReason.trim(),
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
        open={Boolean(receiptPreviewUrl)}
        images={
          receiptPreviewUrl
            ? [{ url: receiptPreviewUrl, alt: 'إيصال التحويل البنكي' }]
            : []
        }
        currentIndex={0}
        onChangeIndex={() => undefined}
        onClose={() => setReceiptPreviewUrl(null)}
      />
    </div>
  );
}
