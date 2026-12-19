import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useFavorites } from '../app/useFavorites';
import { HeartIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { ProductCard } from '../components/ProductCard';
import { getProduct } from '../services/catalogService';
import type { Product } from '../types/catalog';
import './catalogPages.css';
import './promotionsPages.css';

export function FavoritesPage() {
  const {
    isAuthenticated,
    guestIds,
    serverProducts,
    serverFavoritesQuery,
    isFavorited,
    toggleFavorite,
  } = useFavorites();

  const guestProductQueries = useQueries({
    queries: !isAuthenticated
      ? guestIds.map((id) => ({
          queryKey: ['catalog', 'product', id],
          queryFn: () => getProduct(id),
          retry: false,
        }))
      : [],
  });

  const guestProducts: Product[] = guestProductQueries
    .map((q) => q.data)
    .filter((item): item is Product => Boolean(item));

  const isGuestLoading =
    !isAuthenticated &&
    guestIds.length > 0 &&
    guestProductQueries.some((q) => q.isPending);

  const displayProducts = isAuthenticated ? serverProducts : guestProducts;

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <div className="nataj-subpage-title-bar">
          <div className="nataj-product-card-meta">
            <HeartIcon size={26} filled />
            <h1>المفضلة ({isAuthenticated ? serverProducts.length : guestIds.length})</h1>
          </div>
          <BackButton fallbackTo="/products" />
        </div>

        {!isAuthenticated && guestIds.length > 0 ? (
          <div className="nataj-guest-sync-banner" role="status">
            <p>
              تم حفظ {guestIds.length} منتج في مفضلة هذا الجهاز. سجّل دخولك لمزامنتها مع حسابك.
            </p>
            <Link to="/login?next=/favorites" className="btn-primary">
              تسجيل الدخول للمزامنة
            </Link>
          </div>
        ) : null}

        {isAuthenticated && serverFavoritesQuery.isPending ? (
          <LoadingState label="جاري تحميل قائمة المفضلة..." />
        ) : isAuthenticated && serverFavoritesQuery.isError ? (
          <ErrorState
            message="تعذر تحميل المفضلة حاليًا."
            onRetry={() => void serverFavoritesQuery.refetch()}
          />
        ) : isGuestLoading ? (
          <LoadingState label="جاري تحميل المنتجات المحفوظة..." />
        ) : displayProducts.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="قائمة المفضلة فارغة"
              description="اضغطي على أيقونة القلب بجانب أي منتج يعجبك لحفظه هنا والرجوع إليه بسهولة."
            />
            <div className="nataj-empty-action-row">
              <Link to="/products" className="btn-primary">
                تصفح المنتجات
              </Link>
            </div>
          </div>
        ) : (
          <section aria-label="المنتجات المفضلة" className="nataj-product-grid-3">
            {displayProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorited={isFavorited(product.id)}
                onToggleFavorite={(item) => void toggleFavorite(item)}
              />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
