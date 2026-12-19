import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useFavorites } from '../app/useFavorites';
import {
  ArrowBackIcon,
  ChatIcon,
  ClipboardOrdersIcon,
  FollowPersonIcon,
  PaymentsIcon,
  PinIcon,
  PlusBoxIcon,
  SettingsIcon,
  ShareIcon,
  StoreIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { ProductCard } from '../components/ProductCard';
import { listPublicProducts } from '../services/catalogService';
import {
  followStore,
  listFollowingStores,
  unfollowStore,
} from '../services/interactionsService';
import { listPublicOffers } from '../services/promotionsService';
import { getStoreById } from '../services/storesService';
import type { StoreStatus } from '../types/stores';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

const STATUS_LABELS: Record<StoreStatus, string> = {
  approved: 'متجر معتمد',
  pending: 'قيد المراجعة',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export function StoreDetailsPage() {
  const { user, isAuthenticated } = useAuth();
  const { storeId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isFavorited, toggleFavorite } = useFavorites();

  const rawParam = storeId ?? '';
  const isUsernameSlug = rawParam.startsWith('@');
  const parsedNumericId = Number(rawParam);
  const isValidTarget = isUsernameSlug
    ? /^@[a-zA-Z0-9_]{3,50}$/.test(rawParam)
    : Number.isInteger(parsedNumericId) && parsedNumericId > 0;

  const lookupKey: number | string = isUsernameSlug
    ? rawParam
    : parsedNumericId;

  const [activeTab, setActiveTab] = useState<'products' | 'offers'>('products');
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [draftFollowState, setDraftFollowState] = useState<boolean | null>(null);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', lookupKey],
    queryFn: () => getStoreById(lookupKey),
    enabled: isValidTarget,
  });

  const resolvedStoreId = storeQuery.data?.id;

  const followingQuery = useQuery({
    queryKey: ['interactions', 'following-stores'],
    queryFn: listFollowingStores,
    enabled: isAuthenticated,
  });

  const storeProductsQuery = useQuery({
    queryKey: ['catalog', 'store-public-products', resolvedStoreId],
    queryFn: () => listPublicProducts({ store_id: resolvedStoreId }),
    enabled: Boolean(resolvedStoreId) && activeTab === 'products',
  });

  const storeOffersQuery = useQuery({
    queryKey: ['promotions', 'store-public-offers', resolvedStoreId],
    queryFn: () => listPublicOffers({ store_id: resolvedStoreId }),
    enabled: Boolean(resolvedStoreId) && activeTab === 'offers',
  });

  const followMutation = useMutation({
    mutationFn: async (currentlyFollowing: boolean) => {
      if (!resolvedStoreId) {
        return null;
      }
      return currentlyFollowing
        ? unfollowStore(resolvedStoreId)
        : followStore(resolvedStoreId);
    },
    onSuccess: (res) => {
      if (res) {
        setDraftFollowState(res.is_following);
      }
      setErrorBanner(null);
      void queryClient.invalidateQueries({
        queryKey: ['interactions', 'following-stores'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['stores', 'detail', lookupKey],
      });
    },
    onError: (err) => {
      setErrorBanner(
        extractSubmissionError(err, 'تعذر تحديث متابعة المتجر حاليًا.').message,
      );
    },
  });

  if (!isValidTarget) {
    return <ErrorState message="معرّف المتجر المطلوب غير صالح." />;
  }

  if (storeQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل بيانات المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل صفحة المتجر."
        onRetry={() => {
          void storeQuery.refetch();
        }}
      />
    );
  }

  const store = storeQuery.data;
  const isOwner = Boolean(
    user && (user.ownedStoreIds.includes(store.id) || store.owner_id === user.id),
  );
  const employeeAccess = user?.employeeStores.find(
    (entry) => entry.storeId === store.id,
  );
  const isStoreMember = isOwner || Boolean(employeeAccess);
  const empPermissions = employeeAccess?.permissions ?? [];

  const canManageProducts =
    isOwner || empPermissions.includes('manage_products');
  const canManageOrders = isOwner || empPermissions.includes('manage_orders');
  const canReplyChats =
    isOwner || empPermissions.includes('reply_to_conversations');

  const serverFollowing = Boolean(
    followingQuery.data?.results.some((entry) => entry.id === store.id),
  );
  const isFollowing = draftFollowState ?? serverFollowing;

  async function handleShareClick() {
    const sharePath = store.username
      ? `/stores/@${store.username.replace(/^@/, '')}`
      : `/stores/${store.id}`;
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${sharePath}`
        : sharePath;
    try {
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setNoticeMessage('تم نسخ رابط المتجر للمشاركة.');
        return;
      }
    } catch {
      // Fallback notice when clipboard is restricted
    }
    setNoticeMessage(`رابط المتجر: ${shareUrl}`);
  }

  function handleFollowClick() {
    if (!isAuthenticated) {
      navigate(`/login?next=${encodeURIComponent(`/stores/${rawParam}`)}`);
      return;
    }
    setErrorBanner(null);
    followMutation.mutate(isFollowing);
  }

  const products = storeProductsQuery.data?.results ?? [];
  const offers = storeOffersQuery.data?.results ?? [];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <div className="nataj-store-utility-bar">
          <button
            type="button"
            className="nataj-circle-utility"
            aria-label="مشاركة المتجر"
            title="مشاركة المتجر"
            onClick={() => void handleShareClick()}
          >
            <ShareIcon size={22} />
          </button>

          <Link
            to="/stores"
            className="nataj-circle-utility"
            aria-label="الرجوع"
            title="العودة إلى قائمة المتاجر"
          >
            <ArrowBackIcon size={22} />
          </Link>
        </div>

        <section
          aria-label="تعريف المتجر"
          className="nataj-store-identity-hero"
        >
          {store.cover_image ? (
            <div className="nataj-store-cover-preview">
              <img src={store.cover_image} alt={`غلاف ${store.name}`} />
            </div>
          ) : null}

          <div className="nataj-store-identity-main">
            <div className="nataj-store-avatar-lg" aria-hidden="true">
              {store.logo ? (
                <img src={store.logo} alt={store.name} />
              ) : (
                store.name.trim().charAt(0) || <StoreIcon size={36} />
              )}
            </div>

            <span className="nataj-vertical-divider" aria-hidden="true" />

            <div className="nataj-store-title-meta">
              <div className="nataj-store-row-title-line">
                <h1>{store.name}</h1>
                {store.is_verified_store ? (
                  <span className="nataj-verified-inline" title="متجر موثّق">
                    <VerifiedBadgeIcon size={18} />
                    <span>موثّق</span>
                  </span>
                ) : null}
                {store.username ? (
                  <span dir="ltr" className="nataj-store-handle-badge">
                    @{store.username.replace(/^@/, '')}
                  </span>
                ) : null}
              </div>

              {store.description ? (
                <p className="nataj-store-desc-lg">{store.description}</p>
              ) : null}

              <div className="nataj-store-badges-inline">
                <span className={`status-badge ${store.status}`}>
                  {STATUS_LABELS[store.status]}
                </span>

                {store.district_name || store.address ? (
                  <span className="nataj-store-loc-inline">
                    <PinIcon size={16} />
                    {[store.governorate_name, store.district_name, store.address]
                      .filter(Boolean)
                      .join(' — ')}
                  </span>
                ) : null}

                <span className="nataj-store-loc-inline">
                  <PaymentsIcon size={16} />
                  <span>
                    الدفع عند الاستلام
                    {store.has_bank_transfer ? ' • تحويل بنكي متاح' : ''}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="nataj-store-metrics-row" aria-label="إحصائيات المتجر">
            <div className="nataj-metric-cell">
              <strong>{store.likes_count ?? 0}</strong>
              <span>الإعجابات</span>
            </div>
            <span className="nataj-metric-sep" aria-hidden="true" />
            <div className="nataj-metric-cell">
              <strong>{store.followers_count ?? 0}</strong>
              <span>المتابعون</span>
            </div>
            <span className="nataj-metric-sep" aria-hidden="true" />
            <div className="nataj-metric-cell">
              <strong>{products.length}</strong>
              <span>المنتجات</span>
            </div>
          </div>

          {noticeMessage ? (
            <div className="form-banner-success" role="status">
              {noticeMessage}
            </div>
          ) : null}

          {errorBanner ? (
            <div className="form-banner-error" role="alert">
              {errorBanner}
            </div>
          ) : null}

          {isStoreMember ? (
            <div
              className="nataj-store-action-bar"
              aria-label="أدوات إدارة المتجر"
            >
              {canManageProducts ? (
                <Link
                  to={`/store/${store.id}/products/new`}
                  className="nataj-olive-pill"
                >
                  <PlusBoxIcon size={20} />
                  <span>رفع منتج</span>
                </Link>
              ) : null}

              {canManageOrders ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="يتوفر في v0.5"
                  className="nataj-sage-pill"
                >
                  <ClipboardOrdersIcon size={20} />
                  <span>الطلبات (v0.5)</span>
                </button>
              ) : null}

              {canReplyChats ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="يتوفر في v0.5"
                  className="nataj-sage-pill"
                >
                  <ChatIcon size={20} />
                  <span>المحادثات (v0.5)</span>
                </button>
              ) : null}

              <Link to={`/store/${store.id}`} className="nataj-sage-pill">
                <SettingsIcon size={20} />
                <span>إعدادات المتجر</span>
              </Link>
            </div>
          ) : (
            <div className="nataj-store-action-bar">
              <button
                type="button"
                disabled={followMutation.isPending}
                aria-pressed={isFollowing}
                className={`nataj-sage-pill nataj-action-wide${isFollowing ? ' is-following' : ''}`}
                onClick={handleFollowClick}
              >
                <FollowPersonIcon size={20} />
                <span>{isFollowing ? 'إلغاء المتابعة' : 'متابعة'}</span>
              </button>

              <button
                type="button"
                disabled
                aria-disabled="true"
                title="يتوفر في v0.5"
                className="nataj-sage-pill nataj-action-wide"
              >
                <ChatIcon size={20} />
                <span>محادثة (v0.5)</span>
              </button>
            </div>
          )}
        </section>

        <nav aria-label="أقسام المتجر" className="nataj-store-tabs-nav">
          <div className="nataj-store-tabs-grid cols-2" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'products'}
              className={`nataj-store-tab${activeTab === 'products' ? ' active' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              المنتجات
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'offers'}
              className={`nataj-store-tab${activeTab === 'offers' ? ' active' : ''}`}
              onClick={() => setActiveTab('offers')}
            >
              العروض
            </button>
          </div>
        </nav>

        {activeTab === 'products' ? (
          storeProductsQuery.isPending ? (
            <LoadingState label="جاري تحميل منتجات المتجر..." />
          ) : storeProductsQuery.isError ? (
            <ErrorState
              message="تعذر تحميل منتجات المتجر حاليًا."
              onRetry={() => void storeProductsQuery.refetch()}
            />
          ) : products.length === 0 ? (
            <EmptyState
              title="لا توجد منتجات معروضة حاليًا"
              description="لم يضف هذا المتجر منتجات نشطة حتى الآن."
            />
          ) : (
            <div className="nataj-product-grid-4">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorited={isFavorited(product.id)}
                  onToggleFavorite={(item) => void toggleFavorite(item)}
                />
              ))}
            </div>
          )
        ) : storeOffersQuery.isPending ? (
          <LoadingState label="جاري تحميل عروض المتجر..." />
        ) : storeOffersQuery.isError ? (
          <ErrorState
            message="تعذر تحميل عروض المتجر حاليًا."
            onRetry={() => void storeOffersQuery.refetch()}
          />
        ) : offers.length === 0 ? (
          <EmptyState
            title="لا توجد عروض نشطة لهذا المتجر"
            description="تابع المتجر ليصلك جديد العروض والتخفيضات عند إضافتها."
          />
        ) : (
          <div className="nataj-product-grid-4">
            {offers.map((offer) => {
              const fallbackProd = offer.product ?? {
                id: offer.product_id,
                store_id: store.id,
                store_name: store.name,
                store_governorate_id: store.governorate_id ?? 0,
                store_governorate_name: store.governorate_name ?? '',
                store_district_id: store.district_id,
                store_district_name: store.district_name ?? '',
                category_id: 0,
                category_name: '',
                name: offer.product_name ?? 'عرض خاص',
                description: offer.description ?? '',
                price: offer.original_price,
                currency: offer.currency ?? 'YER',
                quantity: offer.remaining_quantity ?? 1,
                availability_status: 'active',
                is_active: true,
                primary_image: offer.product_image ?? null,
                primary_thumbnail: offer.product_image ?? null,
                created_at: offer.created_at,
                updated_at: offer.updated_at,
              };
              return (
                <ProductCard
                  key={offer.id}
                  product={fallbackProd}
                  isFavorited={isFavorited(fallbackProd.id)}
                  onToggleFavorite={(item) => void toggleFavorite(item)}
                  offerBadge={{
                    discountPrice: offer.discount_price,
                    originalPrice: offer.original_price,
                    endsAtLabel: `ينتهي ${new Date(offer.ends_at).toLocaleDateString('ar-YE')}`,
                    remainingQuantity: offer.remaining_quantity ?? null,
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
