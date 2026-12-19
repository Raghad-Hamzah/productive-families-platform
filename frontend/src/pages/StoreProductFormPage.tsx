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
  CloseIcon,
  MegaphoneIcon,
  PaymentsIcon,
  PlusBoxIcon,
  TagIcon,
} from '../components/AppIcons';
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
  const [joinActiveCampaign, setJoinActiveCampaign] = useState(false);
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
  const paymentOptions =
    draftPaymentOptions ??
    productQuery.data?.payment_options ??
    'cash_on_delivery';
  const existingImages = imagesQuery.data ?? [];

  const storeHasBankTransfer = Boolean(
    storeQuery.data &&
      'has_bank_transfer' in storeQuery.data &&
      storeQuery.data.has_bank_transfer,
  );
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

    if (!storeHasBankTransfer && paymentOptions !== 'cash_on_delivery') {
      setFieldErrors({
        payment_options:
          'لا يمكن تفعيل التحويل البنكي إلا بعد إضافة حساب بنكي فعّال للمتجر.',
      });
      return;
    }

    const parsed = productFormSchema.safeParse({
      store_id: activeStoreId,
      category_id: Number(categoryId),
      name: name.trim(),
      description: description.trim(),
      price: price.trim(),
      currency,
      quantity: Number(quantity),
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
        });
      }

      if (savedProductId && activeCampaignQuery.data) {
        if (joinActiveCampaign) {
          await addProductToActiveCampaign(savedProductId);
        } else if (isEditing) {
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

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <header className="nataj-pdp-header">
          <h1>{isEditing ? 'تعديل المنتج' : 'إضافة منتج جديد'}</h1>
          <BackButton
            fallbackTo={`/store/${activeStoreId}/products`}
            label="عودة"
            variant="pill"
          />
        </header>

        {isStorePending ? (
          <div role="status" className="nataj-pending-store-alert">
            متجرك قيد المراجعة: سيتم حفظ المنتج كـ <strong>مسودة</strong> تلقائيًا إلى أن يتم اعتماد المتجر.
          </div>
        ) : null}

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

        <form onSubmit={handleSubmit} className="nataj-geo-results-stack" noValidate>
          <section className="nataj-form-card">
            <div className="nataj-product-form-top-grid">
              <div className="nataj-geo-section">
                <div className="field-group">
                  <label htmlFor="prod-name">
                    الاسم <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    placeholder="أدخل اسم المنتج"
                    value={name}
                    onChange={(event) => setDraftName(event.target.value)}
                  />
                  {fieldErrors.name ? (
                    <span className="nataj-inline-error">{fieldErrors.name}</span>
                  ) : null}
                </div>

                <div className="field-group">
                  <label htmlFor="prod-desc">الوصف</label>
                  <textarea
                    id="prod-desc"
                    rows={3}
                    placeholder="أدخل وصف المنتج بالتفصيل..."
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

              <div className="nataj-product-images-row">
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
                  className="nataj-upload-box-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <PlusBoxIcon size={28} />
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
            </div>
          </section>

          <section className="nataj-form-card">
            <div className="nataj-product-grid-3">
              <div className="field-group">
                <label htmlFor="prod-price">
                  السعر <span aria-hidden="true">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="أدخل السعر"
                  value={price}
                  onChange={(event) => setDraftPrice(event.target.value)}
                />
                {fieldErrors.price ? (
                  <span className="nataj-inline-error">{fieldErrors.price}</span>
                ) : null}
              </div>

              <div className="field-group">
                <label htmlFor="prod-currency">
                  العملة <span aria-hidden="true">*</span>
                </label>
                <select
                  id="prod-currency"
                  value={currency}
                  onChange={(event) => setDraftCurrency(event.target.value as Currency)}
                >
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="YER">ريال يمني (YER)</option>
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="prod-category">
                  التصنيف <span aria-hidden="true">*</span>
                </label>
                <select
                  id="prod-category"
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
                {fieldErrors.category_id ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.category_id}
                  </span>
                ) : null}
              </div>

              <div className="field-group">
                <label htmlFor="prod-qty">
                  الكمية الاسترشادية <span aria-hidden="true">*</span>
                </label>
                <input
                  id="prod-qty"
                  type="number"
                  min="0"
                  value={quantity}
                  onChange={(event) => setDraftQuantity(event.target.value)}
                />
                {fieldErrors.quantity ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.quantity}
                  </span>
                ) : null}
              </div>

              <div className="field-group">
                <label htmlFor="prod-status">الحالة</label>
                <select
                  id="prod-status"
                  value={isStorePending ? 'draft' : availabilityStatus}
                  disabled={isStorePending}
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
              </div>

              <div className="field-group">
                <label htmlFor="prod-payment">
                  <PaymentsIcon size={16} /> طريقة الدفع
                </label>
                <select
                  id="prod-payment"
                  value={paymentOptions}
                  onChange={(event) =>
                    setDraftPaymentOptions(
                      event.target.value as ProductPaymentOptions,
                    )
                  }
                >
                  <option value="cash_on_delivery">عند الاستلام فقط</option>
                  <option
                    value="bank_transfer"
                    disabled={!storeHasBankTransfer}
                  >
                    تحويل بنكي فقط
                  </option>
                  <option value="both" disabled={!storeHasBankTransfer}>
                    كلاهما (عند الاستلام + تحويل بنكي)
                  </option>
                </select>
                {!storeHasBankTransfer ? (
                  <span className="nataj-field-hint">
                    خيارات التحويل البنكي تتفعّل عند إضافة حساب بنكي فعّال في بيانات المتجر.
                  </span>
                ) : null}
                {fieldErrors.payment_options ? (
                  <span className="nataj-inline-error">
                    {fieldErrors.payment_options}
                  </span>
                ) : null}
              </div>
            </div>
          </section>

          <div className="nataj-switch-card">
            <div className="nataj-switch-header">
              <div className="nataj-switch-title">
                <strong>
                  <TagIcon size={18} /> إنشاء عرض خاص على هذا المنتج
                </strong>
                <span>
                  خصم اختياري بسعر أقل من سعر المنتج خلال فترة محددة.
                </span>
              </div>
              <input
                type="checkbox"
                aria-label="تفعيل العرض الخاص على هذا المنتج"
                checked={enableSpecialOffer}
                onChange={(event) => setEnableSpecialOffer(event.target.checked)}
              />
            </div>

            {enableSpecialOffer ? (
              <div className="nataj-product-price-split">
                <div className="field-group">
                  <label htmlFor="prod-offer-discount">السعر بعد الخصم *</label>
                  <input
                    id="prod-offer-discount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="سعر أقل من السعر الأساسي"
                    value={offerDiscountPrice}
                    onChange={(event) => setOfferDiscountPrice(event.target.value)}
                  />
                  {fieldErrors.discount_price ? (
                    <span className="nataj-inline-error">
                      {fieldErrors.discount_price}
                    </span>
                  ) : null}
                </div>

                <div className="field-group">
                  <label htmlFor="prod-offer-qty">كمية العرض (اختياري)</label>
                  <input
                    id="prod-offer-qty"
                    type="number"
                    min="1"
                    placeholder="اختياري"
                    value={offerQuantityLimit}
                    onChange={(event) => setOfferQuantityLimit(event.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="prod-offer-starts">بداية العرض *</label>
                  <input
                    id="prod-offer-starts"
                    type="date"
                    value={offerStartsAt}
                    onChange={(event) => setOfferStartsAt(event.target.value)}
                  />
                  {fieldErrors.starts_at ? (
                    <span className="nataj-inline-error">
                      {fieldErrors.starts_at}
                    </span>
                  ) : null}
                </div>

                <div className="field-group">
                  <label htmlFor="prod-offer-ends">نهاية العرض *</label>
                  <input
                    id="prod-offer-ends"
                    type="date"
                    value={offerEndsAt}
                    onChange={(event) => setOfferEndsAt(event.target.value)}
                  />
                  {fieldErrors.ends_at ? (
                    <span className="nataj-inline-error">
                      {fieldErrors.ends_at}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {activeCampaignQuery.data ? (
            <div className="nataj-switch-card">
              <div className="nataj-switch-header">
                <div className="nataj-switch-title">
                  <strong>
                    <MegaphoneIcon size={18} /> إشراك المنتج في الحملة الموسمية ({activeCampaignQuery.data.name})
                  </strong>
                  <span>
                    يظهر المنتج في صفحة الحملة الموسمية النشطة بدون تحديد كمية.
                  </span>
                </div>
                <input
                  type="checkbox"
                  aria-label={`المشاركة في ${activeCampaignQuery.data.name}`}
                  checked={joinActiveCampaign}
                  onChange={(event) => setJoinActiveCampaign(event.target.checked)}
                />
              </div>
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
                    : 'إضافة المنتج'}
              </span>
            </button>

            <Link
              to={`/store/${activeStoreId}/products`}
              className="btn-secondary nataj-submit-wide-btn"
            >
              إلغاء
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
