import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useCart } from '../app/useCart';
import { useFavorites } from '../app/useFavorites';
import {
  CalendarIcon,
  CartIcon,
  ChatIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  FlagIcon,
  HeartIcon,
  PackageIcon,
  PaymentsIcon,
  PencilIcon,
  PinIcon,
  ShareIcon,
  TagIcon,
  TrashIcon,
  UserIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ImageLightbox } from '../components/ImageLightbox';
import { LoadingState } from '../components/LoadingState';
import {
  PRODUCT_REPORT_REASONS,
  productCommentCreateSchema,
  productReportCreateSchema,
} from '../schemas/interactionsSchemas';
import {
  PRODUCT_PAYMENT_LABELS,
  formatCurrencyArabic,
  getProduct,
  listProductImages,
} from '../services/catalogService';
import {
  createProductComment,
  createReport,
  deleteProductComment,
  likeProduct,
  listProductComments,
  unlikeProduct,
} from '../services/interactionsService';
import { listPublicOffers } from '../services/promotionsService';
import { getStoreById } from '../services/storesService';
import type { ProductReportReason } from '../types/interactions';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
} from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

const REPORT_REASON_LABELS: Record<ProductReportReason, string> = {
  inappropriate_content: 'محتوى غير لائق أو مخالف للآداب',
  wrong_information: 'معلومات مضللة أو سعر غير صحيح',
  fake_product: 'منتج وهمي أو مقلّد',
  copyright_issue: 'انتهاك حقوق الملكية',
  offensive_comment: 'تعليق مسيء أو مهين',
  abusive_behavior: 'سلوك مسيء أو ألفاظ غير لائقة',
  other: 'سبب آخر',
};

function formatNumericPrice(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return raw;
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(num);
}

