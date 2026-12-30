import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useCart } from '../app/useCart';
import { PaymentsIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFields } from '../components/LocationFields';
import {
  formatCurrencyArabic,
  getProduct,
} from '../services/catalogService';
import {
  checkoutCart,
  createDirectOrder,
  PAYMENT_METHOD_LABELS,
  type OrderPaymentMethod,
} from '../services/ordersService';
import { listPublicOffers } from '../services/promotionsService';
import { listStorePaymentAccounts } from '../services/storeManagementService';
import { getStoreById } from '../services/storesService';
import type { Currency } from '../types/common';
import { extractSubmissionError } from '../utils/formErrors';
import './commercePages.css';

function formatAmount(raw: string | number): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return String(raw);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(
    num,
  );
}

export function CheckoutPage() {
  const { profile, user } = useAuth();
  const { cart, isLoading: cartLoading } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const mode = searchParams.get('mode') ?? 'cart';
  const isDirect = mode === 'direct';
  const isAllGroups = mode === 'all';
  const directProductId = Number(searchParams.get('productId') ?? 0);
  const directQuantity = Math.max(
    1,
    Number(searchParams.get('quantity') ?? searchParams.get('qty') ?? 1) || 1,
  );
  const paramStoreId = Number(searchParams.get('storeId') ?? 0);
  const paramCurrency = (searchParams.get('currency') as Currency | null) ?? null;

  const directProductQuery = useQuery({
    queryKey: ['catalog', 'product', directProductId],
    queryFn: () => getProduct(directProductId),
    enabled: isDirect && directProductId > 0,
  });

  const directStoreQuery = useQuery({
    queryKey: ['stores', 'detail', directProductQuery.data?.store_id],
    queryFn: () => getStoreById(directProductQuery.data!.store_id),
    enabled: isDirect && Boolean(directProductQuery.data?.store_id),
    retry: false,
  });

  const directOffersQuery = useQuery({
    queryKey: ['promotions', 'public-offers', 'checkout', directProductQuery.data?.store_id],
    queryFn: () => listPublicOffers({ store_id: directProductQuery.data?.store_id }),
    enabled: isDirect && Boolean(directProductQuery.data?.store_id),
    retry: false,
  });

  const activeDirectOffer = isDirect && directProductQuery.data
    ? (directOffersQuery.data?.results ?? []).find(
        (offer) =>
          offer.product_id === directProductQuery.data!.id &&
          offer.status === 'active',
      ) ?? null
    : null;
  const directUnitPrice = activeDirectOffer
    ? activeDirectOffer.discount_price
    : (directProductQuery.data?.price ?? '0');

  const targetGroup = !isDirect
    ? cart.groups.find(
        (g) =>
          (!paramStoreId || g.store_id === paramStoreId) &&
          (!paramCurrency || g.currency === paramCurrency),
      ) ?? cart.groups[0] ?? null
    : null;

  const uniqueStoreIds = isAllGroups
    ? Array.from(
        new Set(cart.groups.map((g) => g.store_id).filter((id) => id > 0)),
      )
    : [];
  const isMultiStoreBatch = isAllGroups && uniqueStoreIds.length > 1;

  const activeStoreId = isDirect
    ? (directProductQuery.data?.store_id ?? 0)
    : isMultiStoreBatch
      ? 0
      : (targetGroup?.store_id ?? 0);

  const directStoreSupportsBank = directStoreQuery.data
    ? Boolean(directStoreQuery.data.has_bank_transfer)
    : true;

  const rawSupportedMethods: OrderPaymentMethod[] = isDirect
    ? directProductQuery.data?.payment_options === 'both'
      ? directStoreSupportsBank
        ? ['cash_on_delivery', 'bank_transfer']
        : ['cash_on_delivery']
      : directProductQuery.data?.payment_options === 'bank_transfer'
        ? directStoreSupportsBank
          ? ['bank_transfer']
          : ['cash_on_delivery']
        : ['cash_on_delivery']
    : isAllGroups && cart.groups.length > 0
      ? (['cash_on_delivery', 'bank_transfer'] as OrderPaymentMethod[]).filter(
          (method) =>
            cart.groups.every((g) =>
              g.payment_options_supported.includes(method),
            ),
        )
      : (targetGroup?.payment_options_supported ?? ['cash_on_delivery']);

  // عند إتمام عدة متاجر دفعة واحدة، نمنع التحويل البنكي الموحّد لاختلاف الحسابات البنكية بين المتاجر
  const supportedMethods: OrderPaymentMethod[] = isMultiStoreBatch
    ? rawSupportedMethods.filter((m) => m !== 'bank_transfer')
    : rawSupportedMethods;

  const multiStorePaymentConflict =
    isMultiStoreBatch && supportedMethods.length === 0;

  const [governorateId, setGovernorateId] = useState<number>(
    profile?.governorateId ?? 0,
  );
  const [districtId, setDistrictId] = useState<number>(
    profile?.districtId ?? 0,
  );
  const [recipientName, setRecipientName] = useState<string>(
    profile?.fullName ?? user?.name ?? '',
  );
  const [addressLine, setAddressLine] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>(
    supportedMethods[0] ?? 'cash_on_delivery',
  );
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentReceipt, setPaymentReceipt] = useState<File | null>(null);
  const [customerNote, setCustomerNote] = useState('');
  const [copiedAccountId, setCopiedAccountId] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const effectivePaymentMethod: OrderPaymentMethod = supportedMethods.includes(
    paymentMethod,
  )
    ? paymentMethod
    : supportedMethods[0] ?? 'cash_on_delivery';

  const paymentAccountsQuery = useQuery({
    queryKey: ['store-payment-accounts', activeStoreId],
    queryFn: () => listStorePaymentAccounts(activeStoreId),
    enabled:
      Boolean(activeStoreId) && effectivePaymentMethod === 'bank_transfer',
    retry: false,
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const delivery_address = {
        ...(governorateId > 0 ? { governorate_id: governorateId } : {}),
        district_id: districtId,
        recipient_name: recipientName.trim(),
        address_line: addressLine.trim(),
      };

      if (isDirect) {
        const order = await createDirectOrder({
          product_id: directProductId,
          quantity: directQuantity,
          delivery_address,
          payment_method: effectivePaymentMethod,
          payment_reference: paymentReference.trim() || undefined,
          payment_receipt: paymentReceipt,
          customer_note: customerNote.trim() || undefined,
        });
        return [order];
      }

      return checkoutCart({
        ...(!isAllGroups && targetGroup
          ? { store_id: targetGroup.store_id, currency: targetGroup.currency }
          : {}),
        delivery_address,
        payment_method: effectivePaymentMethod,
        payment_reference: paymentReference.trim() || undefined,
        payment_receipt: paymentReceipt,
        customer_note: customerNote.trim() || undefined,
      });
    },
    onSuccess: async (orders) => {
      await queryClient.invalidateQueries({ queryKey: ['cart'] });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (orders.length === 1 && orders[0]?.id) {
        navigate(`/orders/${orders[0].id}`, {
          replace: true,
          state: {
            successMessage: `تم إرسال طلبك بنجاح! رقم الطلب: ${orders[0].order_number}`,
          },
        });
        return;
      }
      navigate('/orders', {
        replace: true,
        state: {
          successMessage: `تم إنشاء ${orders.length} طلبات بنجاح!`,
        },
      });
    },
    onError: (err) => {
      setSubmitError(
        extractSubmissionError(err, 'تعذر إتمام الطلب حاليًا، يرجى التحقق من البيانات.').message,
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (multiStorePaymentConflict) {
      setSubmitError(
        'لا يمكن إتمام هذه المتاجر دفعة واحدة لعدم وجود طريقة دفع مشتركة متاحة. يرجى العودة للسلة وإتمام كل متجر على حدة.',
      );
      return;
    }
    if (!recipientName.trim()) {
      setSubmitError('يرجى إدخال اسم المستلم.');
      return;
    }
    if (districtId <= 0) {
      setSubmitError('يرجى اختيار المحافظة والمديرية للتوصيل.');
      return;
    }
    if (!addressLine.trim()) {
      setSubmitError('يرجى إدخال العنوان التفصيلي للتوصيل.');
      return;
    }
    checkoutMutation.mutate();
  }

  if (isDirect && directProductQuery.isPending) {
    return <LoadingState label="جارٍ تجهيز تفاصيل الطلب المباشر..." />;
  }

  if (!isDirect && cartLoading) {
    return <LoadingState label="جارٍ تحميل ملخص السلة..." />;
  }

  if (isDirect && (directProductQuery.isError || !directProductQuery.data)) {
    return (
      <ErrorState
        message="تعذر تحميل المنتج المطلوب للطلب المباشر."
        onRetry={() => void directProductQuery.refetch()}
      />
    );
  }

  if (!isDirect && cart.groups.length === 0) {
    return (
      <div className="nataj-botanical-page">
        <BotanicalCorners />
        <main className="nataj-page-container">
          <EmptyState
            title="لا توجد منتجات لإتمام الطلب"
            description="أضف منتجات إلى سلة التسوق أولًا ثم عد لإتمام الطلب."
          />
        </main>
      </div>
    );
  }

  const directProd = directProductQuery.data;
  const activeGroups = isDirect
    ? []
    : isAllGroups
      ? cart.groups
      : targetGroup
        ? [targetGroup]
        : [];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <PaymentsIcon size={28} />
              <h1>إتمام الطلب</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton
            fallbackTo={isDirect ? `/products/${directProductId}` : '/cart'}
            label="العودة"
          />
        </header>

        {submitError ? (
          <div className="form-banner-error" role="alert">
            {submitError}
          </div>
        ) : null}

        <div className="nataj-checkout-grid">
          <form
            className="nataj-commerce-card"
            onSubmit={handleSubmit}
            noValidate
          >
            <div className="nataj-commerce-card-head">
              <h2>1. عنوان التوصيل</h2>
            </div>

            <div className="form-stack">
              <LocationFields
                governorateId={governorateId}
                districtId={districtId}
                disabled={checkoutMutation.isPending}
                onGovernorateChange={(nextGov) => {
                  setGovernorateId(nextGov);
                  setDistrictId(0);
                }}
                onDistrictChange={setDistrictId}
              />

              <div className="form-field">
                <label htmlFor="checkout_recipient">اسم المستلم</label>
                <input
                  id="checkout_recipient"
                  type="text"
                  className="nataj-pill-input"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="checkout_address">العنوان التفصيلي</label>
                <input
                  id="checkout_address"
                  type="text"
                  className="nataj-pill-input"
                  placeholder="الحي، الشارع، أقرب معلم..."
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="nataj-commerce-card-head" style={{ marginTop: '0.5rem' }}>
              <h2>2. طريقة الدفع</h2>
            </div>

            <div className="form-stack">
              {isMultiStoreBatch ? (
                <div
                  className={
                    multiStorePaymentConflict
                      ? 'form-banner-error'
                      : 'form-banner-info'
                  }
                  role={multiStorePaymentConflict ? 'alert' : 'status'}
                >
                  {multiStorePaymentConflict
                    ? 'تتضمن سلتك عدة متاجر لا تشترك في طريقة «الدفع عند الاستلام» ولا يمكن توحيد التحويل البنكي بين حسابات متاجر مختلفة. يرجى العودة للسلة وإتمام كل متجر على حدة.'
                    : 'ملاحظة: لأن طلبك يضم عدة متاجر مختلفة، يُتاح الدفع عند الاستلام فقط للطلب الموحّد. لاستخدام التحويل البنكي، أتمم طلب كل متجر على حدة من السلة.'}
                </div>
              ) : null}

              {supportedMethods.map((method) => (
                <label
                  key={method}
                  className={`nataj-payment-choice-card${effectivePaymentMethod === method ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    checked={effectivePaymentMethod === method}
                    onChange={() => setPaymentMethod(method)}
                  />
                  <div>
                    <strong>{PAYMENT_METHOD_LABELS[method]}</strong>
                    <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: '#5b6157' }}>
                      {method === 'cash_on_delivery'
                        ? 'ادفع نقدًا عند استلام طلبك من الأسرة المنتجة.'
                        : 'حوّل المبلغ إلى أحد حسابات المتجر البنكية وأرفق المرجع أو الإيصال.'}
                    </p>
                  </div>
                </label>
              ))}

              {effectivePaymentMethod === 'bank_transfer' ? (
                <div className="nataj-bank-account-box">
                  <strong>حسابات الدفع البنكية للمتجر:</strong>
                  {paymentAccountsQuery.isPending ? (
                    <span>جارٍ تحميل حسابات المتجر...</span>
                  ) : (paymentAccountsQuery.data ?? []).length === 0 ? (
                    <span style={{ color: '#6b7166', fontSize: '0.86rem' }}>
                      يمكنك التنسيق مع المتجر بعد إرسال الطلب للحصول على رقم الحساب.
                    </span>
                  ) : (
                    (paymentAccountsQuery.data ?? [])
                      .filter((acc) => acc.is_active)
                      .map((acc) => (
                        <div
                          key={acc.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.6rem',
                            padding: '0.5rem 0.65rem',
                            borderRadius: '10px',
                            backgroundColor: '#ffffff',
                            border: '1px solid #d7e3cf',
                          }}
                        >
                          <div>
                            <strong>{acc.provider_name}</strong> — {acc.account_name}
                            <div dir="ltr" style={{ fontWeight: 700, color: '#244b22' }}>
                              {acc.account_number}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="nataj-sage-pill"
                            style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                            onClick={() => {
                              void navigator.clipboard?.writeText(acc.account_number);
                              setCopiedAccountId(acc.id);
                              window.setTimeout(() => setCopiedAccountId(null), 1800);
                            }}
                          >
                            {copiedAccountId === acc.id ? 'تم النسخ ✓' : 'نسخ'}
                          </button>
                        </div>
                      ))
                  )}

                  <div className="form-field">
                    <label htmlFor="payment_ref">رقم مرجع الحوالة (اختياري)</label>
                    <input
                      id="payment_ref"
                      type="text"
                      className="nataj-pill-input"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="payment_receipt">صورة إيصال التحويل (اختياري)</label>
                    <input
                      id="payment_receipt"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) =>
                        setPaymentReceipt(e.target.files?.[0] ?? null)
                      }
                    />
                  </div>
                </div>
              ) : null}

              <div className="form-field">
                <label htmlFor="checkout_note">ملاحظة للمتجر (اختياري)</label>
                <textarea
                  id="checkout_note"
                  rows={3}
                  className="nataj-pill-input"
                  style={{ borderRadius: '14px' }}
                  placeholder="أي تفاصيل إضافية حول التجهيز أو وقت الاستلام..."
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              className="nataj-olive-pill"
              disabled={checkoutMutation.isPending || multiStorePaymentConflict}
              style={{ width: '100%', justifyContent: 'center', padding: '0.85rem' }}
            >
              {checkoutMutation.isPending
                ? 'جارٍ إرسال الطلب...'
                : 'تأكيد وإرسال الطلب'}
            </button>
          </form>

          {/* Order Summary Sidebar */}
          <aside className="nataj-commerce-card" aria-label="ملخص الطلب">
            <div className="nataj-commerce-card-head">
              <h2>ملخص الأصناف</h2>
            </div>

            {isDirect && directProd ? (
              <>
                <div className="nataj-cart-item-row">
                  <img
                    src={
                      directProd.primary_thumbnail ||
                      directProd.primary_image ||
                      '/images/hero-banner.jpg'
                    }
                    alt={directProd.name}
                    className="nataj-cart-item-thumb"
                  />
                  <div className="nataj-cart-item-info">
                    <strong>{directProd.name}</strong>
                    <span style={{ fontSize: '0.84rem', color: '#5b6157' }}>
                      {directProd.store_name} • الكمية: {directQuantity}
                    </span>
                    <span className="nataj-cart-item-price">
                      {formatAmount(
                        (Number(directUnitPrice) || 0) * directQuantity,
                      )}{' '}
                      {formatCurrencyArabic(directProd.currency)}
                      {activeDirectOffer ? (
                        <span
                          style={{
                            marginInlineStart: '0.45rem',
                            textDecoration: 'line-through',
                            color: '#7a8076',
                            fontSize: '0.82rem',
                          }}
                        >
                          {formatAmount(
                            (Number(activeDirectOffer.original_price) || 0) *
                              directQuantity,
                          )}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </div>
                <div className="nataj-cart-group-footer">
                  <strong>الإجمالي النهائي</strong>
                  <strong style={{ color: '#1f4d1e', fontSize: '1.15rem' }}>
                    {formatAmount(
                      (Number(directUnitPrice) || 0) * directQuantity,
                    )}{' '}
                    {formatCurrencyArabic(directProd.currency)}
                  </strong>
                </div>
              </>
            ) : (
              activeGroups.map((group) => {
                const cur = formatCurrencyArabic(group.currency);
                return (
                  <div
                    key={`${group.store_id}-${group.currency}`}
                    style={{
                      paddingBottom: '0.75rem',
                      borderBottom: '1px solid #efeae0',
                    }}
                  >
                    <strong style={{ color: '#2f4329', display: 'block', marginBottom: '0.4rem' }}>
                      {group.store_name} ({cur})
                    </strong>
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.88rem',
                          marginBottom: '0.25rem',
                        }}
                      >
                        <span>
                          {item.product_name} × {item.quantity}
                        </span>
                        <strong>
                          {formatAmount(item.line_total)} {cur}
                        </strong>
                      </div>
                    ))}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '0.45rem',
                        color: '#1f4d1e',
                      }}
                    >
                      <span>الإجمالي:</span>
                      <strong>
                        {formatAmount(group.subtotal)} {cur}
                      </strong>
                    </div>
                  </div>
                );
              })
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
