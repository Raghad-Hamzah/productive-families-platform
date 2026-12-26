import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../app/useCart';
import { useFavorites } from '../app/useFavorites';
import {
  CalendarIcon,
  CartIcon,
  ClockIcon,
  HeartIcon,
  LockIcon,
  PinIcon,
  SearchIcon,
  StoreIcon,
  UserIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic, getProduct } from '../services/catalogService';
import { listPublicOffers } from '../services/promotionsService';
import type { Product } from '../types/catalog';
import './catalogPages.css';
import './promotionsPages.css';

function formatNumericPrice(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return raw;
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(num);
}

function FavoritesBagShowcaseIcon() {
  return (
    <div className="nataj-fav-showcase-icon-row" aria-hidden="true">
      <svg className="nataj-fav-sprig-side" viewBox="0 0 88 72" fill="none">
        <path d="M80 58C58 46 38 30 18 10" stroke="#8E9F81" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18 12C10 10 4 6 4 1C12 2 17 6 18 12Z" fill="#B9C6AD" />
        <path d="M32 24C20 24 11 19 8 11C19 11 27 16 32 24Z" fill="#9CAF8E" />
        <path d="M36 22C38 11 45 4 56 2C55 13 48 20 36 22Z" fill="#C8D2BC" />
        <path d="M48 38C35 40 24 35 19 26C31 25 42 29 48 38Z" fill="#B9C6AD" />
        <path d="M54 35C58 24 67 18 78 16C74 27 65 33 54 35Z" fill="#9CAF8E" />
        <path d="M66 50C54 54 42 52 35 44C46 41 58 43 66 50Z" fill="#C8D2BC" />
      </svg>

      <div className="nataj-fav-bag-badge">
        <svg width="56" height="56" viewBox="0 0 48 48" fill="none">
          <path
            d="M14 17H34L36.5 40H11.5L14 17Z"
            stroke="#3E4F37"
            strokeWidth="2.6"
            strokeLinejoin="round"
            fill="#FFFFFF"
          />
          <path
            d="M18.5 17V14C18.5 10.96 20.96 8.5 24 8.5C27.04 8.5 29.5 10.96 29.5 14V17"
            stroke="#3E4F37"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M24 34.5C24 34.5 17.5 30.2 17.5 25.8C17.5 23.7 19.1 22.1 21.1 22.1C22.3 22.1 23.4 22.7 24 23.7C24.6 22.7 25.7 22.1 26.9 22.1C28.9 22.1 30.5 23.7 30.5 25.8C30.5 30.2 24 34.5 24 34.5Z"
            fill="#3E4F37"
          />
        </svg>
      </div>

      <svg className="nataj-fav-sprig-side" viewBox="0 0 88 72" fill="none">
        <path d="M8 58C30 46 50 30 70 10" stroke="#8E9F81" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M70 12C78 10 84 6 84 1C76 2 71 6 70 12Z" fill="#B9C6AD" />
        <path d="M56 24C68 24 77 19 80 11C69 11 61 16 56 24Z" fill="#9CAF8E" />
        <path d="M52 22C50 11 43 4 32 2C33 13 40 20 52 22Z" fill="#C8D2BC" />
        <path d="M40 38C53 40 64 35 69 26C57 25 46 29 40 38Z" fill="#B9C6AD" />
        <path d="M34 35C30 24 21 18 10 16C14 27 23 33 34 35Z" fill="#9CAF8E" />
        <path d="M22 50C34 54 46 52 53 44C42 41 30 43 22 50Z" fill="#C8D2BC" />
      </svg>
    </div>
  );
}

