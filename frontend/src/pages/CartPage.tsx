import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useCart } from '../app/useCart';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  CartIcon,
  StoreIcon,
  TrashIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic } from '../services/catalogService';
import './commercePages.css';

function formatAmount(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(
    num,
  );
}

export function CartPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const {
    cart,
    isLoading,
    isError,
    refetch,
    updateItemQuantity,
    removeItem,
    clearAll,
    isMutating,
  } = useCart();

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function goToCheckout(path: string) {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: path } } });
      return;
    }
    navigate(path);
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <CartIcon size={28} />
              <h1>سلة التسوق ({cart.total_items_count})</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {cart.groups.length > 0 ? (
              <button
                type="button"
                className="nataj-sage-pill"
                disabled={isMutating}
                onClick={() => setConfirmClearOpen(true)}
              >
                <TrashIcon size={16} />
                <span>تفريغ السلة</span>
              </button>
            ) : null}
            <BackButton fallbackTo="/products" label="العودة للتسوق" />
          </div>
        </header>

        {!isAuthenticated && cart.items.length > 0 ? (
          <div className="nataj-guest-sync-banner" role="status">
            <p>
              سلتك محفوظة على هذا الجهاز — سجّل دخولك لإتمام الطلب ومزامنتها
              تلقائيًا مع حسابك.
            </p>
            <Link
              to="/login"
              state={{ from: { pathname: '/cart' } }}
              className="btn-primary"
            >
              تسجيل الدخول
            </Link>
          </div>
        ) : null}

        {actionError ? (
          <div className="form-banner-error" role="alert">
            {actionError}
          </div>
        ) : null}

        {isLoading ? (
          <LoadingState label="جارٍ تحميل سلة التسوق..." />
        ) : isError ? (
          <ErrorState
            message="تعذر تحميل سلة التسوق حاليًا."
            onRetry={() => void refetch()}
          />
        ) : cart.groups.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="سلة التسوق فارغة حاليًا"
              description="تصفّح منتجات الأسر المنتجة وأضف ما يعجبك إلى السلة."
            />
            <div style={{ textAlign: 'center' }}>
              <Link to="/products" className="nataj-olive-pill">
                استكشاف المنتجات
              </Link>
            </div>
          </section>
        ) : (
          <>
            {cart.groups.length > 1 ? (
              <div
                className="nataj-commerce-card"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  backgroundColor: '#f3f8ef',
                  borderColor: '#b5caaa',
                }}
              >
                <div>
                  <strong style={{ color: '#1f4d1e' }}>
                    تم فصل سلتك تلقائيًا إلى {cart.groups.length} مجموعات حسب
                    المتجر والعملة
                  </strong>
                  <p style={{ margin: '0.2rem 0 0', color: '#4b5046', fontSize: '0.88rem' }}>
                    يمكنك إتمام كل متجر على حدة أو إرسال جميع الطلبات دفعة واحدة
                    كطلبات منفصلة دون خلط العملات.
                  </p>
                </div>
                <button
                  type="button"
                  className="nataj-olive-pill"
                  onClick={() => goToCheckout('/checkout?mode=all')}
                >
                  إتمام كل الطلبات ({cart.groups.length})
                </button>
              </div>
            ) : null}

            {cart.groups.map((group) => {
              const curLabel = formatCurrencyArabic(group.currency);
              const storePath = group.store_username
                ? `/stores/@${group.store_username.replace(/^@/, '')}`
                : `/stores/${group.store_id}`;
              return (
                <section
                  key={`${group.store_id}-${group.currency}`}
                  className="nataj-commerce-card"
                  aria-label={`مجموعة ${group.store_name} (${curLabel})`}
                >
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
                        fontSize: '1.05rem',
                      }}
                    >
                      <StoreIcon size={19} />
                      <span>{group.store_name}</span>
                    </Link>
                    <span className="status-badge active">{curLabel}</span>
                  </div>

                  <div>
                    {group.items.map((item) => (
                      <div key={item.id} className="nataj-cart-item-row">
                        <img
                          src={item.product_image || '/images/hero-banner.jpg'}
                          alt={item.product_name}
                          className="nataj-cart-item-thumb"
                        />

                        <div className="nataj-cart-item-info">
                          <Link
                            to={`/products/${item.product_id}`}
                            style={{ color: 'inherit', textDecoration: 'none' }}
                          >
                            <strong>{item.product_name}</strong>
                          </Link>
                          <span className="nataj-cart-item-price">
                            {formatAmount(item.effective_price)} {curLabel}
                            {item.has_active_offer ? (
                              <span
                                style={{
                                  marginInlineStart: '0.45rem',
                                  textDecoration: 'line-through',
                                  color: '#7a8076',
                                  fontWeight: 600,
                                  fontSize: '0.82rem',
                                }}
                              >
                                {formatAmount(item.unit_price)}
                              </span>
                            ) : null}
                          </span>
                        </div>

                        <div className="nataj-qty-stepper">
                          <button
                            type="button"
                            aria-label={`إنقاص كمية ${item.product_name}`}
                            disabled={isMutating || item.quantity <= 1}
                            onClick={() => {
                              setActionError(null);
                              void updateItemQuantity(
                                item.id,
                                item.product_id,
                                item.quantity - 1,
                              ).catch(() =>
                                setActionError('تعذر تحديث الكمية حاليًا.'),
                              );
                            }}
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            aria-label={`زيادة كمية ${item.product_name}`}
                            disabled={
                              isMutating ||
                              item.quantity >= item.available_quantity
                            }
                            onClick={() => {
                              setActionError(null);
                              void updateItemQuantity(
                                item.id,
                                item.product_id,
                                item.quantity + 1,
                              ).catch(() =>
                                setActionError('تعذر تحديث الكمية حاليًا.'),
                              );
                            }}
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          className="nataj-trash-icon-btn"
                          aria-label={`حذف ${item.product_name} من السلة`}
                          disabled={isMutating}
                          onClick={() => {
                            setActionError(null);
                            void removeItem(item.id, item.product_id).catch(
                              () => setActionError('تعذر حذف العنصر حاليًا.'),
                            );
                          }}
                        >
                          <TrashIcon size={17} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="nataj-cart-group-footer">
                    <div>
                      <span style={{ color: '#5b6157', fontSize: '0.9rem' }}>
                        المجموع الفرعي ({group.items_count} قطعة):{' '}
                      </span>
                      <strong style={{ color: '#1f4d1e', fontSize: '1.15rem' }}>
                        {formatAmount(group.subtotal)} {curLabel}
                      </strong>
                    </div>

                    <button
                      type="button"
                      className="nataj-olive-pill"
                      onClick={() =>
                        goToCheckout(
                          `/checkout?storeId=${group.store_id}&currency=${group.currency}`,
                        )
                      }
                    >
                      إتمام طلب هذا المتجر
                    </button>
                  </div>
                </section>
              );
            })}
          </>
        )}
      </main>

      <ActionConfirmModal
        isOpen={confirmClearOpen}
        title="تفريغ سلة التسوق"
        description="هل تريد حذف جميع العناصر من سلة التسوق؟"
        confirmLabel="تفريغ السلة"
        cancelLabel="تراجع"
        danger
        isPending={isMutating}
        onConfirm={() => {
          void clearAll().finally(() => setConfirmClearOpen(false));
        }}
        onClose={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