export function ProductDetailsPage() {
  const { productId } = useParams();
  const location = useLocation();
  const currentBackTo = (location.state as { backTo?: string } | null)?.backTo;
  const parsedProductId = Number(productId);
  const isValidId = Number.isInteger(parsedProductId) && parsedProductId > 0;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { addToCart } = useCart();
  const { isFavorited: isFavCheck, toggleFavorite } = useFavorites();
  const [addingToCart, setAddingToCart] = useState(false);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [interactionNotice, setInteractionNotice] = useState<string | null>(
    null,
  );
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const [draftLiked, setDraftLiked] = useState<boolean | null>(null);
  const [draftLikesCount, setDraftLikesCount] = useState<number | null>(null);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    productId: number;
    commentId?: number;
  } | null>(null);
  const [reportReason, setReportReason] =
    useState<ProductReportReason>('inappropriate_content');
  const [reportDescription, setReportDescription] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  const productQuery = useQuery({
    queryKey: ['catalog', 'product', parsedProductId],
    queryFn: () => getProduct(parsedProductId),
    enabled: isValidId,
  });

  const imagesQuery = useQuery({
    queryKey: ['catalog', 'product-images', parsedProductId],
    queryFn: () => listProductImages(parsedProductId),
    enabled: isValidId,
  });

  const storeId = productQuery.data?.store_id;
  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', storeId],
    queryFn: () => getStoreById(storeId as number),
    enabled: Boolean(storeId),
  });

  const activeOffersQuery = useQuery({
    queryKey: ['promotions', 'product-offer', parsedProductId, storeId ?? null],
    queryFn: () => listPublicOffers({ store_id: storeId }),
    enabled: isValidId && Boolean(storeId),
    retry: false,
  });

  const commentsQuery = useQuery({
    queryKey: ['interactions', 'comments', parsedProductId],
    queryFn: () => listProductComments(parsedProductId),
    enabled: isValidId && commentsOpen,
  });

  const likeMutation = useMutation({
    mutationFn: async (currentlyLiked: boolean) => {
      if (currentlyLiked) {
        return unlikeProduct(parsedProductId);
      }
      return likeProduct(parsedProductId);
    },
    onSuccess: (res) => {
      setDraftLiked(res.is_liked);
      setDraftLikesCount(res.likes_count);
      setInteractionNotice(null);
      setShowGuestPrompt(false);
      if (storeId && typeof res.store_likes_count === 'number') {
        queryClient.setQueryData(
          ['stores', 'detail', storeId],
          (old: unknown) =>
            typeof old === 'object' && old !== null
              ? { ...(old as Record<string, unknown>), likes_count: res.store_likes_count }
              : old,
        );
      }
      queryClient.setQueryData(
        ['catalog', 'product', parsedProductId],
        (old: unknown) =>
          typeof old === 'object' && old !== null
            ? {
                ...(old as Record<string, unknown>),
                is_liked: res.is_liked,
                likes_count: res.likes_count,
              }
            : old,
      );
      void queryClient.invalidateQueries({
        queryKey: ['catalog', 'product', parsedProductId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['stores'],
      });
      if (storeId) {
        void queryClient.invalidateQueries({
          queryKey: ['stores', 'detail', storeId],
        });
      }
    },
    onError: (err) => {
      const apiErr = err as { status?: number };
      if (apiErr?.status === 404) {
        setInteractionNotice(
          'التفاعل غير متاح لهذا المنتج حاليًا لأنه غير نشط أو قيد المراجعة.',
        );
        return;
      }
      setInteractionNotice(
        extractSubmissionError(err, 'تعذر تحديث الإعجاب حاليًا.').message,
      );
    },
  });

  const createCommentMutation = useMutation({
    mutationFn: (content: string) =>
      createProductComment(parsedProductId, content),
    onSuccess: () => {
      setCommentText('');
      setCommentError(null);
      void queryClient.invalidateQueries({
        queryKey: ['interactions', 'comments', parsedProductId],
      });
    },
    onError: (err) => {
      const apiErr = err as { status?: number };
      if (apiErr?.status === 404) {
        setCommentError(
          'لا يمكن إضافة تعليق لأن المنتج غير نشط أو قيد المراجعة حاليًا.',
        );
        return;
      }
      setCommentError(
        extractSubmissionError(err, 'تعذر نشر التعليق حاليًا.').message,
      );
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: number) =>
      deleteProductComment(parsedProductId, commentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['interactions', 'comments', parsedProductId],
      });
    },
    onError: (err) => {
      setCommentError(
        extractSubmissionError(err, 'تعذر حذف التعليق.').message,
      );
    },
  });

  const reportMutation = useMutation({
    mutationFn: createReport,
    onSuccess: () => {
      setReportError(null);
      setReportDescription('');
      setReportSuccess(
        'تم استلام البلاغ بنجاح، وسيتم مراجعته من قبل فريق الإشراف.',
      );
    },
    onError: (err) => {
      const apiErr = err as { status?: number };
      if (apiErr?.status === 409) {
        setReportError(
          'لقد أرسلت بلاغًا مفتوحًا مسبقًا حول هذا العنصر، وهو قيد المراجعة حاليًا.',
        );
        return;
      }
      setReportError(
        extractSubmissionError(err, 'تعذر إرسال البلاغ حاليًا.').message,
      );
    },
  });

  if (!isValidId) {
    return (
      <div className="nataj-subpage-shell">
        <div className="nataj-subpage-container">
          <div className="nataj-pdp-header">
            <h1>تفاصيل المنتج</h1>
            <BackButton fallbackTo="/products" />
          </div>
          <EmptyState
            title="معرّف المنتج غير صالح"
            description="تأكدي من رابط المنتج أو عودي لقائمة المنتجات."
          />
        </div>
      </div>
    );
  }

  const product = productQuery.data;
  const store = storeQuery.data;

  const rawImages = imagesQuery.data ?? [];
  const galleryImages =
    rawImages.length > 0
      ? [...rawImages].sort((a, b) =>
          a.is_primary === b.is_primary ? a.display_order - b.display_order : a.is_primary ? -1 : 1,
        )
      : product?.primary_image
        ? [
            {
              id: 0,
              product_id: product.id,
              image: product.primary_image,
              thumbnail: product.primary_thumbnail,
              is_primary: true,
              alt_text: product.name,
              display_order: 0,
              created_at: product.created_at,
              updated_at: product.updated_at,
            },
          ]
        : [];

  const safeIdx =
    galleryImages.length > 0 ? currentIdx % galleryImages.length : 0;
  const activeImage = galleryImages[safeIdx];
  const isFavorited = Boolean(product && isFavCheck(product.id));
  const isLiked = draftLiked ?? Boolean(product?.is_liked);
  const likesCount = draftLikesCount ?? (product?.likes_count ?? 0);
  const canModerateComments = Boolean(
    user &&
      (user.isSuperuser ||
        (user.adminPermissions.includes('manage_comments') &&
          user.adminTwoFactorVerified)),
  );

  const paymentLabel = product?.payment_options
    ? PRODUCT_PAYMENT_LABELS[product.payment_options]
    : store && 'has_bank_transfer' in store && store.has_bank_transfer
      ? 'عند الاستلام • تحويل بنكي متاح'
      : 'عند الاستلام';

  const storeRouteTarget =
    store && 'username' in store && store.username
      ? `/stores/@${String(store.username).replace(/^@/, '')}`
      : `/stores/${product?.store_id ?? ''}`;

  async function handleShare() {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: product?.name ?? 'منتج في نتاج',
          url,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }
  }

  function handleLikeClick() {
    if (!product) {
      return;
    }
    if (!isAuthenticated) {
      setInteractionNotice('سجّل دخولك لتتمكن من الإعجاب بالمنتجات.');
      setShowGuestPrompt(true);
      return;
    }
    likeMutation.mutate(isLiked);
  }

  function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = productCommentCreateSchema.safeParse({
      comment: commentText,
    });
    if (!parsed.success) {
      const fields = mapZodErrorToFieldErrors(parsed.error);
      setCommentError(fields.comment ?? 'يرجى كتابة تعليق صالح.');
      return;
    }
    setCommentError(null);
    createCommentMutation.mutate(parsed.data.comment);
  }

  function openReportModal(commentId?: number) {
    if (!product) {
      return;
    }
    if (!isAuthenticated) {
      setInteractionNotice('سجّل دخولك أولًا لتتمكن من إرسال البلاغات.');
      setShowGuestPrompt(true);
      return;
    }
    setReportError(null);
    setReportSuccess(null);
    setReportDescription('');
    setReportReason('inappropriate_content');
    setReportTarget({ productId: product.id, commentId });
  }

  function handleReportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportTarget) {
      return;
    }
    const payload = {
      ...(reportTarget.commentId
        ? { comment_id: reportTarget.commentId }
        : { product_id: reportTarget.productId }),
      reason: reportReason,
      description: reportDescription.trim(),
    };
    const parsed = productReportCreateSchema.safeParse(payload);
    if (!parsed.success) {
      const fields = mapZodErrorToFieldErrors(parsed.error);
      setReportError(
        fields.reason ?? fields.description ?? 'بيانات البلاغ غير مكتملة.',
      );
      return;
    }
    setReportError(null);
    reportMutation.mutate({
      ...(reportTarget.commentId
        ? { comment_id: reportTarget.commentId }
        : { product_id: reportTarget.productId }),
      reason: parsed.data.reason,
      ...(parsed.data.description
        ? { description: parsed.data.description }
        : {}),
    });
  }

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <div className="nataj-pdp-header">
          <h1>تفاصيل المنتج</h1>
          <BackButton fallbackTo="/products" />
        </div>

        {productQuery.isPending ? (
          <LoadingState label="جاري تحميل تفاصيل المنتج..." />
        ) : productQuery.isError || !product ? (
          <ErrorState
            message="تعذر تحميل تفاصيل هذا المنتج أو لم يعد متاحًا."
            onRetry={() => void productQuery.refetch()}
          />
        ) : (
          <section
            aria-label="تفاصيل المنتج ومعرض الصور"
            className="nataj-pdp-grid"
          >
            <div className="nataj-pdp-details-card">
              <Link
                to={storeRouteTarget}
                state={{
                  backTo: `${location.pathname}${location.search}`,
                  ...(currentBackTo ? { parentBackTo: currentBackTo } : {}),
                }}
                className="nataj-pdp-store-card"
              >
                <div className="nataj-image-search-preview-wrap">
                  {store?.logo ? (
                    <img
                      src={store.logo}
                      alt={product.store_name}
                      className="nataj-pdp-store-avatar"
                    />
                  ) : (
                    <span className="nataj-pdp-store-avatar">
                      {product.store_name.trim().charAt(0) || 'م'}
                    </span>
                  )}

                  <div className="nataj-product-card-info">
                    <div className="nataj-product-card-meta">
                      <strong className="nataj-subpage-h1">
                        {product.store_name}
                      </strong>
                      {product.store_is_verified || store?.is_verified_store ? (
                        <span className="nataj-verified-inline" title="متجر موثق">
                          <VerifiedBadgeIcon size={18} />
                        </span>
                      ) : null}
                    </div>

                      {product.store_username || store?.username ? (
                        <span dir="ltr" className="nataj-store-handle">
                          @{(product.store_username || store?.username || '').replace(/^@/, '')}
                        </span>
                      ) : null}

                    <div className="nataj-product-card-meta">
                      <PinIcon size={16} />
                      <span>
                        {product.store_governorate_name} -{' '}
                        {product.store_district_name}
                      </span>
                    </div>
                  </div>
                </div>

                <ChevronLeftIcon size={20} />
              </Link>

              <div className="nataj-pdp-payment-line">
                <PaymentsIcon size={20} />
                <span>طريقة الدفع ( {paymentLabel} )</span>
              </div>

              {(() => {
                const activeOffer = (activeOffersQuery.data?.results ?? []).find(
                  (offer) =>
                    offer.product_id === product.id && offer.status === 'active',
                );
                const originalNum = activeOffer
                  ? activeOffer.original_price
                  : product.price;
                const displayCurrency = formatCurrencyArabic(
                  activeOffer ? activeOffer.currency : product.currency,
                );
                const endsDateLabel = activeOffer
                  ? new Date(activeOffer.ends_at).toLocaleDateString('ar-YE', {
                      day: 'numeric',
                      month: 'long',
                    })
                  : null;
                const remainingCount = activeOffer?.remaining_quantity ?? null;

                return (
                  <div className="nataj-pdp-pricing-stack">
                    <div className="nataj-pdp-original-row">
                      <span className="nataj-pdp-original-label">
                        {activeOffer ? 'السعر الأصلي' : 'السعر'}
                      </span>
                      <span
                        className={
                          activeOffer
                            ? 'nataj-pdp-original-strike'
                            : 'nataj-pdp-main-price'
                        }
                      >
                        {formatNumericPrice(originalNum)} {displayCurrency}
                      </span>
                    </div>

                    {activeOffer ? (
                      <div className="nataj-pdp-offer-stitch-pill">
                        <span className="is-offer-tag">
                          <TagIcon size={15} />
                          <span>
                            عرض خاص {formatNumericPrice(activeOffer.discount_price)}{' '}
                            {displayCurrency}
                          </span>
                        </span>
                        <span aria-hidden="true">|</span>
                        <span>
                          <CalendarIcon size={14} /> ينتهي في {endsDateLabel}
                        </span>
                        {typeof remainingCount === 'number' ? (
                          <>
                            <span aria-hidden="true">|</span>
                            <span>
                              <PackageIcon size={14} /> (المتبقي: {remainingCount})
                            </span>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              <div className="nataj-pdp-description-box">
                <h2>{product.name}</h2>
                <p>
                  {product.description?.trim() ||
                    'منتج منزلي مصنوع بعناية من الأسر المنتجة في منصة نتاج.'}
                </p>
              </div>

              {(() => {
                const isUnavailable =
                  product.availability_status !== 'active' ||
                  !product.is_active ||
                  product.quantity <= 0;
                return (
                  <>
                    <div className="nataj-v05-locked-group">
                      <div className="nataj-v05-btn-wrap">
                        <button
                          type="button"
                          disabled={isUnavailable}
                          className="nataj-v05-btn is-primary is-lg"
                          onClick={() => {
                            if (isUnavailable) return;
                            navigate(`/checkout?mode=direct&productId=${product.id}&quantity=1`);
                          }}
                        >
                          <span>{isUnavailable ? 'غير متوفر' : 'اطلب الآن'}</span>
                        </button>
                      </div>

                      <div className="nataj-v05-btn-wrap">
                        <button
                          type="button"
                          disabled={isUnavailable || addingToCart}
                          className="nataj-v05-btn is-secondary is-lg"
                          onClick={async () => {
                            if (isUnavailable || addingToCart) return;
                            setAddingToCart(true);
                            setCartNotice(null);
                            try {
                              await addToCart(product, 1);
                              setCartNotice('تمت إضافة المنتج إلى السلة بنجاح.');
                            } catch {
                              setCartNotice('تعذر إضافة المنتج إلى السلة، حاول مرة أخرى.');
                            } finally {
                              setAddingToCart(false);
                            }
                          }}
                        >
                          <CartIcon size={19} />
                          <span>{addingToCart ? 'جارٍ الإضافة...' : 'إضافة للسلة'}</span>
                        </button>
                      </div>
                    </div>

                    {cartNotice ? (
                      <div className="nataj-cart-inline-notice" role="status">
                        <span>{cartNotice}</span>
                        <Link to="/cart" className="nataj-inline-link">
                          عرض السلة
                        </Link>
                      </div>
                    ) : null}
                  </>
                );
              })()}
            </div>

            <div className="nataj-pdp-gallery-col">
              <div className="nataj-pdp-gallery-card">
                <button
                  type="button"
                  aria-label="عرض الصورة بالحجم الكامل"
                  className="nataj-pdp-gallery-open-btn"
                  onClick={() => {
                    if (activeImage) {
                      setLightboxOpen(true);
                    }
                  }}
                >
                  <img
                    src={activeImage?.image ?? '/images/hero-banner.jpg'}
                    alt={activeImage?.alt_text || product.name}
                  />
                </button>

                <button
                  type="button"
                  className={`nataj-fav-heart-btn${isFavorited ? ' is-active' : ''}`}
                  aria-label={isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                  aria-pressed={isFavorited}
                  onClick={() => {
                    if (product) {
                      void toggleFavorite(product);
                    }
                  }}
                >
                  <HeartIcon size={22} filled={isFavorited} />
                </button>

                {galleryImages.length > 1 ? (
                  <>
                    <button
                      type="button"
                      aria-label="الصورة السابقة"
                      className="nataj-gallery-nav-btn is-prev"
                      onClick={() =>
                        setCurrentIdx(
                          (prev) =>
                            (prev - 1 + galleryImages.length) %
                            galleryImages.length,
                        )
                      }
                    >
                      <ChevronRightIcon size={22} />
                    </button>

                    <button
                      type="button"
                      aria-label="الصورة التالية"
                      className="nataj-gallery-nav-btn is-next"
                      onClick={() =>
                        setCurrentIdx((prev) => (prev + 1) % galleryImages.length)
                      }
                    >
                      <ChevronLeftIcon size={22} />
                    </button>

                    <div className="nataj-gallery-dots">
                      {galleryImages.map((img, idx) => (
                        <button
                          key={img.id || idx}
                          type="button"
                          aria-label={`الانتقال إلى الصورة ${idx + 1}`}
                          className={`nataj-gallery-dot${idx === safeIdx ? ' is-active' : ''}`}
                          onClick={() => setCurrentIdx(idx)}
                        />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="nataj-pdp-engagement-grid">
                <button
                  type="button"
                  disabled={likeMutation.isPending}
                  aria-pressed={isLiked}
                  className={`nataj-pdp-engagement-btn${isLiked ? ' is-liked' : ''}`}
                  onClick={handleLikeClick}
                >
                  <HeartIcon size={22} filled={isLiked} />
                  <span>أعجبني ({likesCount})</span>
                </button>

                <button
                  type="button"
                  className="nataj-pdp-engagement-btn"
                  onClick={() => {
                    setInteractionNotice(null);
                    setCommentsOpen(true);
                  }}
                >
                  <ChatIcon size={22} />
                  <span>التعليقات</span>
                </button>

                <button
                  type="button"
                  className="nataj-pdp-engagement-btn is-danger"
                  onClick={() => openReportModal()}
                >
                  <FlagIcon size={22} />
                  <span>إبلاغ</span>
                </button>

                <button
                  type="button"
                  className="nataj-pdp-engagement-btn"
                  onClick={() => void handleShare()}
                >
                  <ShareIcon size={22} />
                  <span>{shareCopied ? 'تم النسخ' : 'مشاركة'}</span>
                </button>
              </div>

              {interactionNotice ? (
                <p role="status" className="nataj-inline-note">
                  {interactionNotice}
                  {showGuestPrompt ? (
                    <Link
                      to={`/login?next=${encodeURIComponent(`/products/${product.id}`)}`}
                      className="nataj-inline-note-link"
                    >
                      تسجيل الدخول
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </div>
          </section>
        )}
      </main>

      <ImageLightbox
        open={lightboxOpen && Boolean(activeImage)}
        images={galleryImages.map((img, idx) => ({
          url: img.image,
          alt: img.alt_text || product?.name || `صورة المنتج ${idx + 1}`,
          filename: `${(product?.name || 'product').replace(/\s+/g, '-')}-${idx + 1}.jpg`,
        }))}
        currentIndex={safeIdx}
        onChangeIndex={setCurrentIdx}
        onClose={() => setLightboxOpen(false)}
        ariaLabel="عرض صورة المنتج مكبرة"
      />

      {/* Comments Modal / Drawer */}
      {commentsOpen && product ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="التعليقات"
          className="nataj-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setCommentsOpen(false);
            }
          }}
        >
          <div className="nataj-modal-card">
            <div className="nataj-modal-head is-olive-head">
              <div className="nataj-modal-title-group">
                <ChatIcon size={22} />
                <h2>التعليقات ({commentsQuery.data?.results.length ?? 0})</h2>
              </div>
              <button
                type="button"
                aria-label="إغلاق التعليقات"
                className="nataj-modal-close-icon-btn is-olive-close"
                onClick={() => setCommentsOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {commentsQuery.isPending ? (
              <LoadingState label="جاري تحميل التعليقات..." />
            ) : commentsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل التعليقات حاليًا."
                onRetry={() => void commentsQuery.refetch()}
              />
            ) : (commentsQuery.data?.results.length ?? 0) === 0 ? (
              <EmptyState
                title="لا توجد تعليقات بعد"
                description="كوني أول من يترك تعليقًا حول هذا المنتج."
              />
            ) : (
              <div className="nataj-comments-list">
                {(commentsQuery.data?.results ?? []).map((comment) => {
                  const isAuthor = user?.id === comment.user_id;
                  const canDelete = isAuthor || canModerateComments;
                  const formattedDate = new Date(
                    comment.created_at,
                  ).toLocaleDateString('ar-YE', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  });

                  return (
                    <article key={comment.id} className="nataj-comment-item">
                      <div className="nataj-comment-row-layout">
                        <span className="nataj-comment-avatar" aria-hidden="true">
                          <UserIcon size={20} />
                        </span>

                        <div className="nataj-comment-content-col">
                          <div className="nataj-comment-meta-row">
                            <div className="nataj-comment-author-wrap">
                              <span className="nataj-comment-author">
                                {comment.user_name?.trim() || 'مستخدم نتاج'}
                              </span>
                              {comment.is_verified_buyer ? (
                                <span className="nataj-verified-buyer-pill">
                                  <CartIcon size={13} />
                                  <span>مشتري موثق</span>
                                </span>
                              ) : null}
                            </div>

                            <div className="nataj-comment-actions">
                              {isAuthor ? (
                                <button
                                  type="button"
                                  aria-label="تعديل التعليق"
                                  title="حذف وإعادة الكتابة"
                                  className="nataj-comment-icon-btn"
                                  onClick={() => {
                                    setCommentText(comment.comment);
                                    setCommentError(
                                      'لتعديل تعليقكِ يمكنكِ حذفه ثم إرسال النسخة المعدّلة.',
                                    );
                                  }}
                                >
                                  <PencilIcon size={14} />
                                </button>
                              ) : null}

                              {canDelete ? (
                                <button
                                  type="button"
                                  aria-label="حذف التعليق"
                                  disabled={deleteCommentMutation.isPending}
                                  className="nataj-comment-icon-btn is-danger"
                                  onClick={() =>
                                    deleteCommentMutation.mutate(comment.id)
                                  }
                                >
                                  <TrashIcon size={14} />
                                </button>
                              ) : null}

                              <button
                                type="button"
                                className="nataj-comment-action-btn"
                                onClick={() => {
                                  setCommentsOpen(false);
                                  openReportModal(comment.id);
                                }}
                              >
                                <FlagIcon size={14} />
                                <span>إبلاغ</span>
                              </button>
                            </div>
                          </div>

                          <p className="nataj-comment-body">{comment.comment}</p>

                          <div className="nataj-comment-date-line">
                            {formattedDate}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {isAuthenticated ? (
              product.can_comment === false || product.has_purchased === false ? (
                <div
                  className="form-banner-info"
                  role="status"
                  style={{ marginTop: '0.75rem', textAlign: 'center' }}
                >
                  يمكنك إضافة تعليق بعد شراء هذا المنتج وإكمال الطلب.
                </div>
              ) : (
                <form className="nataj-comment-composer-wrap" onSubmit={handleCommentSubmit}>
                {commentError ? (
                  <p role="alert" className="nataj-inline-error">
                    {commentError}
                  </p>
                ) : null}

                {emojiPickerOpen ? (
                  <div className="nataj-emoji-strip" role="group" aria-label="اختيار إيموجي">
                    {['👍', '❤️', '😍', '😊', '✨', '🌟', '🌿'].map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="nataj-emoji-choice"
                        onClick={() => {
                          setCommentText((prev) => `${prev}${emoji}`);
                          setEmojiPickerOpen(false);
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="nataj-comment-composer-bar">
                  <input
                    id="product-comment-input"
                    type="text"
                    aria-label="أضف تعليقك"
                    className="nataj-comment-composer-input"
                    value={commentText}
                    onChange={(event) => setCommentText(event.target.value)}
                    placeholder="اكتب تعليقك هنا..."
                  />

                  <button
                    type="button"
                    aria-label="إضافة إيموجي"
                    className="nataj-emoji-trigger-btn"
                    onClick={() => setEmojiPickerOpen((prev) => !prev)}
                  >
                    😊
                  </button>

                  <button
                    type="submit"
                    className="nataj-comment-send-btn"
                    disabled={createCommentMutation.isPending}
                  >
                    {createCommentMutation.isPending ? 'جاري...' : 'إرسال'}
                  </button>
                </div>
              </form>
              )
            ) : (
              <div className="nataj-guest-sync-banner">
                <p>سجّل دخولك لتتمكن من إضافة تعليق على هذا المنتج.</p>
                <Link
                  to={`/login?next=${encodeURIComponent(`/products/${product.id}`)}`}
                  className="btn-primary"
                >
                  تسجيل الدخول
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Report Modal */}
      {reportTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            reportTarget.commentId ? 'الإبلاغ عن التعليق' : 'الإبلاغ عن المنتج'
          }
          className="nataj-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setReportTarget(null);
            }
          }}
        >
          <div className="nataj-modal-card">
            <div className="nataj-modal-head is-olive-head">
              <div className="nataj-modal-title-group">
                <FlagIcon size={22} />
                <h2>
                  {reportTarget.commentId
                    ? 'الإبلاغ عن التعليق'
                    : 'الإبلاغ عن المنتج'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="إغلاق نافذة الإبلاغ"
                className="nataj-modal-close-icon-btn is-olive-close"
                onClick={() => setReportTarget(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {reportSuccess ? (
              <div className="nataj-comment-form">
                <p role="status" className="nataj-inline-note">
                  {reportSuccess}
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setReportTarget(null)}
                >
                  إغلاق
                </button>
              </div>
            ) : (
              <form className="nataj-comment-form" onSubmit={handleReportSubmit}>
                <div className="nataj-report-reasons-list" role="radiogroup" aria-label="سبب البلاغ">
                  {PRODUCT_REPORT_REASONS.map((reasonValue) => (
                    <label
                      key={reasonValue}
                      className={`nataj-report-reason-option${reportReason === reasonValue ? ' is-selected' : ''}`}
                    >
                      <input
                        type="radio"
                        name="report-reason"
                        value={reasonValue}
                        checked={reportReason === reasonValue}
                        onChange={() => setReportReason(reasonValue)}
                      />
                      <span>{REPORT_REASON_LABELS[reasonValue]}</span>
                    </label>
                  ))}
                </div>

                <label htmlFor="report-description" className="nataj-field-label">
                  تفاصيل إضافية (اختياري)
                </label>
                <textarea
                  id="report-description"
                  className="nataj-report-textarea"
                  value={reportDescription}
                  onChange={(event) => setReportDescription(event.target.value)}
                  placeholder="أضف وصفًا واضحًا يساعد فريق المراجعة..."
                />

                {reportError ? (
                  <p role="alert" className="nataj-inline-error">
                    {reportError}
                  </p>
                ) : null}

                <div className="nataj-comment-form-footer">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={reportMutation.isPending}
                  >
                    {reportMutation.isPending
                      ? 'جاري إرسال البلاغ...'
                      : 'إرسال البلاغ'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
