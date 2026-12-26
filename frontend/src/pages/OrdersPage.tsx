import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ClipboardOrdersIcon, StoreIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic } from '../services/catalogService';
import {
  listMyOrders,
  ORDER_STATUS_LABELS,
  type OrderStatus,
} from '../services/ordersService';
import './commercePages.css';

const STATUS_TABS: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'الكل' },
  { value: 'pending', label: ORDER_STATUS_LABELS.pending },
  { value: 'accepted', label: ORDER_STATUS_LABELS.accepted },
  { value: 'preparing', label: ORDER_STATUS_LABELS.preparing },
  { value: 'ready', label: ORDER_STATUS_LABELS.ready },
  { value: 'completed', label: ORDER_STATUS_LABELS.completed },
  { value: 'rejected', label: ORDER_STATUS_LABELS.rejected },
  { value: 'cancelled', label: ORDER_STATUS_LABELS.cancelled },
];

export function OrdersPage() {
  const location = useLocation();
  const successMessage =
    (location.state as { successMessage?: string } | null)?.successMessage ??
    null;
  const [statusFilter, setStatusFilter] = useState<'' | OrderStatus>('');

  const ordersQuery = useQuery({
    queryKey: ['orders', 'my', statusFilter],
    queryFn: () => listMyOrders(statusFilter || undefined),
  });

  const orders = ordersQuery.data ?? [];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ClipboardOrdersIcon size={28} />
              <h1>طلباتي</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton fallbackTo="/profile" label="العودة" />
        </header>

        {successMessage ? (
          <div className="form-banner-success" role="status">
            {successMessage}
          </div>
        ) : null}

        <div
          className="nataj-status-filter-row"
          role="tablist"
          aria-label="تصفية الطلبات حسب الحالة"
        >
          {STATUS_TABS.map((tab) => (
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
            </button>
          ))}
        </div>

        {ordersQuery.isPending ? (
          <LoadingState label="جارٍ تحميل طلباتك..." />
        ) : ordersQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة الطلبات حاليًا."
            onRetry={() => void ordersQuery.refetch()}
          />
        ) : orders.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="لا توجد طلبات في هذه الحالة"
              description="يمكنك استكشاف منتجات الأسر المنتجة وتقديم طلبك الأول بسهولة."
            />
          </section>
        ) : (
          <div className="nataj-commerce-stack">
            {orders.map((order) => (
              <article key={order.id} className="nataj-commerce-card">
                <div className="nataj-commerce-card-head">
                  <div>
                    <strong style={{ color: '#2f4329', fontSize: '1.02rem' }}>
                      طلب رقم {order.order_number}
                    </strong>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        color: '#5b6157',
                        fontSize: '0.86rem',
                        marginTop: '0.2rem',
                      }}
                    >
                      <StoreIcon size={15} />
                      <span>{order.store_name}</span>
                      <span>•</span>
                      <span>
                        {order.created_at
                          ? new Date(order.created_at).toLocaleDateString('ar-YE')
                          : ''}
                      </span>
                    </div>
                  </div>
                  <span className={`nataj-order-status-pill is-${order.status}`}>
                    {ORDER_STATUS_LABELS[order.status]}
                  </span>
                </div>

                <div className="nataj-cart-group-footer" style={{ borderTop: 'none', paddingTop: 0 }}>
                  <div>
                    <span style={{ color: '#5b6157' }}>الإجمالي: </span>
                    <strong style={{ color: '#1f4d1e', fontSize: '1.08rem' }}>
                      {Number(order.total_amount).toLocaleString('en-US')}{' '}
                      {formatCurrencyArabic(order.currency)}
                    </strong>
                  </div>

                  <Link
                    to={`/orders/${order.id}`}
                    className="nataj-olive-pill"
                    style={{ padding: '0.45rem 1rem', fontSize: '0.88rem' }}
                  >
                    عرض التفاصيل
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
