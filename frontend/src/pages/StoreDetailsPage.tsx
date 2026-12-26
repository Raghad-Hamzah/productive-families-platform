import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useFavorites } from '../app/useFavorites';
import {
  ChatIcon,
  ClipboardOrdersIcon,
  CloseIcon,
  FollowPersonIcon,
  PaymentsIcon,
  PinIcon,
  PlusBoxIcon,
  SettingsIcon,
  ShareIcon,
  StoreIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { AiRecommendationsList } from '../components/AnalyticsCharts';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import {
  ImageLightbox,
  type LightboxImageItem,
} from '../components/ImageLightbox';
import { LoadingState } from '../components/LoadingState';
import { ProductCard } from '../components/ProductCard';
import { getStoreAnalytics } from '../services/analyticsService';
import { listPublicProducts } from '../services/catalogService';
import {
  followStore,
  listFollowingStores,
  unfollowStore,
} from '../services/interactionsService';
import { createOrOpenConversation } from '../services/messagingService';
import { listPublicOffers } from '../services/promotionsService';
import { getStoreById } from '../services/storesService';
import { extractSubmissionError } from '../utils/formErrors';
import './analyticsPages.css';
import './catalogPages.css';
import './promotionsPages.css';

type StoreDetailsLocationState = {
  successMessage?: string;
} | null;

export function StoreDetailsPage() {
  const { user, isAuthenticated } = useAuth();
  const { storeId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isFavorited, toggleFavorite } = useFavorites();

  const initialNotice =
    ((location.state as StoreDetailsLocationState)?.successMessage) ?? null;

  const rawParam = storeId ?? '';
  const isUsernameSlug = rawParam.startsWith('@');
  const parsedNumericId = Number(rawParam);
  const isValidTarget = isUsernameSlug
    ? /^@[a-zA-Z0-9_]{3,50}$/.test(rawParam)
    : Number.isInteger(parsedNumericId) && parsedNumericId > 0;

  const lookupKey: number | string = isUsernameSlug
    ? rawParam
    : parsedNumericId;

  const [activeTab, setActiveTab] = useState<
    'products' | 'offers' | 'recommendations'
  >('products');
  const [noticeMessage] = useState<string | null>(initialNotice);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [draftFollowState, setDraftFollowState] = useState<boolean | null>(null);
  const [draftFollowersCount, setDraftFollowersCount] = useState<number | null>(
    null,
  );
  const [storeLightboxImages, setStoreLightboxImages] = useState<
    LightboxImageItem[]
  >([]);
  const [storeLightboxIndex, setStoreLightboxIndex] = useState(0);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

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

  const canQueryStoreAnalytics = Boolean(
    resolvedStoreId &&
      user &&
      (user.ownedStoreIds.includes(resolvedStoreId) ||
        storeQuery.data?.owner_id === user.id ||
        user.employeeStores.some(
          (entry) =>
            entry.storeId === resolvedStoreId &&
            entry.permissions.includes('view_analytics'),
        )),
  );

  const storeRecommendationsQuery = useQuery({
    queryKey: ['stores', 'analytics', resolvedStoreId],
    queryFn: () => getStoreAnalytics(resolvedStoreId as number),
    enabled: canQueryStoreAnalytics && activeTab === 'recommendations',
    retry: false,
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
        if (typeof res.followers_count === 'number') {
          setDraftFollowersCount(res.followers_count);
        }
      }
      setErrorBanner(null);
      void queryClient.invalidateQueries({
        queryKey: ['interactions', 'following-stores'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['stores'],
      });
    },
    onError: (err) => {
      setErrorBanner(
        extractSubmissionError(err, 'تعذر تحديث متابعة المتجر حاليًا.').message,
      );
    },
  });

  const startChatMutation = useMutation({
    mutationFn: () => createOrOpenConversation({ store_id: resolvedStoreId! }),
    onSuccess: (conv) => {
      navigate(`/messages?conversation=${conv.id}`);
    },
    onError: (err) => {
      setErrorBanner(
        extractSubmissionError(err, 'تعذر فتح المحادثة مع المتجر حاليًا.').message,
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
  const canViewAnalytics =
    isOwner || empPermissions.includes('view_analytics');

  const serverFollowing = Boolean(
    followingQuery.data?.results.some((entry) => entry.id === store.id),
  );
  const isFollowing = draftFollowState ?? serverFollowing;

  const sharePath = store.username
    ? `/stores/@${store.username.replace(/^@/, '')}`
    : `/stores/${store.id}`;
  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${sharePath}`
      : sharePath;

  async function handleShareClick() {
    setShareCopied(false);
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: store.name,
          text: store.description || `تصفح متجر ${store.name} على نتاج`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
      }
    }
    setShareModalOpen(true);
  }

  async function handleManualCopyShare() {
    try {
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setShareCopied(true);
      }
    } catch {
      setShareCopied(false);
    }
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

          <BackButton fallbackTo="/stores" label="العودة" />
        </div>

        <section
          aria-label="تعريف المتجر"
          className="nataj-store-identity-hero"
        >
          <div className="nataj-store-identity-main">
            {store.logo ? (
              <button
                type="button"
                className="nataj-store-avatar-lg"
                aria-label={`عرض صورة متجر ${store.name} مكبرة`}
                title="اضغط لعرض الصورة مكبرة وتنزيلها"
                style={{ cursor: 'zoom-in', padding: 0, border: 'none' }}
                onClick={() => {
                  const imgs: LightboxImageItem[] = [
                    {
                      url: store.logo as string,
                      alt: `شعار متجر ${store.name}`,
                      filename: `${store.name.replace(/\s+/g, '-')}-logo.jpg`,
                    },
                  ];
                  if (store.cover_image) {
                    imgs.push({
                      url: store.cover_image,
                      alt: `غلاف متجر ${store.name}`,
                      filename: `${store.name.replace(/\s+/g, '-')}-cover.jpg`,
                    });
                  }
                  setStoreLightboxImages(imgs);
                  setStoreLightboxIndex(0);
                }}
              >
                <img src={store.logo} alt={store.name} />
              </button>
            ) : (
              <div className="nataj-store-avatar-lg" aria-hidden="true">
                {store.name.trim().charAt(0) || <StoreIcon size={36} />}
              </div>
            )}

            <span className="nataj-vertical-divider" aria-hidden="true" />

            <div className="nataj-store-title-meta">
              <div className="nataj-store-row-title-line">
                <h1>{store.name}</h1>
                {store.is_verified_store ? (
                  <span
                    className="nataj-verified-inline"
                    title="متجر موثّق"
                    aria-label="متجر موثّق"
                  >
                    <VerifiedBadgeIcon size={18} />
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
                {store.district_name || store.address ? (
                  <span className="nataj-store-loc-inline">
                    <PinIcon size={16} />
                    {[store.governorate_name, store.district_name, store.address]
                      .filter(Boolean)
                      .join(' — ')}
                  </span>
                ) : null}

                {store.show_on_map && store.latitude && store.longitude ? (
                  <Link
                    to={`/stores/map?storeId=${store.id}`}
                    className="nataj-store-loc-inline"
                    style={{ color: '#3e4f37', fontWeight: 700 }}
                  >
                    <PinIcon size={16} />
                    <span>عرض الموقع على الخريطة</span>
                  </Link>
                ) : null}

                {store.cover_image ? (
                  <button
                    type="button"
                    className="nataj-store-loc-inline"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: '#3e4f37',
                      fontWeight: 700,
                      fontFamily: 'inherit',
                    }}
                    onClick={() => {
                      const imgs: LightboxImageItem[] = [
                        {
                          url: store.cover_image as string,
                          alt: `غلاف متجر ${store.name}`,
                          filename: `${store.name.replace(/\s+/g, '-')}-cover.jpg`,
                        },
                      ];
                      if (store.logo) {
                        imgs.push({
                          url: store.logo,
                          alt: `شعار متجر ${store.name}`,
                          filename: `${store.name.replace(/\s+/g, '-')}-logo.jpg`,
                        });
                      }
                      setStoreLightboxImages(imgs);
                      setStoreLightboxIndex(0);
                    }}
                  >
                    <span>🖼️ عرض غلاف المتجر</span>
                  </button>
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
              <strong>{draftFollowersCount ?? store.followers_count ?? 0}</strong>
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
                <Link
                  to={`/store/${store.id}/orders`}
                  className="nataj-sage-pill"
                >
                  <ClipboardOrdersIcon size={20} />
                  <span>الطلبات</span>
                </Link>
              ) : null}

              {canReplyChats ? (
                <Link
                  to={`/store/${store.id}/messages`}
                  className="nataj-sage-pill"
                >
                  <ChatIcon size={20} />
                  <span>المحادثات</span>
                </Link>
              ) : null}

              <Link to={`/store/${store.id}`} className="nataj-sage-pill">
                <SettingsIcon size={20} />
                <span>لوحة المتجر</span>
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
                disabled={startChatMutation.isPending}
                className="nataj-sage-pill nataj-action-wide"
                onClick={() => {
                  if (!isAuthenticated) {
                    navigate(
                      `/login?next=${encodeURIComponent(`/stores/${rawParam}`)}`,
                    );
                    return;
                  }
                  startChatMutation.mutate();
                }}
              >
                <ChatIcon size={20} />
                <span>محادثة</span>
              </button>
            </div>
          )}
        </section>

        <nav aria-label="أقسام المتجر" className="nataj-store-tabs-nav">
          <div
            className={`nataj-store-tabs-grid ${canViewAnalytics ? 'cols-3' : 'cols-2'}`}
            role="tablist"
          >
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

            {canViewAnalytics ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'recommendations'}
                className={`nataj-store-tab${activeTab === 'recommendations' ? ' active' : ''}`}
                onClick={() => setActiveTab('recommendations')}
              >
                التوصيات
              </button>
            ) : null}
          </div>
        </nav>

        {activeTab === 'recommendations' && canViewAnalytics ? (
          storeRecommendationsQuery.isPending ? (
            <LoadingState label="جاري تحميل التوصيات الذكية لمتجرك..." />
          ) : storeRecommendationsQuery.isError ||
            !storeRecommendationsQuery.data ? (
            <ErrorState
              message="تعذر تحميل التوصيات الذكية للمتجر حاليًا."
              onRetry={() => void storeRecommendationsQuery.refetch()}
            />
          ) : (
            <AiRecommendationsList
              title="التوصيات الذكية لمتجرك"
              summary={storeRecommendationsQuery.data.insights_summary}
              recommendations={storeRecommendationsQuery.data.recommendations}
            />
          )
        ) : activeTab === 'products' ? (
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

      <ImageLightbox
        open={storeLightboxImages.length > 0}
        images={storeLightboxImages}
        currentIndex={storeLightboxIndex}
        onChangeIndex={setStoreLightboxIndex}
        onClose={() => setStoreLightboxImages([])}
        ariaLabel={`عرض صورة متجر ${store.name} مكبرة`}
      />

      {shareModalOpen ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-store-heading"
            className="nataj-inline-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="share-store-heading">مشاركة المتجر</h2>
              <button
                type="button"
                className="nataj-modal-close-btn"
                aria-label="إغلاق"
                onClick={() => setShareModalOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <p style={{ margin: '0 0 0.75rem', color: '#444840' }}>
              شارك رابط متجر <strong>{store.name}</strong> مع الآخرين عبر تطبيقات التواصل أو بنسخ الرابط:
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem' }}>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${store.name} ${shareUrl}`)}`}
                target="_blank"
                rel="noreferrer"
                className="nataj-sage-pill"
              >
                واتساب
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(store.name)}`}
                target="_blank"
                rel="noreferrer"
                className="nataj-sage-pill"
              >
                تيليجرام
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(store.name)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noreferrer"
                className="nataj-sage-pill"
              >
                إكس (X)
              </a>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                readOnly
                dir="ltr"
                value={shareUrl}
                aria-label="رابط المتجر"
                className="nataj-pill-input"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="nataj-olive-pill"
                onClick={() => void handleManualCopyShare()}
              >
                {shareCopied ? 'تم النسخ ✓' : 'نسخ'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
