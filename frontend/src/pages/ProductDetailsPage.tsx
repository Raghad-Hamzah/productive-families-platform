import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  getGuestFavoriteIds,
  toggleGuestFavoriteId,
} from '../app/favoritesStorage';
import {
  ChatIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  FlagIcon,
  HeartIcon,
  LockIcon,
  PaymentsIcon,
  PinIcon,
  ShareIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  PRODUCT_PAYMENT_LABELS,
  formatCurrencyArabic,
  getProduct,
  listProductImages,
} from '../services/catalogService';
import { getStoreById } from '../services/storesService';
import './catalogPages.css';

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
  const parsedProductId = Number(productId);
  const isValidId = Number.isInteger(parsedProductId) && parsedProductId > 0;

  const [currentIdx, setCurrentIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [interactionNotice, setInteractionNotice] = useState<string | null>(
    null,
  );
  const [guestFavIds, setGuestFavIds] = useState<number[]>(() =>
    getGuestFavoriteIds(),
  );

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
  const isFavorited = Boolean(product && guestFavIds.includes(product.id));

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
              <Link to={storeRouteTarget} className="nataj-pdp-store-card">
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
                      {product.store_is_verified ? (
                        <span className="nataj-verified-inline" title="متجر موثق">
                          <VerifiedBadgeIcon size={18} />
                        </span>
                      ) : null}
                    </div>

                    {product.store_username ? (
                      <span dir="ltr" className="nataj-store-handle">
                        @{product.store_username.replace(/^@/, '')}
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

              <div className="nataj-pdp-payment-chip">
                <PaymentsIcon size={22} />
                <span>طرق الدفع: {paymentLabel}</span>
              </div>

              <div className="nataj-product-price-row">
                <span className="nataj-pdp-main-price">
                  {formatNumericPrice(product.price)}{' '}
                  {formatCurrencyArabic(product.currency)}
                </span>
                <span className="nataj-pdp-qty-badge">
                  الكمية المتوفرة: {product.quantity}
                </span>
              </div>

              <div className="nataj-pdp-description-box">
                <h2>{product.name}</h2>
                <p>
                  {product.description?.trim() ||
                    'منتج منزلي مصنوع بعناية من الأسر المنتجة في منصة نتاج.'}
                </p>
              </div>

              <div className="nataj-v05-locked-group">
                <div className="nataj-v05-btn-wrap">
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="يتوفر في v0.5"
                    className="nataj-v05-btn is-primary is-lg"
                  >
                    <LockIcon size={18} />
                    <span>اطلب الآن</span>
                  </button>
                  <span role="tooltip" className="nataj-v05-tooltip">
                    يتوفر في v0.5
                  </span>
                </div>

                <div className="nataj-v05-btn-wrap">
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="يتوفر في v0.5"
                    className="nataj-v05-btn is-secondary is-lg"
                  >
                    <LockIcon size={18} />
                    <span>إضافة للسلة</span>
                  </button>
                  <span role="tooltip" className="nataj-v05-tooltip">
                    يتوفر في v0.5
                  </span>
                </div>
              </div>
            </div>

            <div>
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
                    const next = toggleGuestFavoriteId(product.id);
                    setGuestFavIds(next.ids);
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
                  className="nataj-pdp-engagement-btn"
                  onClick={() =>
                    setInteractionNotice('سيتم تفعيل الإعجاب الحي في التحديث القادم v0.4.')
                  }
                >
                  <HeartIcon size={22} />
                  <span>أعجبني ({product.likes_count ?? 0})</span>
                </button>

                <button
                  type="button"
                  className="nataj-pdp-engagement-btn"
                  onClick={() =>
                    setInteractionNotice('سيتم تفعيل التعليقات الحية في التحديث القادم v0.4.')
                  }
                >
                  <ChatIcon size={22} />
                  <span>التعليقات</span>
                </button>

                <button
                  type="button"
                  className="nataj-pdp-engagement-btn is-danger"
                  onClick={() =>
                    setInteractionNotice('سيتم تفعيل الإبلاغ الحي في التحديث القادم v0.4.')
                  }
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
                </p>
              ) : null}
            </div>
          </section>
        )}
      </main>

      {lightboxOpen && activeImage ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="عرض صورة المنتج مكبرة"
          className="nataj-lightbox-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightboxOpen(false);
            }
          }}
        >
          <button
            type="button"
            aria-label="إغلاق عرض الصورة"
            className="nataj-lightbox-close-btn"
            onClick={() => setLightboxOpen(false)}
          >
            <CloseIcon size={22} />
          </button>

          {galleryImages.length > 1 ? (
            <button
              type="button"
              aria-label="الصورة السابقة"
              className="nataj-gallery-nav-btn is-prev"
              onClick={() =>
                setCurrentIdx(
                  (prev) =>
                    (prev - 1 + galleryImages.length) % galleryImages.length,
                )
              }
            >
              <ChevronRightIcon size={24} />
            </button>
          ) : null}

          <div className="nataj-lightbox-content">
            <img
              src={activeImage.image}
              alt={activeImage.alt_text || product?.name || 'صورة المنتج'}
              className="nataj-lightbox-img"
            />
            <span className="nataj-lightbox-counter">
              {safeIdx + 1} / {galleryImages.length}
            </span>
          </div>

          {galleryImages.length > 1 ? (
            <button
              type="button"
              aria-label="الصورة التالية"
              className="nataj-gallery-nav-btn is-next"
              onClick={() =>
                setCurrentIdx((prev) => (prev + 1) % galleryImages.length)
              }
            >
              <ChevronLeftIcon size={24} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
