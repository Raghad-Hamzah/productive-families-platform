import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Product } from '../types/catalog';
import { formatCurrencyArabic } from '../services/catalogService';
import {
  CalendarIcon,
  ClockIcon,
  HeartIcon,
  LockIcon,
  PinIcon,
  StoreIcon,
  VerifiedBadgeIcon,
} from './AppIcons';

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

  function handleOpen() {
    if (onOpenProduct) {
      onOpenProduct(product.id);
      return;
    }
    navigate(`/products/${product.id}`);
  }

  function handleFavoriteClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    onToggleFavorite?.(product);
  }

  function handleLockedClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
  }

  const imageUrl = product.primary_thumbnail || product.primary_image || '/images/hero-banner.jpg';
  const currencyLabel = formatCurrencyArabic(product.currency);
  const displayPrice = offerBadge ? offerBadge.discountPrice : product.price;
  const oldPrice = offerBadge ? offerBadge.originalPrice : null;

  return (
    <article
      className="nataj-product-card"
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
      <div className="nataj-product-card-media">
        <img src={imageUrl} alt={product.name} className="nataj-product-card-img" />

        <button
          type="button"
          className={`nataj-fav-heart-btn${isFavorited ? ' is-active' : ''}`}
          aria-label={isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
          aria-pressed={isFavorited}
          onClick={handleFavoriteClick}
        >
          <HeartIcon size={20} filled={isFavorited} />
        </button>

        {typeof similarityScore === 'number' ? (
          <span className="nataj-product-badge is-match">
            تطابق {Math.round(similarityScore * 100)}%
          </span>
        ) : offerBadge || showSpecialOfferTag ? (
          <span className="nataj-product-badge is-offer">عرض خاص</span>
        ) : null}
      </div>

      <div className="nataj-product-card-body">
        <h3 className="nataj-product-card-title">{product.name}</h3>

        <div className="nataj-product-split-grid">
          <div className="nataj-product-card-info">
            <div className="nataj-product-card-meta">
              <StoreIcon size={15} />
              <span className="nataj-product-store-name">{product.store_name}</span>
              {product.store_is_verified ? (
                <span
                  className="nataj-verified-inline"
                  title="متجر موثق"
                  aria-label="متجر موثق"
                >
                  <VerifiedBadgeIcon size={15} />
                </span>
              ) : null}
            </div>

            {product.store_governorate_name || product.store_district_name ? (
              <div className="nataj-product-card-meta">
                <PinIcon size={15} />
                <span>
                  {[product.store_governorate_name, product.store_district_name]
                    .filter(Boolean)
                    .join(' - ')}
                </span>
              </div>
            ) : null}

            {offerBadge?.endsAtLabel ? (
              <div className="nataj-product-card-meta">
                <CalendarIcon size={14} />
                <span>{offerBadge.endsAtLabel}</span>
              </div>
            ) : null}
          </div>

          <div className="nataj-product-price-col">
            {oldPrice ? (
              <span className="nataj-product-old-price">
                {formatNumericPrice(oldPrice)}
              </span>
            ) : null}
            <span className="nataj-product-price">
              {formatNumericPrice(displayPrice)} {currencyLabel}
            </span>
            {typeof offerBadge?.remainingQuantity === 'number' ? (
              <span className="nataj-product-offer-meta">
                <ClockIcon size={13} />
                <span>متبقي {offerBadge.remainingQuantity}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="nataj-product-card-footer">
          <div className="nataj-v05-locked-group">
            <div className="nataj-v05-btn-wrap">
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="سيتوفر لاحقًا"
                className="nataj-v05-btn is-primary"
                onClick={handleLockedClick}
              >
                <LockIcon size={14} />
                <span>اطلب الآن</span>
              </button>
              <span role="tooltip" className="nataj-v05-tooltip">
                سيتوفر لاحقًا
              </span>
            </div>

            <div className="nataj-v05-btn-wrap">
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="سيتوفر لاحقًا"
                className="nataj-v05-btn is-secondary"
                onClick={handleLockedClick}
              >
                <LockIcon size={14} />
                <span>إضافة للسلة</span>
              </button>
              <span role="tooltip" className="nataj-v05-tooltip">
                سيتوفر لاحقًا
              </span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
