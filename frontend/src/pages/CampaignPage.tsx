import {
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useFavorites } from '../app/useFavorites';
import { CameraIcon, SearchIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { ProductCard } from '../components/ProductCard';
import { safeHexColorSchema } from '../schemas/commonSchemas';
import {
  getActiveCampaign,
  listCampaignProducts,
} from '../services/promotionsService';
import './catalogPages.css';
import './promotionsPages.css';

function toSafeHex(value: string | undefined, fallback: string): string {
  const checked = safeHexColorSchema.safeParse(value);
  return checked.success ? checked.data : fallback;
}

export function CampaignPage() {
  const navigate = useNavigate();
  const { isFavorited, toggleFavorite } = useFavorites();
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const campaignQuery = useQuery({
    queryKey: ['promotions', 'active-campaign'],
    queryFn: getActiveCampaign,
    retry: false,
  });

  const activeCampaign = campaignQuery.data;

  const productsQuery = useQuery({
    queryKey: ['promotions', 'campaign-products', activeCampaign?.id ?? null],
    queryFn: () => listCampaignProducts(activeCampaign?.id),
    enabled: Boolean(activeCampaign),
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedSearch(searchInput.trim());
  }

  function handleCameraFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    const previewUrl =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : undefined;
    navigate('/search', { state: { imageFile: file, previewUrl } });
  }

  if (campaignQuery.isPending) {
    return (
      <div className="nataj-subpage-shell">
        <div className="nataj-subpage-container">
          <LoadingState label="جاري تحميل حملة المناسبات والمواسم..." />
        </div>
      </div>
    );
  }

  if (campaignQuery.isError) {
    return (
      <div className="nataj-subpage-shell">
        <div className="nataj-subpage-container">
          <ErrorState
            message="تعذر تحميل بيانات حملة المناسبات والمواسم حاليًا."
            onRetry={() => void campaignQuery.refetch()}
          />
        </div>
      </div>
    );
  }

  if (!activeCampaign) {
    return (
      <div className="nataj-subpage-shell">
        <BotanicalCornerDecor />
        <div className="nataj-subpage-container">
          <div className="nataj-subpage-title-bar">
            <h1>حملة المناسبات والمواسم</h1>
            <BackButton to="/" />
          </div>
          <EmptyState
            title="لا توجد حملة مناسبات ومواسم نشطة حاليًا"
            description="تابعينا في المواسم القادمة لاكتشاف أبرز تشكيلات حملات المناسبات الخاصة والمواسم."
          />
          <div className="nataj-empty-action-row">
            <Link to="/products" className="btn-primary">
              تصفح جميع المنتجات
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const campaignVars = {
    '--campaign-primary': toSafeHex(activeCampaign.primary_color, '#55674d'),
    '--campaign-secondary': toSafeHex(activeCampaign.secondary_color, '#c9a76a'),
    '--campaign-bg': toSafeHex(activeCampaign.card_color, '#faf5ee'),
    '--campaign-accent': toSafeHex(activeCampaign.text_color, '#1c1c18'),
  } as CSSProperties;

  const rawItems = productsQuery.data?.results ?? [];
  const items = appliedSearch.trim()
    ? rawItems.filter((prod) =>
        `${prod.name} ${prod.description ?? ''} ${prod.store_name}`
          .toLowerCase()
          .includes(appliedSearch.trim().toLowerCase()),
      )
    : rawItems;
  const bannerImage =
    activeCampaign.page_banner_image || activeCampaign.home_banner_image;

  return (
    <div
      className="nataj-subpage-shell nataj-campaign-page"
      style={campaignVars}
    >
      <BotanicalCornerDecor />

      <div className="nataj-subpage-container">
        <section
          aria-label="بحث في حملة المناسبات والمواسم"
          className="nataj-top-search-row"
        >
          <BackButton to="/" />

          <form onSubmit={handleSearchSubmit} className="nataj-pill-search-bar">
            <button
              type="submit"
              aria-label="بحث"
              className="nataj-search-submit-circle"
            >
              <SearchIcon size={20} />
            </button>

            <input
              type="search"
              aria-label="ابحث في منتجات الحملة"
              placeholder={`ابحث في منتجات ${activeCampaign.name}...`}
              className="nataj-pill-search-input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />

            <button
              type="button"
              aria-label="البحث بالصورة"
              title="البحث بالصورة"
              className="nataj-search-camera-btn"
              onClick={() => cameraInputRef.current?.click()}
            >
              <CameraIcon size={22} />
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              aria-label="اختيار صورة للبحث"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              onChange={handleCameraFile}
            />
          </form>
        </section>

        <section className="nataj-campaign-hero" aria-label={activeCampaign.name}>
          {bannerImage ? (
            <img
              src={bannerImage}
              alt={activeCampaign.name}
              className="nataj-campaign-hero-img"
            />
          ) : null}
          <div className="nataj-campaign-hero-scrim" aria-hidden="true" />
          <div className="nataj-campaign-hero-content">
            <span className="nataj-campaign-badge">حملة مناسبات ومواسم نشطة</span>
            <h1>{activeCampaign.name}</h1>
            {activeCampaign.description ? (
              <p>{activeCampaign.description}</p>
            ) : null}
          </div>
        </section>

        {productsQuery.isPending ? (
          <LoadingState label="جاري تحميل منتجات الحملة..." />
        ) : productsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل منتجات حملة المناسبات والمواسم."
            onRetry={() => void productsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مشاركة مطابقة حاليًا"
            description="جرّب كلمة بحث أخرى أو استعرض جميع منتجات الحملة."
          />
        ) : (
          <section aria-label="منتجات الحملة" className="nataj-product-grid-4">
            {items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorited={isFavorited(product.id)}
                onToggleFavorite={(prod) => void toggleFavorite(prod)}
              />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
