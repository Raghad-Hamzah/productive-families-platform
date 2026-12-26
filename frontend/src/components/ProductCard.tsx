import { useState, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCart } from '../app/useCart';
import type { Product } from '../types/catalog';
import { formatCurrencyArabic } from '../services/catalogService';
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
      </div>
    </article>
  );
}