export function FavoritesPage() {
  const navigate = useNavigate();
  const {
    isAuthenticated,
    guestIds,
    serverProducts,
    serverFavoritesQuery,
    toggleFavorite,
  } = useFavorites();
  const { addToCart } = useCart();
  const [addingId, setAddingId] = useState<number | null>(null);
  const [addedId, setAddedId] = useState<number | null>(null);

  const guestProductQueries = useQueries({
    queries: !isAuthenticated
      ? guestIds.map((id) => ({
          queryKey: ['catalog', 'product', id],
          queryFn: () => getProduct(id),
          retry: false,
        }))
      : [],
  });

  const offersQuery = useQuery({
    queryKey: ['promotions', 'public-offers', 'favorites'],
    queryFn: () => listPublicOffers(),
    retry: false,
  });

  const guestProducts: Product[] = guestProductQueries
    .map((q) => q.data)
    .filter((item): item is Product => Boolean(item));

  const isGuestLoading =
    !isAuthenticated &&
    guestIds.length > 0 &&
    guestProductQueries.some((q) => q.isPending);

  const displayProducts = isAuthenticated ? serverProducts : guestProducts;
  const offers = offersQuery.data?.results ?? [];

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        {!isAuthenticated ? (
          <section className="nataj-fav-guest-strip" role="status">
            <span className="nataj-fav-guest-lock" aria-hidden="true">
              <LockIcon size={20} />
            </span>

            <p>مفضلتك محفوظة على هذا الجهاز مؤقتًا — سجّل دخولك لمزامنتها</p>

            <Link to="/login?next=/favorites" className="nataj-fav-login-pill">
              <UserIcon size={17} />
              <span>تسجيل الدخول</span>
            </Link>
          </section>
        ) : null}

        <div className="nataj-subpage-title-bar">
          <div className="nataj-product-card-meta">
            <HeartIcon size={26} />
            <h1 className="nataj-fav-heading">
              مفضلاتي ({isAuthenticated ? serverProducts.length : guestIds.length})
            </h1>
          </div>
          <BackButton to="/" />
        </div>

        {isAuthenticated && serverFavoritesQuery.isPending ? (
          <LoadingState label="جاري تحميل قائمة المفضلة..." />
        ) : isAuthenticated && serverFavoritesQuery.isError ? (
          <ErrorState
            message="تعذر تحميل المفضلة حاليًا."
            onRetry={() => void serverFavoritesQuery.refetch()}
          />
        ) : isGuestLoading ? (
          <LoadingState label="جاري تحميل المنتجات المحفوظة..." />
        ) : displayProducts.length > 0 ? (
          <section aria-label="المنتجات المفضلة" className="nataj-product-grid-3">
            {displayProducts.map((product) => {
              const activeOffer = offers.find(
                (offer) =>
                  offer.product_id === product.id && offer.status === 'active',
              );
              const priceCurrency = formatCurrencyArabic(
                activeOffer ? activeOffer.currency : product.currency,
              );
              const remainingQty = activeOffer?.remaining_quantity ?? null;

              return (
                <article
                  key={product.id}
                  className="nataj-fav-card"
                  onClick={() =>
                    navigate(`/products/${product.id}`, {
                      state: { backTo: '/favorites' },
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      navigate(`/products/${product.id}`, {
                        state: { backTo: '/favorites' },
                      });
                    }
                  }}
                >
                  <div className="nataj-fav-card-media">
                    <img
                      src={
                        product.primary_thumbnail ||
                        product.primary_image ||
                        '/images/hero-banner.jpg'
                      }
                      alt={product.name}
                    />

                    {activeOffer ? (
                      <span className="nataj-product-badge is-offer">عرض خاص</span>
                    ) : null}

                    <button
                      type="button"
                      className="nataj-fav-heart-btn is-active"
                      aria-label={`إزالة ${product.name} من المفضلة`}
                      aria-pressed="true"
                      onClick={(event) => {
                        event.stopPropagation();
                        void toggleFavorite(product);
                      }}
                    >
                      <HeartIcon size={19} filled />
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
                            <span className="nataj-verified-inline" title="متجر موثق">
                              <VerifiedBadgeIcon size={14} />
                            </span>
                          ) : null}
                        </div>

                        <div className="nataj-product-card-meta">
                          <PinIcon size={15} />
                          <span>
                            {product.store_governorate_name} - {product.store_district_name}
                          </span>
                        </div>

                        {activeOffer ? (
                          <div className="nataj-product-card-meta">
                            <CalendarIcon size={15} />
                            <span>
                              ينتهي في:{' '}
                              {new Date(activeOffer.ends_at).toLocaleDateString('ar-YE')}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      <div className="nataj-fav-price-col">
                        {activeOffer ? (
                          <>
                            <span className="nataj-fav-old-price">
                              {formatNumericPrice(activeOffer.original_price)}
                            </span>
                            <span className="nataj-fav-discount-price">
                              {formatNumericPrice(activeOffer.discount_price)} {priceCurrency}
                            </span>
                            {typeof remainingQty === 'number' ? (
                              <span className="nataj-fav-remaining-tag">
                                <ClockIcon size={13} />
                                <span>متبقي {remainingQty} قطع</span>
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <span className="nataj-fav-regular-num">
                              {formatNumericPrice(product.price)}
                            </span>
                            <span className="nataj-fav-regular-currency">
                              {priceCurrency}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="nataj-fav-card-actions">
                      <button
                        type="button"
                        disabled={
                          product.availability_status !== 'active' ||
                          !product.is_active ||
                          product.quantity <= 0
                        }
                        className="nataj-fav-pill-btn is-olive"
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/checkout?mode=direct&productId=${product.id}&quantity=1`);
                        }}
                      >
                        <CartIcon size={16} />
                        <span>
                          {product.availability_status !== 'active' ||
                          !product.is_active ||
                          product.quantity <= 0
                            ? 'غير متوفر'
                            : 'الطلب الآن'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={
                          addingId === product.id ||
                          product.availability_status !== 'active' ||
                          !product.is_active ||
                          product.quantity <= 0
                        }
                        className="nataj-fav-pill-btn is-cream"
                        onClick={async (event) => {
                          event.stopPropagation();
                          if (addingId === product.id) return;
                          setAddingId(product.id);
                          try {
                            await addToCart(product, 1);
                            setAddedId(product.id);
                            window.setTimeout(() => {
                              setAddedId((cur) => (cur === product.id ? null : cur));
                            }, 1800);
                          } finally {
                            setAddingId(null);
                          }
                        }}
                      >
                        <CartIcon size={16} />
                        <span>
                          {addingId === product.id
                            ? 'جارٍ الإضافة...'
                            : addedId === product.id
                              ? 'تمت الإضافة ✓'
                              : 'إضافة للسلة'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        ) : null}

        {/* Bottom Stitch Botanical Dashed Showcase Section */}
        <section
          aria-label="استكشاف المفضلة"
          className="nataj-fav-empty-showcase"
        >
          <svg className="nataj-fav-corner-branch is-right" viewBox="0 0 180 160" fill="none" aria-hidden="true">
            <g opacity="0.45">
              <path d="M176 156C146 124 114 96 76 74" stroke="#99AA8C" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M98 86C78 72 68 50 76 32C94 46 102 68 98 86Z" fill="#B9C6AD" />
              <path d="M122 104C100 100 84 86 80 66C100 70 116 84 122 104Z" fill="#9CAF8E" />
              <path d="M138 118C144 96 158 80 176 74C172 96 158 112 138 118Z" fill="#C8D2BC" />
            </g>
          </svg>

          <svg className="nataj-fav-corner-branch is-left" viewBox="0 0 180 160" fill="none" aria-hidden="true">
            <g opacity="0.45">
              <path d="M4 156C34 124 66 96 104 74" stroke="#99AA8C" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M82 86C102 72 112 50 104 32C86 46 78 68 82 86Z" fill="#B9C6AD" />
              <path d="M58 104C80 100 96 86 100 66C80 70 64 84 58 104Z" fill="#9CAF8E" />
              <path d="M42 118C36 96 22 80 4 74C8 96 22 112 42 118Z" fill="#C8D2BC" />
            </g>
          </svg>

          <FavoritesBagShowcaseIcon />

          <h2>
            {displayProducts.length === 0
              ? 'لم تقم بإضافة أي منتج إلى المفضلة بعد!'
              : 'أضيفي المزيد من المنتجات إلى مفضلتكِ!'}
          </h2>
          <p>يمكنك حفظ المنتجات التي تعجبك للوصول إليها لاحقًا بسهولة</p>

          <Link to="/products" className="nataj-fav-discover-btn">
            <SearchIcon size={18} />
            <span>اكتشف المنتجات</span>
          </Link>
        </section>
      </main>
    </div>
  );
}
