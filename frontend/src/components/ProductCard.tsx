import { useState, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCart } from '../app/useCart';
import type { Product } from '../types/catalog';
import { formatCurrencyArabic } from '../services/catalogService';
import { getStoreById } from '../services/storesService';
import {
  CalendarIcon,
  CartIcon,
  ClockIcon,
  HeartIcon,
  PinIcon,
  StoreIcon,
  VerifiedBadgeIcon,
} from './AppIcons';
import '../pages/catalogPages.css';
import '../pages/promotionsPages.css';

type ProductCardProps = {
  product: Product;
  isFavorited?: boolean;
  onToggleFavorite?: (product: Product) => void;
  similarityScore?: number;
  offerBadge?: {
    discountPrice: string;
    originalPrice: string;
    endsAtLabel?: string;
    remainingQuantity?: number | null;
  };
  showSpecialOfferTag?: boolean;
  onOpenProduct?: (productId: number) => void;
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

/**
 * بطاقة المنتج الموحّدة — نفس تصميم بطاقة صفحة «مفضلاتي»
 * وتُستخدم في اكتشف والعروض ونتائج البحث والرئيسية وصفحات المتاجر.
 */
export function ProductCard({
  product,
  isFavorited = false,
  onToggleFavorite,
  similarityScore,
  offerBadge,
  showSpecialOfferTag = false,
  onOpenProduct,
}: ProductCardProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { addToCart } = useCart();
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [checkingMap, setCheckingMap] = useState(false);

  const isUnavailable =
    product.availability_status === 'out_of_stock' ||
    product.availability_status === 'archived' ||
    product.quantity <= 0;

  function handleOpen() {
    if (onOpenProduct) {
      onOpenProduct(product.id);
      return;
    }
    navigate(`/products/${product.id}`, {
      state: { backTo: `${location.pathname}${location.search}` },
    });
  }

  function handleFavoriteClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    onToggleFavorite?.(product);
  }

  function handleOrderNowClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (isUnavailable) return;
    navigate(`/checkout?mode=direct&productId=${product.id}&quantity=1`);
  }

  async function handleMapLocateClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (checkingMap) return;
    setMapNotice(null);

    const hasInlineCoords =
      product.store_latitude !== null &&
      product.store_latitude !== undefined &&
      String(product.store_latitude).trim() !== '' &&
      product.store_longitude !== null &&
      product.store_longitude !== undefined &&
      String(product.store_longitude).trim() !== '';

    if (hasInlineCoords) {
      navigate(`/stores/map?storeId=${product.store_id}&productId=${product.id}`);
      return;
    }

    setCheckingMap(true);
    try {
      const store = await getStoreById(product.store_id);
      const hasCoords =
        store.latitude !== null &&
        store.latitude !== undefined &&
        String(store.latitude).trim() !== '' &&
        store.longitude !== null &&
        store.longitude !== undefined &&
        String(store.longitude).trim() !== '';
      if (hasCoords) {
        navigate(`/stores/map?storeId=${product.store_id}&productId=${product.id}`);
      } else {
        setMapNotice('هذا المتجر لم يحدد موقعه على الخريطة بعد');
        window.setTimeout(() => setMapNotice(null), 3200);
      }
    } catch {
      setMapNotice('هذا المتجر لم يحدد موقعه على الخريطة بعد');
      window.setTimeout(() => setMapNotice(null), 3200);
    } finally {
      setCheckingMap(false);
    }
  }

  function handleAddToCartClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (isUnavailable) return;
    void addToCart(product, 1)
      .then(() => {
        setAddedFeedback(true);
        window.setTimeout(() => setAddedFeedback(false), 1800);
      })
      .catch(() => {
        // خطأ الشبكة يُعالج داخل useCart
      });
  }

  const imageUrl =
    product.primary_thumbnail || product.primary_image || '/images/hero-banner.jpg';
  const currencyLabel = formatCurrencyArabic(product.currency);
  const locationText = [product.store_governorate_name, product.store_district_name]
    .filter(Boolean)
    .join(' - ');

  return (
    <article
      className="nataj-fav-card"
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleOpen();
        }
      }}
      aria-label={`عرض تفاصيل ${product.name}`}
    >
      <div className="nataj-fav-card-media">
        <img src={imageUrl} alt={product.name} />

        {typeof similarityScore === 'number' ? (
          <span className="nataj-product-badge is-match">
            تطابق {Math.round(similarityScore * 100)}%
          </span>
        ) : offerBadge || showSpecialOfferTag ? (
          <span className="nataj-product-badge is-offer">عرض خاص</span>
        ) : null}

        <button
          type="button"
          className={`nataj-fav-heart-btn${isFavorited ? ' is-active' : ''}`}
          aria-label={isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
          aria-pressed={isFavorited}
          onClick={handleFavoriteClick}
        >
          <HeartIcon size={19} filled={isFavorited} />
        </button>

        <button
          type="button"
          className="nataj-fav-heart-btn"
          style={{ left: 'auto', right: '10px' }}
          aria-label={`موقع متجر ${product.store_name} على الخريطة`}
          title="عرض موقع المتجر على الخريطة"
          disabled={checkingMap}
          onClick={(e) => void handleMapLocateClick(e)}
        >
          <PinIcon size={17} />
        </button>
      </div>

      <div className="nataj-fav-card-body">
        <h2 className="nataj-fav-card-title">{product.name}</h2>

        <div className="nataj-fav-split-grid">
          <div className="nataj-fav-info-col">
            <div className="nataj-product-card-meta">
              <StoreIcon size={15} />
              <span>{product.store_name}</span>
              {product.store_is_verified ? (
                <span
                  className="nataj-verified-inline"
                  title="متجر موثق"
                  aria-label="متجر موثق"
                >
                  <VerifiedBadgeIcon size={14} />
                </span>
              ) : null}
            </div>

            {locationText ? (
              <div className="nataj-product-card-meta">
                <PinIcon size={15} />
                <span>{locationText}</span>
              </div>
            ) : null}

            {offerBadge?.endsAtLabel ? (
              <div className="nataj-product-card-meta">
                <CalendarIcon size={15} />
                <span>{offerBadge.endsAtLabel}</span>
              </div>
            ) : null}

            {typeof product.likes_count === 'number' && product.likes_count > 0 ? (
              <div className="nataj-product-card-meta" aria-label="عدد الإعجابات">
                <HeartIcon size={14} filled />
                <span>{product.likes_count} إعجاب</span>
              </div>
            ) : null}
          </div>

          <div className="nataj-fav-price-col">
            {offerBadge ? (
              <>
                <span className="nataj-fav-old-price">
                  {formatNumericPrice(offerBadge.originalPrice)}
                </span>
                <span className="nataj-fav-discount-price">
                  {formatNumericPrice(offerBadge.discountPrice)} {currencyLabel}
                </span>
                {typeof offerBadge.remainingQuantity === 'number' ? (
                  <span className="nataj-fav-remaining-tag">
                    <ClockIcon size={13} />
                    <span>متبقي {offerBadge.remainingQuantity} قطع</span>
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <span className="nataj-fav-regular-num">
                  {formatNumericPrice(product.price)}
                </span>
                <span className="nataj-fav-regular-currency">{currencyLabel}</span>
              </>
            )}
          </div>
        </div>

        <div className="nataj-fav-card-actions">
          <div className="nataj-v05-btn-wrap">
            <button
              type="button"
              disabled={isUnavailable}
              className="nataj-fav-pill-btn is-olive"
              onClick={handleOrderNowClick}
            >
              <CartIcon size={16} />
              <span>{isUnavailable ? 'غير متوفر' : 'الطلب الآن'}</span>
            </button>
          </div>

          <div className="nataj-v05-btn-wrap">
            <button
              type="button"
              disabled={isUnavailable}
              className="nataj-fav-pill-btn is-cream"
              onClick={handleAddToCartClick}
            >
              <CartIcon size={16} />
              <span>{addedFeedback ? 'تمت الإضافة ✓' : 'إضافة للسلة'}</span>
            </button>
          </div>
        </div>

        {mapNotice ? (
          <p
            role="status"
            style={{
              margin: '0.45rem 0 0',
              fontSize: '0.78rem',
              color: '#8a5a18',
              backgroundColor: '#fdf6e7',
              borderRadius: '8px',
              padding: '0.32rem 0.55rem',
              textAlign: 'center',
              fontWeight: 700,
            }}
          >
            {mapNotice}
          </p>
        ) : null}
      </div>
    </article>
  );
}
