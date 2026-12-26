import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  ChatIcon,
  ClipboardOrdersIcon,
  StoreIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { ImageLightbox } from '../components/ImageLightbox';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic } from '../services/catalogService';
import { createOrOpenConversation } from '../services/messagingService';
import {
  cancelOrder,
  getOrderById,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../services/ordersService';
import { extractSubmissionError } from '../utils/formErrors';
import './commercePages.css';

export function OrderDetailsPage() {
  const { orderId } = useParams();
  const parsedOrderId = Number(orderId);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const initialSuccess =
    (location.state as { successMessage?: string } | null)?.successMessage ??
    null;

  const [bannerSuccess, setBannerSuccess] = useState<string | null>(
    initialSuccess,
  );
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const orderQuery = useQuery({
    queryKey: ['orders', 'detail', parsedOrderId],
    queryFn: () => getOrderById(parsedOrderId),
    enabled: Number.isInteger(parsedOrderId) && parsedOrderId > 0,
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelOrder(parsedOrderId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      setConfirmCancelOpen(false);
      setBannerSuccess('تم إلغاء الطلب بنجاح.');
      setBannerError(null);
    },
    onError: (err) => {
      setBannerError(
        extractSubmissionError(err, 'تعذر إلغاء الطلب حاليًا.').message,
      );
      setConfirmCancelOpen(false);
    },
  });

  const chatMutation = useMutation({
    mutationFn: (storeId: number) =>
      createOrOpenConversation({ store_id: storeId, order_id: parsedOrderId }),
    onSuccess: (conv) => {
      navigate(`/messages?conversation=${conv.id}`);
    },
    onError: (err) => {
      setBannerError(
        extractSubmissionError(err, 'تعذر فتح المحادثة مع المتجر حاليًا.').message,
      );
    },
  });

  if (orderQuery.isPending) {
    return <LoadingState label="جارٍ تحميل تفاصيل الطلب..." />;
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل تفاصيل الطلب المطلوب."
        onRetry={() => void orderQuery.refetch()}
      />
    );
  }

  const order = orderQuery.data;
  const curLabel = formatCurrencyArabic(order.currency);
  const storePath = order.store_username
    ? `/stores/@${order.store_username.replace(/^@/, '')}`
    : `/stores/${order.store_id}`;

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ClipboardOrdersIcon size={28} />
              <h1>تفاصيل الطلب {order.order_number}</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton fallbackTo="/orders" label="العودة لطلباتي" />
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

        <section className="nataj-commerce-card">
          <div className="nataj-commerce-card-head">
            <Link
              to={storePath}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                color: '#2f4329',
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              <StoreIcon size={19} />
              <span>{order.store_name}</span>
            </Link>
            <span className={`nataj-order-status-pill is-${order.status}`}>
              {ORDER_STATUS_LABELS[order.status]}
            </span>
          </div>

          <div>
            {order.items.map((item) => (
              <div key={item.id} className="nataj-cart-item-row">
                <img
                  src={item.product_image || '/images/hero-banner.jpg'}
                  alt={item.product_name}
                  className="nataj-cart-item-thumb"
                />
                <div className="nataj-cart-item-info">
                  <strong>{item.product_name}</strong>
                  <span style={{ color: '#5b6157', fontSize: '0.86rem' }}>
                    الكمية: {item.quantity} ×{' '}
                    {Number(item.unit_price).toLocaleString('en-US')} {curLabel}
                  </span>
                </div>
                <strong style={{ color: '#1f4d1e' }}>
                  {Number(item.line_total).toLocaleString('en-US')} {curLabel}
                </strong>
              </div>
            ))}
          </div>

          <div className="nataj-cart-group-footer">
            <strong>الإجمالي النهائي</strong>
            <strong style={{ color: '#1f4d1e', fontSize: '1.2rem' }}>
              {Number(order.total_amount).toLocaleString('en-US')} {curLabel}
            </strong>
          </div>
        </section>

        <section className="nataj-commerce-card">
          <div className="nataj-commerce-card-head">
            <h2>بيانات التوصيل والدفع</h2>
          </div>

          <p style={{ margin: 0 }}>
            <strong>المستلم:</strong> {order.recipient_name || '—'} •{' '}
            <strong>الجوال:</strong>{' '}
            <span dir="ltr">{order.phone || '—'}</span>
          </p>
          <p style={{ margin: 0 }}>
            <strong>العنوان:</strong>{' '}
            {[order.governorate_name, order.district_name, order.address_line]
              .filter(Boolean)
              .join(' — ') || '—'}
          </p>
          <p style={{ margin: 0 }}>
            <strong>طريقة الدفع:</strong>{' '}
            {PAYMENT_METHOD_LABELS[order.payment_method]}
            {order.payment_reference
              ? ` • مرجع الحوالة: ${order.payment_reference}`
              : ''}
          </p>

          {order.payment_receipt ? (
            <div>
              <button
                type="button"
                className="nataj-sage-pill"
                onClick={() => setReceiptOpen(true)}
              >
                معاينة إيصال التحويل البنكي
              </button>
            </div>
          ) : null}

          {order.customer_note ? (
            <p style={{ margin: 0 }}>
              <strong>ملاحظتك للمتجر:</strong> {order.customer_note}
            </p>
          ) : null}

          {order.merchant_note ? (
            <p
              style={{
                margin: 0,
                padding: '0.6rem 0.85rem',
                borderRadius: '12px',
                backgroundColor: '#faf6ee',
                border: '1px solid #dfd0b6',
              }}
            >
              <strong>ملاحظة المتجر:</strong> {order.merchant_note}
            </p>
          ) : null}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.35rem' }}>
            <button
              type="button"
              className="nataj-olive-pill"
              disabled={chatMutation.isPending}
              onClick={() => chatMutation.mutate(order.store_id)}
            >
              <ChatIcon size={18} />
              <span>مراسلة المتجر حول هذا الطلب</span>
            </button>

            {order.status === 'pending' ? (
              <button
                type="button"
                className="nataj-sage-pill"
                style={{ color: '#9e1c1c', borderColor: '#efb4b2' }}
                onClick={() => setConfirmCancelOpen(true)}
              >
                إلغاء الطلب
              </button>
            ) : null}
          </div>
        </section>
      </main>

      <ActionConfirmModal
        isOpen={confirmCancelOpen}
        title="تأكيد إلغاء الطلب"
        description={`هل تريد إلغاء الطلب رقم ${order.order_number}؟ لا يمكن التراجع عن الإلغاء بعد تأكيده.`}
        confirmLabel="تأكيد الإلغاء"
        cancelLabel="تراجع"
        danger
        isPending={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
        onClose={() => setConfirmCancelOpen(false)}
      />

      {order.payment_receipt ? (
        <ImageLightbox
          open={receiptOpen}
          images={[
            {
              url: order.payment_receipt,
              alt: `إيصال الدفع للطلب ${order.order_number}`,
              filename: `receipt-${order.order_number}.jpg`,
            },
          ]}
          currentIndex={0}
          onClose={() => setReceiptOpen(false)}
          ariaLabel="معاينة إيصال التحويل البنكي"
        />
      ) : null}
    </div>
  );
}
