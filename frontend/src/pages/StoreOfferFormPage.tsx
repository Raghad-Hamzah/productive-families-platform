import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { LoadingState } from '../components/LoadingState';
import { RamadanCampaignBand } from '../components/RamadanCampaignBand';
import { productImageUploadSchema } from '../schemas/catalogSchemas';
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
import type { OfferStatus } from '../types/promotions';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

type PreviewImage = {
  localId: string;
  previewUrl: string;
  isPrimary: boolean;
  name: string;
};

function GiftHeaderIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3 7.5H21V10H3V7.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 7.5V20" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 7.5C9.5 7.5 8 6.2 8 4.8C8 3.6 9.1 3 10.2 3.4C11.2 3.8 11.8 5.4 12 7.5ZM12 7.5C14.5 7.5 16 6.2 16 4.8C16 3.6 14.9 3 13.8 3.4C12.8 3.8 12.2 5.4 12 7.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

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

function getDefaultDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function StoreOfferFormPage() {
  const { storeId, offerId } = useParams();
  const activeStoreId = Number(storeId);
  const editingOfferId = offerId ? Number(offerId) : null;
  const isEditing = Boolean(editingOfferId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [draftProductId, setDraftProductId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [draftDiscountPrice, setDraftDiscountPrice] = useState<string | null>(null);
  const [draftQuantityLimit, setDraftQuantityLimit] = useState<string | null>(null);
  const [draftStartsAt, setDraftStartsAt] = useState<string | null>(null);
  const [draftEndsAt, setDraftEndsAt] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<OfferStatus | null>(null);
  const [previewImages, setPreviewImages] = useState<PreviewImage[]>([]);
  const [joinActiveCampaign, setJoinActiveCampaign] = useState(false);
  const [campaignQuantity, setCampaignQuantity] = useState('');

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
  const currencyLabel = formatCurrencyArabic(currency);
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
    draftStartsAt ??
    (existingOffer ? toDateInputValue(existingOffer.starts_at) : getDefaultDateOffset(0));
  const endsAt =
    draftEndsAt ??
    (existingOffer ? toDateInputValue(existingOffer.ends_at) : getDefaultDateOffset(7));
  const description =
    draftDescription ?? existingOffer?.description ?? '';
  const offerStatus = draftStatus ?? existingOffer?.status ?? 'active';

  function handleSelectPreviewImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) {
      return;
    }

    const nextItems: PreviewImage[] = [];
    for (const file of files) {
      const check = productImageUploadSchema.safeParse({ image: file });
      if (!check.success) {
        const errors = mapZodErrorToFieldErrors(check.error);
        setSubmitError(errors.image ?? 'تعذر قبول إحدى الصور المختارة.');
        continue;
      }
      const hasPrimary =
        previewImages.some((item) => item.isPrimary) ||
        nextItems.some((item) => item.isPrimary) ||
        Boolean(selectedProduct?.primary_image);
      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        previewUrl:
          typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : '',
        isPrimary: !hasPrimary,
      });
    }

    if (nextItems.length > 0) {
      setSubmitError(null);
      setPreviewImages((prev) => [...prev, ...nextItems]);
    }
  }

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
      status: offerStatus,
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
          status: parsed.data.status,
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
          status: parsed.data.status,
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

  const campaignTitle = activeCampaignQuery.data?.name
    ? `إضافة لمنتجات ${activeCampaignQuery.data.name}`
    : 'إضافة لمنتجات رمضان';
  const isStatusActive = offerStatus === 'active';

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <header className="nataj-pf-page-header">
          <div className="nataj-of-header-title">
            <GiftHeaderIcon size={24} />
            <h1>{isEditing ? 'تعديل العرض' : 'إضافة عرض جديد'}</h1>
          </div>
          <BackButton
            fallbackTo={`/store/${activeStoreId}/offers`}
            label="عودة"
            variant="pill"
          />
        </header>

        {submitError ? (
          <div role="alert" className="nataj-inline-alert-error">
            {submitError}
          </div>
        ) : null}

        <form className="nataj-pf-form-shell" onSubmit={handleSubmit} noValidate>
          {/* Top beige card */}
          <section className="nataj-of-top-card">
            <div className="nataj-of-top-split">
              <div className="nataj-pf-top-fields">
                <div className="nataj-pf-field">
                  <label htmlFor="offer-product-select">اختر منتج من المتجر</label>
                  <div className="nataj-pf-control-wrap">
                    <span className="nataj-pf-control-icon" aria-hidden="true">
                      <SearchIcon size={17} />
                    </span>
                    <select
                      id="offer-product-select"
                      disabled={isEditing}
                      className="nataj-pf-select has-icon"
                      value={selectedProductIdStr}
                      onChange={(event) => setDraftProductId(event.target.value)}
                    >
                      <option value="">
                        {storeProducts.length === 0
                          ? 'اختر منتج... (أضف منتجًا أولًا لربطه بالعرض)'
                          : 'اختر منتج...'}
                      </option>
                      {storeProducts.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.price} {formatCurrencyArabic(item.currency)})
                        </option>
                      ))}
                    </select>
                    <span className="nataj-pf-control-chevron" aria-hidden="true">
                      <ChevronDownIcon size={16} />
                    </span>
                  </div>
                  {fieldErrors.product_id ? (
                    <span className="nataj-inline-error">{fieldErrors.product_id}</span>
                  ) : null}
                </div>

                <div className="nataj-pf-field">
                  <label htmlFor="offer-title-input">
                    العنوان <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="offer-title-input"
                    type="text"
                    placeholder="عرض خاص على المعجنات"
                    className="nataj-pf-input"
                    value={offerTitle}
                    onChange={(event) => setDraftTitle(event.target.value)}
                  />
                  {fieldErrors.title ? (
                    <span className="nataj-inline-error">{fieldErrors.title}</span>
                  ) : null}
                </div>

                <div className="nataj-pf-field">
                  <label htmlFor="offer-description">الوصف</label>
                  <textarea
                    id="offer-description"
                    rows={3}
                    placeholder="خصم مميز لفترة محدودة"
                    className="nataj-pf-textarea"
                    value={description}
                    onChange={(event) => setDraftDescription(event.target.value)}
                  />
                </div>
              </div>

              <div className="nataj-pf-images-panel">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="visually-hidden"
                  onChange={handleSelectPreviewImages}
                />

                <button
                  type="button"
                  className="nataj-pf-upload-btn"
                  onClick={() => imageInputRef.current?.click()}
                >
                  <span className="nataj-pf-upload-plus" aria-hidden="true">+</span>
                  <span>إضافة صورة</span>
                </button>

                {selectedProduct?.primary_image ? (
                  <div className="nataj-uploaded-thumb-card">
                    <img
                      src={
                        selectedProduct.primary_thumbnail ||
                        selectedProduct.primary_image
                      }
                      alt={selectedProduct.name}
                    />
                    <span className="nataj-thumb-primary-btn is-primary">
                      الرئيسية ✓
                    </span>
                  </div>
                ) : null}

                {previewImages.map((img) => (
                  <div key={img.localId} className="nataj-uploaded-thumb-card">
                    <img src={img.previewUrl} alt={img.name} />
                    <button
                      type="button"
                      className="nataj-thumb-remove-btn"
                      aria-label="إزالة الصورة"
                      onClick={() =>
                        setPreviewImages((prev) =>
                          prev.filter((item) => item.localId !== img.localId),
                        )
                      }
                    >
                      <CloseIcon size={14} />
                    </button>
                    <button
                      type="button"
                      className={`nataj-thumb-primary-btn${img.isPrimary ? ' is-primary' : ''}`}
                      onClick={() =>
                        setPreviewImages((prev) =>
                          prev.map((item) => ({
                            ...item,
                            isPrimary: item.localId === img.localId,
                          })),
                        )
                      }
                    >
                      {img.isPrimary ? 'الرئيسية ✓' : 'تعيين رئيسية'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="nataj-of-prices-row">
              <div className="nataj-pf-field">
                <label htmlFor="offer-discount-price">
                  السعر المخفض <span aria-hidden="true">*</span>
                </label>
                <div className="nataj-of-price-box">
                  <input
                    id="offer-discount-price"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="2,000"
                    className="nataj-of-price-input"
                    value={discountPrice}
                    onChange={(event) => setDraftDiscountPrice(event.target.value)}
                  />
                  <span className="nataj-of-price-currency">{currencyLabel}</span>
                </div>
                {fieldErrors.discount_price ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.discount_price}
                  </span>
                ) : null}
              </div>

              <div className="nataj-pf-field">
                <label htmlFor="offer-original-price">السعر الأصلي</label>
                <div className="nataj-of-price-box is-readonly">
                  <input
                    id="offer-original-price"
                    type="text"
                    readOnly
                    placeholder="2,500"
                    className="nataj-of-price-input"
                    value={originalPrice}
                  />
                  <span className="nataj-of-price-currency">{currencyLabel}</span>
                </div>
              </div>

              <div className="nataj-pf-field">
                <label htmlFor="offer-quantity-limit">كمية العرض (اختيارية)</label>
                <input
                  id="offer-quantity-limit"
                  type="number"
                  min="1"
                  placeholder="50"
                  className="nataj-pf-input"
                  value={quantityLimit}
                  onChange={(event) => setDraftQuantityLimit(event.target.value)}
                />
                {fieldErrors.quantity_limit ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.quantity_limit}
                  </span>
                ) : null}
              </div>

              <div className="nataj-pf-field">
                <label htmlFor="offer-status">
                  الحالة <span aria-hidden="true">*</span>
                </label>
                <div
                  className={`nataj-pf-control-wrap nataj-pf-status-wrap${
                    isStatusActive ? ' is-active-status' : ''
                  }`}
                >
                  {isStatusActive ? (
                    <span className="nataj-pf-status-check" aria-hidden="true">
                      <CheckIcon size={13} />
                    </span>
                  ) : null}
                  <select
                    id="offer-status"
                    className={`nataj-pf-select${isStatusActive ? ' is-active-status' : ''}`}
                    value={offerStatus}
                    onChange={(event) =>
                      setDraftStatus(event.target.value as OfferStatus)
                    }
                  >
                    <option value="active">مفعلة</option>
                    <option value="draft">مسودة</option>
                    <option value="expired">منتهية</option>
                    <option value="cancelled">ملغاة</option>
                  </select>
                  <span className="nataj-pf-control-chevron" aria-hidden="true">
                    <ChevronDownIcon size={16} />
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Darker beige dates band */}
          <section className="nataj-of-dates-band">
            <div className="nataj-pf-field">
              <label htmlFor="offer-starts-at">
                تاريخ البداية <span aria-hidden="true">*</span>
              </label>
              <input
                id="offer-starts-at"
                type="date"
                className="nataj-pf-input"
                value={startsAt}
                onChange={(event) => setDraftStartsAt(event.target.value)}
              />
              {fieldErrors.starts_at ? (
                <span className="nataj-inline-error">{fieldErrors.starts_at}</span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="offer-ends-at">
                تاريخ النهاية <span aria-hidden="true">*</span>
              </label>
              <input
                id="offer-ends-at"
                type="date"
                className="nataj-pf-input"
                value={endsAt}
                onChange={(event) => setDraftEndsAt(event.target.value)}
              />
              {fieldErrors.ends_at ? (
                <span className="nataj-inline-error">{fieldErrors.ends_at}</span>
              ) : null}
            </div>
          </section>

          {/* Warm orange Ramadan campaign band */}
          <RamadanCampaignBand
            greenSwitch
            title={campaignTitle}
            checked={joinActiveCampaign}
            onToggle={() => setJoinActiveCampaign((prev) => !prev)}
            quantityValue={campaignQuantity}
            onQuantityChange={setCampaignQuantity}
            quantityInputId="offer-campaign-qty"
          />

          <div className="nataj-pf-actions-row">
            <button
              type="submit"
              disabled={isSubmitting}
              className="nataj-pf-submit-btn"
            >
              <CheckIcon size={19} />
              <span>
                {isSubmitting
                  ? 'جاري الحفظ...'
                  : isEditing
                    ? 'حفظ التعديلات'
                    : 'حفظ العرض'}
              </span>
            </button>

            <Link
              to={`/store/${activeStoreId}/offers`}
              className="nataj-pf-cancel-btn"
            >
              إلغاء
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
