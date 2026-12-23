import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  PackageIcon,
  PaymentsIcon,
  TagIcon,
} from '../components/AppIcons';
import { RamadanCampaignBand } from '../components/RamadanCampaignBand';
import { LoadingState } from '../components/LoadingState';
import {
  productFormSchema,
  productImageUploadSchema,
} from '../schemas/catalogSchemas';
import { offerFormSchema } from '../schemas/promotionsSchemas';
import {
  createProduct,
  deleteProductImage,
  getProduct,
  listCategories,
  listProductImages,
  updateProduct,
  updateProductImage,
  uploadProductImage,
} from '../services/catalogService';
import {
  addProductToActiveCampaign,
  createOffer,
  getActiveCampaign,
  listCampaignProducts,
  removeProductFromActiveCampaign,
} from '../services/promotionsService';
import { getStoreById } from '../services/storesService';
import type {
  ProductAvailabilityStatus,
  ProductPaymentOptions,
} from '../types/catalog';
import type { Currency } from '../types/common';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

type QueuedImage = {
  localId: string;
  file: File;
  previewUrl: string;
  isPrimary: boolean;
};

function GiftOfferIcon({ size = 20 }: { size?: number }) {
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

function CoinsIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <ellipse cx="12" cy="7.5" rx="6.5" ry="2.8" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 7.5V12C5.5 13.5 8.4 14.8 12 14.8C15.6 14.8 18.5 13.5 18.5 12V7.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 12V16.5C5.5 18 8.4 19.3 12 19.3C15.6 19.3 18.5 18 18.5 16.5V12" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function OfferTagArtwork() {
  return (
    <svg
      className="nataj-pf-offer-svg"
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle sage leaf bottom-left inside green card */}
      <path
        d="M8 120 C24 94 46 74 72 58"
        stroke="#88a378"
        strokeOpacity="0.45"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M28 102 C10 92 10 74 24 68 C36 74 36 88 28 102 Z"
        fill="#a3bb94"
        fillOpacity="0.38"
      />
      <path
        d="M44 86 C26 78 26 60 40 54 C52 60 52 74 44 86 Z"
        fill="#96b087"
        fillOpacity="0.35"
      />
      <path
        d="M36 106 C56 104 68 90 64 76 C46 80 34 92 36 106 Z"
        fill="#9cb58d"
        fillOpacity="0.4"
      />

      {/* Twine string */}
      <path
        d="M86 30 C72 16 48 16 38 28 C30 38 42 52 60 46"
        stroke="#92a07e"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Green tilted % tag */}
      <g transform="rotate(14 102 64)">
        <rect x="74" y="26" width="54" height="72" rx="11" fill="#466044" />
        <rect
          x="77"
          y="29"
          width="48"
          height="66"
          rx="9"
          stroke="#6b8768"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
        <circle cx="88" cy="40" r="4.5" fill="#eaf2e4" />
        <circle cx="95" cy="58" r="5.5" stroke="#ffffff" strokeWidth="3.2" />
        <circle cx="111" cy="76" r="5.5" stroke="#ffffff" strokeWidth="3.2" />
        <path d="M113 54 L93 80" stroke="#ffffff" strokeWidth="3.4" strokeLinecap="round" />
      </g>

      {/* Radiating accent lines */}
      <path d="M132 34 L145 24" stroke="#466044" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M138 48 L154 44" stroke="#466044" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M136 62 L150 68" stroke="#466044" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function StoreProductFormPage() {
  const { storeId, productId } = useParams();
  const activeStoreId = Number(storeId);
  const editingProductId = productId ? Number(productId) : null;
  const isEditing = Boolean(editingProductId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [draftPrice, setDraftPrice] = useState<string | null>(null);
  const [draftCurrency, setDraftCurrency] = useState<Currency | null>(null);
  const [draftCategoryId, setDraftCategoryId] = useState<string | null>(null);
  const [draftQuantity, setDraftQuantity] = useState<string | null>(null);
  const [draftAvailabilityStatus, setDraftAvailabilityStatus] =
    useState<ProductAvailabilityStatus | null>(null);
  const [draftPaymentOptions, setDraftPaymentOptions] =
    useState<ProductPaymentOptions | null>(null);

  const [queuedImages, setQueuedImages] = useState<QueuedImage[]>([]);
  const [enableSpecialOffer, setEnableSpecialOffer] = useState(false);
  const [offerDiscountPrice, setOfferDiscountPrice] = useState('');
  const [offerStartsAt, setOfferStartsAt] = useState('');
  const [offerEndsAt, setOfferEndsAt] = useState('');
  const [offerQuantityLimit, setOfferQuantityLimit] = useState('');
  const [draftJoinCampaign, setDraftJoinCampaign] = useState<boolean | null>(
    null,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', activeStoreId],
    queryFn: () => getStoreById(activeStoreId),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', 'public'],
    queryFn: () => listCategories({ is_active: true }),
    staleTime: 5 * 60 * 1000,
  });

  const productQuery = useQuery({
    queryKey: ['catalog', 'product', editingProductId],
    queryFn: () => getProduct(editingProductId as number),
    enabled: isEditing && Boolean(editingProductId),
  });

  const imagesQuery = useQuery({
    queryKey: ['catalog', 'product-images', editingProductId],
    queryFn: () => listProductImages(editingProductId as number),
    enabled: isEditing && Boolean(editingProductId),
  });

  const activeCampaignQuery = useQuery({
    queryKey: ['promotions', 'active-campaign'],
    queryFn: getActiveCampaign,
    retry: false,
  });

  const activeCampaign = activeCampaignQuery.data ?? null;

  const campaignProductsQuery = useQuery({
    queryKey: ['promotions', 'campaign-products', activeCampaign?.id ?? null],
    queryFn: () => listCampaignProducts(activeCampaign?.id),
    enabled: isEditing && Boolean(editingProductId) && Boolean(activeCampaign?.id),
    retry: false,
  });

  const isAlreadyInCampaign = Boolean(
    isEditing &&
      editingProductId &&
      (campaignProductsQuery.data?.results ?? []).some(
        (item) => item.id === editingProductId,
      ),
  );
  const joinActiveCampaign = draftJoinCampaign ?? isAlreadyInCampaign;

  const name = draftName ?? productQuery.data?.name ?? '';
  const description = draftDescription ?? productQuery.data?.description ?? '';
  const price = draftPrice ?? productQuery.data?.price ?? '';
  const currency = draftCurrency ?? productQuery.data?.currency ?? 'SAR';
  const categoryId =
    draftCategoryId ??
    (productQuery.data ? String(productQuery.data.category_id) : '');
  const quantity =
    draftQuantity ??
    (productQuery.data ? String(productQuery.data.quantity) : '1');
  const availabilityStatus =
    draftAvailabilityStatus ??
    productQuery.data?.availability_status ??
    'active';
  const hasBankTransfer = Boolean(storeQuery.data?.has_bank_transfer);
  const rawPaymentOptions: ProductPaymentOptions =
    draftPaymentOptions ??
    productQuery.data?.payment_options ??
    'cash_on_delivery';
  const paymentOptions: ProductPaymentOptions =
    !hasBankTransfer && rawPaymentOptions !== 'cash_on_delivery'
      ? 'cash_on_delivery'
      : rawPaymentOptions;
  const existingImages = imagesQuery.data ?? [];
  const isStorePending = storeQuery.data?.status === 'pending';

  function handleSelectImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) {
      return;
    }

    const nextItems: QueuedImage[] = [];
    for (const file of files) {
      const check = productImageUploadSchema.safeParse({ image: file });
      if (!check.success) {
        const errors = mapZodErrorToFieldErrors(check.error);
        setSubmitError(errors.image ?? 'تعذر قبول إحدى الصور المختارة.');
        continue;
      }

      const hasAnyPrimary =
        existingImages.some((img) => img.is_primary) ||
        queuedImages.some((img) => img.isPrimary) ||
        nextItems.some((img) => img.isPrimary);

      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl:
          typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : '',
        isPrimary: !hasAnyPrimary,
      });
    }

    if (nextItems.length > 0) {
      setSubmitError(null);
      setQueuedImages((prev) => [...prev, ...nextItems]);
    }
  }

  async function handleRemoveExistingImage(imageId: number) {
    if (!editingProductId) {
      return;
    }
    try {
      await deleteProductImage(editingProductId, imageId);
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'product-images', editingProductId],
      });
    } catch (error) {
      setSubmitError(
        extractSubmissionError(error, 'تعذر حذف الصورة.').message,
      );
    }
  }

  async function handleSetPrimaryExisting(imageId: number) {
    if (!editingProductId) {
      return;
    }
    try {
      await updateProductImage(editingProductId, imageId, { is_primary: true });
      setQueuedImages((prev) => prev.map((img) => ({ ...img, isPrimary: false })));
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'product-images', editingProductId],
      });
    } catch (error) {
      setSubmitError(
        extractSubmissionError(error, 'تعذر تعيين الصورة الرئيسية.').message,
      );
    }
  }

  function handleSetPrimaryQueued(localId: string) {
    setQueuedImages((prev) =>
      prev.map((img) => ({ ...img, isPrimary: img.localId === localId })),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);
    setAiWarning(null);

    const parsedQuantity =
      quantity.trim() === '' ? 1 : Number(quantity.trim());

    const parsed = productFormSchema.safeParse({
      store_id: activeStoreId,
      category_id: Number(categoryId),
      name: name.trim(),
      description: description.trim(),
      price: price.trim(),
      currency,
      quantity: parsedQuantity,
      availability_status: isStorePending ? 'draft' : availabilityStatus,
      is_active: availabilityStatus !== 'archived',
      payment_options: paymentOptions,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    let validatedOffer:
      | {
          title: string;
          original_price: string;
          currency: Currency;
          discount_price: string;
          quantity_limit?: number | null;
          starts_at: string;
          ends_at: string;
        }
      | null = null;

    if (enableSpecialOffer) {
      const offerCheck = offerFormSchema.safeParse({
        product_id: editingProductId ?? 1,
        title: `عرض خاص: ${parsed.data.name}`,
        original_price: parsed.data.price,
        currency: parsed.data.currency,
        discount_price: offerDiscountPrice.trim(),
        quantity_limit: offerQuantityLimit.trim()
          ? Number(offerQuantityLimit.trim())
          : null,
        starts_at: offerStartsAt ? `${offerStartsAt}T00:00:00Z` : '',
        ends_at: offerEndsAt ? `${offerEndsAt}T23:59:59Z` : '',
      });
      if (!offerCheck.success) {
        setFieldErrors(mapZodErrorToFieldErrors(offerCheck.error));
        return;
      }
      validatedOffer = {
        title: offerCheck.data.title,
        original_price: offerCheck.data.original_price,
        currency: offerCheck.data.currency,
        discount_price: offerCheck.data.discount_price,
        quantity_limit: offerCheck.data.quantity_limit ?? null,
        starts_at: offerCheck.data.starts_at,
        ends_at: offerCheck.data.ends_at,
      };
    }

    setIsSubmitting(true);
    try {
      let savedProductId = editingProductId;

      if (isEditing && editingProductId) {
        await updateProduct(editingProductId, {
          category_id: parsed.data.category_id,
          name: parsed.data.name,
          description: parsed.data.description,
          price: parsed.data.price,
          currency: parsed.data.currency,
          quantity: parsed.data.quantity,
          availability_status: parsed.data.availability_status,
          is_active: parsed.data.is_active,
          payment_options: parsed.data.payment_options,
        });
      } else {
        const created = await createProduct(parsed.data);
        savedProductId = created.id;
      }

      if (savedProductId && queuedImages.length > 0) {
        for (let idx = 0; idx < queuedImages.length; idx += 1) {
          const item = queuedImages[idx];
          const uploadRes = await uploadProductImage(savedProductId, {
            image: item.file,
            is_primary: item.isPrimary,
            display_order: existingImages.length + idx,
          });
          if (uploadRes.ai_indexed === false) {
            setAiWarning(
              uploadRes.ai_index_warning ||
                'تم رفع الصورة بنجاح، لكن تعذر فهرستها مؤقتًا في خدمة البحث بالصورة.',
            );
          }
        }
      }

      if (savedProductId && validatedOffer) {
        await createOffer({
          product_id: savedProductId,
          ...validatedOffer,
          status:
            parsed.data.availability_status === 'active' ? 'active' : 'draft',
        });
      }

      if (savedProductId && activeCampaignQuery.data) {
        if (joinActiveCampaign && !isAlreadyInCampaign) {
          await addProductToActiveCampaign(savedProductId);
        } else if (isEditing && !joinActiveCampaign && isAlreadyInCampaign) {
          await removeProductFromActiveCampaign(savedProductId).catch(
            () => undefined,
          );
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'my-products'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog', 'public-products'] }),
        queryClient.invalidateQueries({ queryKey: ['promotions'] }),
      ]);

      navigate(`/store/${activeStoreId}/products`);
    } catch (error) {
      const extracted = extractSubmissionError(
        error,
        'تعذر حفظ بيانات المنتج. تأكدي من المدخلات.',
      );
      setSubmitError(extracted.message);
      setFieldErrors(extracted.fieldErrors);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isEditing && productQuery.isPending) {
    return <LoadingState label="جاري تحميل بيانات المنتج..." />;
  }

  const categories = categoriesQuery.data?.results ?? [];
  const isStatusActive = availabilityStatus === 'active';

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <header className="nataj-pf-page-header">
          <h1>{isEditing ? 'تعديل المنتج' : 'إضافة منتج جديد'}</h1>
          <BackButton fallbackTo={`/store/${activeStoreId}/products`} />
        </header>

        {submitError ? (
          <div role="alert" className="nataj-inline-alert-error">
            {submitError}
          </div>
        ) : null}

        {aiWarning ? (
          <div role="status" className="nataj-pending-store-alert">
            {aiWarning}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="nataj-pf-form-shell" noValidate>
          {/* Top beige card: Name + Description + Images */}
          <section className="nataj-pf-top-card">
            <div className="nataj-pf-top-fields">
              <div className="nataj-pf-field">
                <label htmlFor="prod-name">
                  الاسم <span aria-hidden="true">*</span>
                </label>
                <input
                  id="prod-name"
                  type="text"
                  placeholder="أدخل اسم المنتج"
                  className="nataj-pf-input"
                  value={name}
                  onChange={(event) => setDraftName(event.target.value)}
                />
                {fieldErrors.name ? (
                  <span className="nataj-inline-error">{fieldErrors.name}</span>
                ) : null}
              </div>

              <div className="nataj-pf-field">
                <label htmlFor="prod-desc">
                  الوصف <span aria-hidden="true">*</span>
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  placeholder="أدخل وصف المنتج بالتفصيل..."
                  className="nataj-pf-textarea"
                  value={description}
                  onChange={(event) => setDraftDescription(event.target.value)}
                />
                {fieldErrors.description ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.description}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="nataj-pf-images-panel">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="visually-hidden"
                onChange={handleSelectImages}
              />

              <button
                type="button"
                className="nataj-pf-upload-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <span className="nataj-pf-upload-plus" aria-hidden="true">+</span>
                <span>إضافة صورة</span>
              </button>

              {existingImages.map((img) => (
                <div key={img.id} className="nataj-uploaded-thumb-card">
                  <img
                    src={img.thumbnail || img.image}
                    alt={img.alt_text || 'صورة المنتج'}
                  />
                  <button
                    type="button"
                    className="nataj-thumb-remove-btn"
                    aria-label="حذف الصورة"
                    onClick={() => void handleRemoveExistingImage(img.id)}
                  >
                    <CloseIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className={`nataj-thumb-primary-btn${img.is_primary ? ' is-primary' : ''}`}
                    onClick={() => void handleSetPrimaryExisting(img.id)}
                  >
                    {img.is_primary ? 'الرئيسية ✓' : 'تعيين رئيسية'}
                  </button>
                </div>
              ))}

              {queuedImages.map((img) => (
                <div key={img.localId} className="nataj-uploaded-thumb-card">
                  <img src={img.previewUrl} alt={img.file.name} />
                  <button
                    type="button"
                    className="nataj-thumb-remove-btn"
                    aria-label="إزالة الصورة"
                    onClick={() =>
                      setQueuedImages((prev) =>
                        prev.filter((item) => item.localId !== img.localId),
                      )
                    }
                  >
                    <CloseIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className={`nataj-thumb-primary-btn${img.isPrimary ? ' is-primary' : ''}`}
                    onClick={() => handleSetPrimaryQueued(img.localId)}
                  >
                    {img.isPrimary ? 'الرئيسية ✓' : 'تعيين رئيسية'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Darker beige band: Price + Currency + Category + Status */}
          <section className="nataj-pf-details-band">
            <div className="nataj-pf-field">
              <label htmlFor="prod-price">
                السعر <span aria-hidden="true">*</span>
              </label>
              <input
                id="prod-price"
                type="number"
                min="0"
                step="0.01"
                placeholder="أدخل السعر"
                className="nataj-pf-input"
                value={price}
                onChange={(event) => setDraftPrice(event.target.value)}
              />
              {fieldErrors.price ? (
                <span className="nataj-inline-error">{fieldErrors.price}</span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="prod-currency">
                العملة <span aria-hidden="true">*</span>
              </label>
              <div className="nataj-pf-control-wrap">
                <span className="nataj-pf-control-icon" aria-hidden="true">
                  <CoinsIcon size={17} />
                </span>
                <select
                  id="prod-currency"
                  className="nataj-pf-select has-icon"
                  value={currency}
                  onChange={(event) => setDraftCurrency(event.target.value as Currency)}
                >
                  <option value="SAR">ريال سعودي</option>
                  <option value="YER">ريال يمني</option>
                </select>
                <span className="nataj-pf-control-chevron" aria-hidden="true">
                  <ChevronDownIcon size={16} />
                </span>
              </div>
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="prod-category">
                التصنيف <span aria-hidden="true">*</span>
              </label>
              <div className="nataj-pf-control-wrap">
                <span className="nataj-pf-control-icon" aria-hidden="true">
                  <TagIcon size={17} />
                </span>
                <select
                  id="prod-category"
                  className="nataj-pf-select has-icon"
                  value={categoryId}
                  onChange={(event) => setDraftCategoryId(event.target.value)}
                >
                  <option value="">اختر التصنيف</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <span className="nataj-pf-control-chevron" aria-hidden="true">
                  <ChevronDownIcon size={16} />
                </span>
              </div>
              {fieldErrors.category_id ? (
                <span className="nataj-inline-error">
                  {fieldErrors.category_id}
                </span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="prod-status">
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
                  id="prod-status"
                  className={`nataj-pf-select${isStatusActive ? ' is-active-status' : ''}`}
                  value={availabilityStatus}
                  onChange={(event) =>
                    setDraftAvailabilityStatus(
                      event.target.value as ProductAvailabilityStatus,
                    )
                  }
                >
                  <option value="active">نشط</option>
                  <option value="draft">مسودة</option>
                  <option value="out_of_stock">نفدت الكمية</option>
                  <option value="archived">مؤرشف</option>
                </select>
                <span className="nataj-pf-control-chevron" aria-hidden="true">
                  <ChevronDownIcon size={16} />
                </span>
              </div>
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="prod-qty">
                الكمية <span aria-hidden="true">*</span>
              </label>
              <div className="nataj-pf-control-wrap">
                <span className="nataj-pf-control-icon" aria-hidden="true">
                  <PackageIcon size={17} />
                </span>
                <input
                  id="prod-qty"
                  type="number"
                  min="0"
                  placeholder="أدخل الكمية"
                  className="nataj-pf-input has-icon"
                  value={quantity}
                  onChange={(event) => setDraftQuantity(event.target.value)}
                />
              </div>
              {fieldErrors.quantity ? (
                <span className="nataj-inline-error">{fieldErrors.quantity}</span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="prod-payment-options">
                خيارات الدفع <span aria-hidden="true">*</span>
              </label>
              <div className="nataj-pf-control-wrap">
                <span className="nataj-pf-control-icon" aria-hidden="true">
                  <PaymentsIcon size={17} />
                </span>
                <select
                  id="prod-payment-options"
                  className="nataj-pf-select has-icon"
                  value={paymentOptions}
                  onChange={(event) =>
                    setDraftPaymentOptions(
                      event.target.value as ProductPaymentOptions,
                    )
                  }
                >
                  <option value="cash_on_delivery">الدفع عند الاستلام فقط</option>
                  <option value="bank_transfer" disabled={!hasBankTransfer}>
                    تحويل بنكي فقط {!hasBankTransfer ? '(يتطلب حسابًا بنكيًا)' : ''}
                  </option>
                  <option value="both" disabled={!hasBankTransfer}>
                    عند الاستلام + تحويل بنكي {!hasBankTransfer ? '(يتطلب حسابًا بنكيًا)' : ''}
                  </option>
                </select>
                <span className="nataj-pf-control-chevron" aria-hidden="true">
                  <ChevronDownIcon size={16} />
                </span>
              </div>
              {!hasBankTransfer ? (
                <span className="nataj-field-helper" style={{ fontSize: '0.8rem' }}>
                  لتفعيل التحويل البنكي، أضف حسابًا بنكيًا مفعلًا في بيانات المتجر.
                </span>
              ) : null}
              {fieldErrors.payment_options ? (
                <span className="nataj-inline-error">
                  {fieldErrors.payment_options}
                </span>
              ) : null}
            </div>
          </section>

          {/* Green Special Offer band */}
          <section className="nataj-pf-offer-band">
            <div className="nataj-pf-offer-main">
              <div className="nataj-pf-band-header">
                <button
                  type="button"
                  role="switch"
                  aria-checked={enableSpecialOffer}
                  aria-label="تفعيل العرض خاص على هذا المنتج"
                  className={`nataj-switch-btn${enableSpecialOffer ? ' is-checked' : ''}`}
                  onClick={() => setEnableSpecialOffer((prev) => !prev)}
                >
                  <span className="nataj-switch-knob" />
                </button>
                <GiftOfferIcon size={20} />
                <strong>إضافة إلى عرض خاص</strong>
              </div>

              <div className="nataj-pf-offer-fields">
                <div className="nataj-pf-field">
                  <label htmlFor="prod-offer-qty">
                    الكمية <span aria-hidden="true">*</span>
                  </label>
                  <div className="nataj-pf-control-wrap">
                    <span className="nataj-pf-control-icon" aria-hidden="true">
                      <CoinsIcon size={16} />
                    </span>
                    <input
                      id="prod-offer-qty"
                      type="number"
                      min="1"
                      placeholder="أدخل الكمية"
                      className="nataj-pf-input has-icon"
                      value={offerQuantityLimit}
                      onChange={(event) => {
                        setOfferQuantityLimit(event.target.value);
                        if (!enableSpecialOffer) {
                          setEnableSpecialOffer(true);
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="nataj-pf-field">
                  <label htmlFor="prod-offer-starts">
                    تاريخ البداية <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="prod-offer-starts"
                    type="date"
                    className="nataj-pf-input"
                    value={offerStartsAt}
                    onChange={(event) => {
                      setOfferStartsAt(event.target.value);
                      if (!enableSpecialOffer) {
                        setEnableSpecialOffer(true);
                      }
                    }}
                  />
                  {fieldErrors.starts_at ? (
                    <span className="nataj-inline-error">
                      {fieldErrors.starts_at}
                    </span>
                  ) : null}
                </div>

                <div className="nataj-pf-field">
                  <label htmlFor="prod-offer-ends">
                    تاريخ النهاية <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="prod-offer-ends"
                    type="date"
                    className="nataj-pf-input"
                    value={offerEndsAt}
                    onChange={(event) => {
                      setOfferEndsAt(event.target.value);
                      if (!enableSpecialOffer) {
                        setEnableSpecialOffer(true);
                      }
                    }}
                  />
                  {fieldErrors.ends_at ? (
                    <span className="nataj-inline-error">
                      {fieldErrors.ends_at}
                    </span>
                  ) : null}
                </div>

                {enableSpecialOffer ? (
                  <div className="nataj-pf-field">
                    <label htmlFor="prod-offer-discount">
                      سعر العرض <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="prod-offer-discount"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="سعر أقل من السعر الأساسي"
                      className="nataj-pf-input"
                      value={offerDiscountPrice}
                      onChange={(event) => setOfferDiscountPrice(event.target.value)}
                    />
                    {fieldErrors.discount_price ? (
                      <span className="nataj-inline-error">
                        {fieldErrors.discount_price}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="nataj-pf-offer-art">
              <OfferTagArtwork />
            </div>
          </section>

          {activeCampaign ? (
            <RamadanCampaignBand
              title={`إضافة لمنتجات ${activeCampaign.name}`}
              checked={joinActiveCampaign}
              onToggle={() => setDraftJoinCampaign(!joinActiveCampaign)}
            />
          ) : null}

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
                    : 'إضافة المنتج'}
              </span>
            </button>

            <Link
              to={`/store/${activeStoreId}/products`}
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
