import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckIcon, MegaphoneIcon, TagIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { offerFormSchema } from '../schemas/promotionsSchemas';
import { formatCurrencyArabic, listMyProducts } from '../services/catalogService';
import {
  addProductToActiveCampaign,
  createOffer,
  getActiveCampaign,
  listMyOffers,
  removeProductFromActiveCampaign,
  updateOffer,
} from '../services/promotionsService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

function toDateInputValue(iso: string | undefined): string {
  if (!iso) {
    return '';
  }
  return iso.slice(0, 10);
}

function toIsoStartOfDay(dateStr: string): string {
  return dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`;
}

function toIsoEndOfDay(dateStr: string): string {
  return dateStr.includes('T') ? dateStr : `${dateStr}T23:59:59Z`;
}

export function StoreOfferFormPage() {
  const { storeId, offerId } = useParams();
  const activeStoreId = Number(storeId);
  const editingOfferId = offerId ? Number(offerId) : null;
  const isEditing = Boolean(editingOfferId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [draftProductId, setDraftProductId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [draftDiscountPrice, setDraftDiscountPrice] = useState<string | null>(null);
  const [draftQuantityLimit, setDraftQuantityLimit] = useState<string | null>(null);
  const [draftStartsAt, setDraftStartsAt] = useState<string | null>(null);
  const [draftEndsAt, setDraftEndsAt] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [joinActiveCampaign, setJoinActiveCampaign] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const productsQuery = useQuery({
    queryKey: ['catalog', 'my-products', activeStoreId],
    queryFn: () => listMyProducts({ store_id: activeStoreId }),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0,
  });

  const myOffersQuery = useQuery({
    queryKey: ['promotions', 'my-offers', activeStoreId],
    queryFn: () => listMyOffers({ store_id: activeStoreId }),
    enabled: isEditing && Boolean(activeStoreId),
  });

  const activeCampaignQuery = useQuery({
    queryKey: ['promotions', 'active-campaign'],
    queryFn: getActiveCampaign,
    retry: false,
  });

  const existingOffer = isEditing
    ? (myOffersQuery.data?.results ?? []).find((o) => o.id === editingOfferId)
    : undefined;

  const storeProducts = productsQuery.data?.results ?? [];
  const selectedProductIdStr =
    draftProductId ??
    (existingOffer ? String(existingOffer.product_id) : '');
  const selectedProduct = storeProducts.find(
    (p) => String(p.id) === selectedProductIdStr,
  );

  const originalPrice =
    selectedProduct?.price ?? existingOffer?.original_price ?? '';
  const currency =
    selectedProduct?.currency ?? existingOffer?.currency ?? 'YER';
  const offerTitle =
    draftTitle ??
    existingOffer?.title ??
    (selectedProduct ? `عرض خاص: ${selectedProduct.name}` : '');
  const discountPrice =
    draftDiscountPrice ?? existingOffer?.discount_price ?? '';
  const quantityLimit =
    draftQuantityLimit ??
    (existingOffer?.quantity_limit ? String(existingOffer.quantity_limit) : '');
  const startsAt =
    draftStartsAt ?? toDateInputValue(existingOffer?.starts_at);
  const endsAt =
    draftEndsAt ?? toDateInputValue(existingOffer?.ends_at);
  const description =
    draftDescription ?? existingOffer?.description ?? '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsedQtyLimit = quantityLimit.trim()
      ? Number(quantityLimit.trim())
      : null;

    const parsed = offerFormSchema.safeParse({
      product_id: Number(selectedProductIdStr),
      title: offerTitle.trim() || (selectedProduct ? `عرض ${selectedProduct.name}` : ''),
      original_price: originalPrice,
      discount_price: discountPrice.trim(),
      currency,
      quantity_limit: parsedQtyLimit,
      starts_at: startsAt ? toIsoStartOfDay(startsAt) : '',
      ends_at: endsAt ? toIsoEndOfDay(endsAt) : '',
      description: description.trim() || undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && editingOfferId) {
        await updateOffer(editingOfferId, {
          title: parsed.data.title,
          original_price: parsed.data.original_price,
          currency: parsed.data.currency,
          discount_price: parsed.data.discount_price,
          quantity_limit: parsed.data.quantity_limit ?? null,
          starts_at: parsed.data.starts_at,
          ends_at: parsed.data.ends_at,
          description: parsed.data.description,
        });
      } else {
        await createOffer({
          product_id: parsed.data.product_id,
          title: parsed.data.title,
          original_price: parsed.data.original_price,
          currency: parsed.data.currency,
          discount_price: parsed.data.discount_price,
          quantity_limit: parsed.data.quantity_limit ?? null,
          starts_at: parsed.data.starts_at,
          ends_at: parsed.data.ends_at,
          description: parsed.data.description,
        });
      }

      if (activeCampaignQuery.data) {
        if (joinActiveCampaign) {
          await addProductToActiveCampaign(parsed.data.product_id);
        } else if (isEditing) {
          await removeProductFromActiveCampaign(parsed.data.product_id).catch(
            () => undefined,
          );
        }
      }

      await queryClient.invalidateQueries({ queryKey: ['promotions'] });
      navigate(`/store/${activeStoreId}/offers`);
    } catch (err) {
      const extracted = extractSubmissionError(
        err,
        'تعذر حفظ بيانات العرض. تأكد من المدخلات.',
      );
      setSubmitError(extracted.message);
      setFieldErrors(extracted.fieldErrors);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (productsQuery.isPending || (isEditing && myOffersQuery.isPending)) {
    return (
      <div className="nataj-subpage-shell">
        <div className="nataj-subpage-container">
          <LoadingState label="جاري تحميل بيانات النموذج..." />
        </div>
      </div>
    );
  }

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <div className="nataj-pdp-header">
          <div className="nataj-product-card-meta">
            <TagIcon size={24} />
            <h1>{isEditing ? 'تعديل العرض' : 'إضافة عرض جديد'}</h1>
          </div>
          <BackButton fallbackTo={`/store/${activeStoreId}/offers`} />
        </div>

        {storeProducts.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="أضف منتجًا قبل إنشاء العرض"
              description="العروض تُربط بمنتجات متجرك الموجودة مسبقًا. أضف منتجًا أولًا ثم أنشئ العرض عليه."
            />
            <div className="nataj-empty-action-row">
              <Link to={`/store/${activeStoreId}/products/new`} className="btn-primary">
                إضافة منتج جديد
              </Link>
            </div>
          </div>
        ) : (
          <form className="nataj-product-form" onSubmit={handleSubmit} noValidate>
            <div className="nataj-form-section-card">
              <div className="nataj-form-field">
                <label htmlFor="offer-product-select">اختر المنتج المشمول بالعرض *</label>
                <select
                  id="offer-product-select"
                  disabled={isEditing}
                  value={selectedProductIdStr}
                  onChange={(event) => setDraftProductId(event.target.value)}
                >
                  <option value="">-- اختاري المنتج --</option>
                  {storeProducts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.price} {formatCurrencyArabic(item.currency)})
                    </option>
                  ))}
                </select>
                {fieldErrors.product_id ? (
                  <span className="field-error">{fieldErrors.product_id}</span>
                ) : null}
              </div>

              <div className="nataj-form-field">
                <label htmlFor="offer-title-input">عنوان العرض *</label>
                <input
                  id="offer-title-input"
                  type="text"
                  placeholder="مثال: عرض نهاية الأسبوع"
                  value={offerTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                />
                {fieldErrors.title ? (
                  <span className="field-error">{fieldErrors.title}</span>
                ) : null}
              </div>

              <div className="nataj-form-field">
                <label htmlFor="offer-original-price">السعر الأصلي (تلقائي من المنتج)</label>
                <input
                  id="offer-original-price"
                  type="text"
                  readOnly
                  value={
                    originalPrice
                      ? `${originalPrice} ${formatCurrencyArabic(currency)}`
                      : 'اختر منتجًا لعرض سعره الأصلي'
                  }
                />
              </div>

              <div className="nataj-product-price-split">
                <div className="nataj-form-field">
                  <label htmlFor="offer-discount-price">السعر بعد الخصم *</label>
                  <input
                    id="offer-discount-price"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="مثال: 2200"
                    value={discountPrice}
                    onChange={(event) => setDraftDiscountPrice(event.target.value)}
                  />
                  {fieldErrors.discount_price ? (
                    <span className="field-error">{fieldErrors.discount_price}</span>
                  ) : null}
                </div>

                <div className="nataj-form-field">
                  <label htmlFor="offer-quantity-limit">الكمية المخصصة للعرض (اختياري)</label>
                  <input
                    id="offer-quantity-limit"
                    type="number"
                    min="1"
                    placeholder="مثال: 15"
                    value={quantityLimit}
                    onChange={(event) => setDraftQuantityLimit(event.target.value)}
                  />
                  {fieldErrors.quantity_limit ? (
                    <span className="field-error">{fieldErrors.quantity_limit}</span>
                  ) : null}
                </div>
              </div>

              <div className="nataj-product-price-split">
                <div className="nataj-form-field">
                  <label htmlFor="offer-starts-at">تاريخ بداية العرض *</label>
                  <input
                    id="offer-starts-at"
                    type="date"
                    value={startsAt}
                    onChange={(event) => setDraftStartsAt(event.target.value)}
                  />
                  {fieldErrors.starts_at ? (
                    <span className="field-error">{fieldErrors.starts_at}</span>
                  ) : null}
                </div>

                <div className="nataj-form-field">
                  <label htmlFor="offer-ends-at">تاريخ نهاية العرض *</label>
                  <input
                    id="offer-ends-at"
                    type="date"
                    value={endsAt}
                    onChange={(event) => setDraftEndsAt(event.target.value)}
                  />
                  {fieldErrors.ends_at ? (
                    <span className="field-error">{fieldErrors.ends_at}</span>
                  ) : null}
                </div>
              </div>

              <div className="nataj-form-field">
                <label htmlFor="offer-description">وصف مختصر للعرض (اختياري)</label>
                <textarea
                  id="offer-description"
                  rows={3}
                  value={description}
                  onChange={(event) => setDraftDescription(event.target.value)}
                  placeholder="تفاصيل الخصم أو ملاحظات العرض..."
                />
              </div>
            </div>

            {activeCampaignQuery.data ? (
              <div className="nataj-switch-card">
                <div className="nataj-switch-header">
                  <div className="nataj-switch-title">
                    <strong>
                      <MegaphoneIcon size={18} /> إضافة المنتج إلى الحملة الموسمية الحالية (
                      {activeCampaignQuery.data.name})
                    </strong>
                    <span>
                      سيظهر المنتج ضمن صفحة الحملة الموسمية النشطة بدون تحديد كمية.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    aria-label={`المشاركة في ${activeCampaignQuery.data.name}`}
                    checked={joinActiveCampaign}
                    onChange={(event) =>
                      setJoinActiveCampaign(event.target.checked)
                    }
                  />
                </div>
              </div>
            ) : null}

            {submitError ? (
              <div role="alert" className="nataj-inline-alert-error">
                {submitError}
              </div>
            ) : null}

            <div className="nataj-form-submit-row">
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-primary nataj-submit-wide-btn"
              >
                <CheckIcon size={20} />
                <span>
                  {isSubmitting
                    ? 'جاري الحفظ...'
                    : isEditing
                      ? 'حفظ التعديلات'
                      : 'نشر العرض'}
                </span>
              </button>

              <Link
                to={`/store/${activeStoreId}/offers`}
                className="btn-secondary nataj-submit-wide-btn"
              >
                إلغاء
              </Link>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
