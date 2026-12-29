import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useFavorites } from '../app/useFavorites';
import { CameraIcon, SearchIcon } from '../components/AppIcons';
import { ProductCard } from '../components/ProductCard';
import { SmartSearchAutocomplete } from '../components/SmartSearchAutocomplete';
import { listCategories, listPublicProducts } from '../services/catalogService';
import { getActiveCampaign } from '../services/promotionsService';
import type { Product } from '../types/catalog';

type SmartSuggestionCard = {
  key: string;
  line1: string;
  line2: string;
  ariaLabel: string;
  image: string;
  fallbackImage?: string;
  alt: string;
  targetPath: string;
};

const SUGGESTION_PREFIXES = [
  'أريد باقة تشمل',
  'أبحث عن',
  'نسّق لي مناسبة مع',
  'هدية مميزة:',
  'ضيافة رائعة مع',
] as const;

const QUICK_SUGGESTIONS: SmartSuggestionCard[] = [
  {
    key: 'default-gift',
    line1: 'أريد هدية',
    line2: 'لشخص مميز',
    ariaLabel: 'أريد هدية لشخص مميز',
    image: '/images/suggestion-gift.jpg',
    fallbackImage: '/images/suggestion-gift.svg',
    alt: 'صندوق هدية بشريط زيتوني',
    targetPath: `/coordinator?occasion=${encodeURIComponent('هدية')}`,
  },
  {
    key: 'default-flowers',
    line1: 'أريد منسق قريب',
    line2: 'لحفلة الخطوبة',
    ariaLabel: 'أريد منسق قريب لحفلة الخطوبة',
    image: '/images/suggestion-flowers.png',
    fallbackImage: '/images/suggestion-flowers.svg',
    alt: 'باقة زهور بابونج بيضاء',
    targetPath: `/coordinator?occasion=${encodeURIComponent('خطوبة')}`,
  },
  {
    key: 'default-food',
    line1: 'ابحث عن ورق عنب',
    line2: 'لذيذ',
    ariaLabel: 'ابحث عن ورق عنب لذيذ',
    image: '/images/suggestion-food.png',
    fallbackImage: '/images/suggestion-food.svg',
    alt: 'طبق ورق عنب لذيذ',
    targetPath: `/coordinator?occasion=${encodeURIComponent('ضيافة')}&q=${encodeURIComponent('ورق عنب')}`,
  },
];

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.floor(seed * 2147483647) || 1;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (s * 48271) % 2147483647;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDbSuggestions(
  products: Product[],
  randomSeed: number,
): SmartSuggestionCard[] {
  const withImages = products.filter(
    (p) => Boolean(p.primary_thumbnail || p.primary_image),
  );
  if (withImages.length === 0) {
    return QUICK_SUGGESTIONS;
  }

  const shuffled = seededShuffle(withImages, randomSeed);
  const cards: SmartSuggestionCard[] = shuffled.map((product, idx) => {
    const prefix = SUGGESTION_PREFIXES[idx % SUGGESTION_PREFIXES.length];
    const imgUrl =
      product.primary_thumbnail ||
      product.primary_image ||
      '/images/hero-banner.jpg';
    const label = `${prefix} ${product.name}`;
    return {
      key: `db-prod-${product.id}`,
      line1: prefix,
      line2: product.name,
      ariaLabel: label,
      image: imgUrl,
      fallbackImage: '/images/hero-banner.jpg',
      alt: product.name,
      targetPath: `/coordinator?q=${encodeURIComponent(product.name)}`,
    };
  });

  // إذا كان عدد المنتجات في القاعدة أقل من 3، أكمِل بالبطاقات الافتراضية
  if (cards.length < 3) {
    return [...cards, ...QUICK_SUGGESTIONS.slice(0, 3 - cards.length)];
  }
  return cards;
}

function NatajHeroSprig({ flipped = false }: { flipped?: boolean }) {
  return (
    <svg
      width="78"
      height="44"
      viewBox="0 0 78 44"
      fill="none"
      className={`nataj-hero-sprig${flipped ? ' flipped' : ''}`}
      aria-hidden="true"
    >
      <path
        d="M6 34C26 30 48 21 70 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M22 29C16 20 19 11 28 8C30 17 27 24 22 29Z"
        fill="currentColor"
        fillOpacity="0.8"
      />
      <path
        d="M38 22C33 13 37 5 46 3C47 12 43 18 38 22Z"
        fill="currentColor"
        fillOpacity="0.75"
      />
      <path
        d="M54 14C51 7 55 2 63 2C62 9 58 13 54 14Z"
        fill="currentColor"
        fillOpacity="0.65"
      />
      <path
        d="M28 28C34 34 42 35 48 30C42 26 34 25 28 28Z"
        fill="currentColor"
        fillOpacity="0.7"
      />
      <path
        d="M44 21C50 26 58 26 64 21C58 17 50 17 44 21Z"
        fill="currentColor"
        fillOpacity="0.65"
      />
    </svg>
  );
}

function NatajHeroBranch() {
  return (
    <svg
      className="nataj-hero-branch"
      viewBox="0 0 150 320"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M142 310C118 235 116 140 138 20"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M128 240C98 228 80 206 72 184C98 190 118 212 128 240Z"
        fill="currentColor"
        fillOpacity="0.7"
      />
      <path
        d="M122 185C92 170 74 146 68 122C94 132 112 156 122 185Z"
        fill="currentColor"
        fillOpacity="0.65"
      />
      <path
        d="M124 128C96 114 82 92 78 68C102 80 116 102 124 128Z"
        fill="currentColor"
        fillOpacity="0.6"
      />
      <path
        d="M132 74C110 60 98 42 96 22C116 34 126 52 132 74Z"
        fill="currentColor"
        fillOpacity="0.55"
      />
      <path
        d="M134 275C110 266 94 250 88 232C110 238 126 254 134 275Z"
        fill="currentColor"
        fillOpacity="0.6"
      />
      <path
        d="M128 205C142 192 148 176 148 158C136 170 130 186 128 205Z"
        fill="currentColor"
        fillOpacity="0.5"
      />
      <path
        d="M125 148C138 136 146 120 146 104C134 114 128 130 125 148Z"
        fill="currentColor"
        fillOpacity="0.5"
      />
    </svg>
  );
}

function NatajBotanicalLeaf({ flipped = false }: { flipped?: boolean }) {
  return (
    <svg
      className={`nataj-banner-leaf${flipped ? ' left' : ' right'}`}
      viewBox="0 0 140 140"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M22 136C36 96 62 60 104 28"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M34 106C20 88 22 66 36 54C46 70 42 90 34 106Z"
        fill="currentColor"
      />
      <path
        d="M54 80C44 60 48 40 66 30C70 50 64 68 54 80Z"
        fill="currentColor"
        fillOpacity="0.85"
      />
      <path
        d="M76 56C72 38 78 22 96 16C96 34 88 48 76 56Z"
        fill="currentColor"
        fillOpacity="0.75"
      />
      <path
        d="M48 104C66 110 86 104 98 90C80 84 62 90 48 104Z"
        fill="currentColor"
        fillOpacity="0.85"
      />
      <path
        d="M68 78C86 82 104 74 114 60C96 56 80 64 68 78Z"
        fill="currentColor"
        fillOpacity="0.75"
      />
    </svg>
  );
}

function NatajChevronIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 6L15 12L9 18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NatajCalendarHeartIcon() {
  return (
    <svg
      width="68"
      height="68"
      viewBox="0 0 56 56"
      fill="none"
      className="nataj-calendar-svg"
      aria-hidden="true"
    >
      <rect
        x="10"
        y="13"
        width="36"
        height="33"
        rx="6"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <path
        d="M18 9V16M25 9V16M31 9V16M38 9V16"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M28 38C28 38 19.5 32.5 19.5 26.8C19.5 24.2 21.5 22.2 24 22.2C25.7 22.2 27.2 23.1 28 24.5C28.8 23.1 30.3 22.2 32 22.2C34.5 22.2 36.5 24.2 36.5 26.8C36.5 32.5 28 38 28 38Z"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M46 11L47 13.5L49.5 14.5L47 15.5L46 18L45 15.5L42.5 14.5L45 13.5L46 11Z"
        fill="currentColor"
      />
      <path
        d="M7 33L7.8 34.8L9.6 35.6L7.8 36.4L7 38.2L6.2 36.4L4.4 35.6L6.2 34.8L7 33Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function HomePage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(
    undefined,
  );
  const [randomSeed] = useState(() => Math.random());
  const [suggestionOffset, setSuggestionOffset] = useState(0);
  const [isSuggestionsPaused, setIsSuggestionsPaused] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const { isFavorited, toggleFavorite } = useFavorites();

  const activeCampaignQuery = useQuery({
    queryKey: ['promotions', 'active-campaign'],
    queryFn: getActiveCampaign,
    retry: false,
    staleTime: 2 * 60 * 1000,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', 'public'],
    queryFn: () => listCategories({ is_active: true }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const suggestionsProductsQuery = useQuery({
    queryKey: ['catalog', 'home-suggestions-pool'],
    queryFn: () => listPublicProducts({}),
    retry: false,
    staleTime: 2 * 60 * 1000,
  });

  const discoverProductsQuery = useQuery({
    queryKey: ['catalog', 'home-discover', selectedCategoryId ?? null],
    queryFn: () =>
      listPublicProducts({
        category_id: selectedCategoryId,
      }),
    retry: false,
    staleTime: 60 * 1000,
  });

  const smartSuggestions = useMemo(
    () =>
      buildDbSuggestions(
        suggestionsProductsQuery.data?.results ?? [],
        randomSeed,
      ),
    [suggestionsProductsQuery.data?.results, randomSeed],
  );

  // تحريك الاقتراحات أفقيًا كل 3 ثوانٍ تلقائيًا مع التوقف عند تمرير المؤشر
  useEffect(() => {
    if (smartSuggestions.length <= 3 || isSuggestionsPaused) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setSuggestionOffset((prev) => (prev + 1) % smartSuggestions.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [smartSuggestions.length, isSuggestionsPaused]);

  const visibleSuggestions = useMemo(() => {
    const total = smartSuggestions.length;
    if (total <= 3) return smartSuggestions;
    return [0, 1, 2].map((i) => smartSuggestions[(suggestionOffset + i) % total]);
  }, [smartSuggestions, suggestionOffset]);

  const activeCampaign = activeCampaignQuery.data;
  const hasCampaignBanner = Boolean(activeCampaign?.home_banner_image);
  const categories = categoriesQuery.data?.results ?? [];
  const discoverProducts = (discoverProductsQuery.data?.results ?? []).slice(0, 8);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const previewUrl =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : undefined;
    event.target.value = '';
    navigate('/search', {
      state: {
        imageFile: file,
        ...(previewUrl ? { previewUrl } : {}),
      },
    });
  }

  return (
    <div className="nataj-home-page">
      <h1 className="sr-only">منصة سوق الأسر المنتجة</h1>

      {/* Hero Section */}
      <section
        className={`nataj-hero${hasCampaignBanner ? ' has-campaign-banner' : ''}`}
      >
        <img
          src={
            hasCampaignBanner && activeCampaign?.home_banner_image
              ? activeCampaign.home_banner_image
              : '/images/hero-banner.jpg'
          }
          alt={
            hasCampaignBanner && activeCampaign
              ? `خلفية حملة المناسبات والمواسم: ${activeCampaign.name}`
              : 'منتجات يدوية تقليدية من نتاج: حقيبة قش مطرزة وإبريق أزهار البابونج'
          }
          className="nataj-hero-bg"
          onError={(event) => {
            event.currentTarget.src = '/images/hero-banner.svg';
          }}
        />

        <div className="nataj-hero-fade" aria-hidden="true" />
        <NatajHeroBranch />

        <div className="nataj-hero-container">
          <div className="nataj-hero-column">
            <div className="nataj-hero-brand-row">
              <NatajHeroSprig />
              <div className="nataj-hero-title">نتاج</div>
              <NatajHeroSprig flipped />
            </div>

            <div className="nataj-hero-subtitle-row">
              <span className="nataj-subtitle-line" aria-hidden="true" />
              <p className="nataj-hero-subtitle">من ايدينا.. ليصلكم</p>
              <span className="nataj-subtitle-spacer" aria-hidden="true" />
            </div>

            <form
              className="nataj-search-bar"
              style={{ position: 'relative' }}
              role="search"
              onSubmit={handleSearch}
              noValidate
            >
              <button
                type="submit"
                className="nataj-search-submit"
                aria-label="بحث"
              >
                <SearchIcon size={22} />
              </button>

              <input
                id="hero-search-input"
                type="search"
                value={searchQuery}
                onFocus={() => setAcOpen(true)}
                onBlur={() => window.setTimeout(() => setAcOpen(false), 180)}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setAcOpen(true);
                }}
                placeholder="ابحث عن منتج"
                aria-label="ابحث عن منتج"
              />

              <SmartSearchAutocomplete
                query={searchQuery}
                open={acOpen}
                onClose={() => setAcOpen(false)}
              />

              <span className="nataj-search-divider" aria-hidden="true" />

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="اختيار صورة للبحث"
                onChange={handleImageSelect}
              />

              <button
                type="button"
                className="nataj-camera-btn"
                aria-label="البحث بالصورة"
                title="اختيار صورة من المعرض للبحث عن منتج"
                onClick={() => galleryInputRef.current?.click()}
              >
                <CameraIcon size={22} />
              </button>
            </form>

            {activeCampaign ? (
              <div className="nataj-hero-campaign-cta-wrap">
                <Link to="/campaign" className="nataj-hero-campaign-cta">
                  تصفح منتجات {activeCampaign.name}
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Smart Suggestions Section */}
      <section className="nataj-section">
        <div className="nataj-section-heading">
          <h2>اقتراحات ذكية لك</h2>
          <div className="nataj-heading-line" aria-hidden="true" />
        </div>

        <div
          className="nataj-suggestions-carousel"
          onMouseEnter={() => setIsSuggestionsPaused(true)}
          onMouseLeave={() => setIsSuggestionsPaused(false)}
        >
          <div className="nataj-suggestions-grid is-animated">
            {visibleSuggestions.map((item) => (
              <button
                key={`${item.key}-${suggestionOffset}`}
                type="button"
                className="nataj-suggestion-card nataj-suggestion-slide-in"
                title="ابدأ التنسيق الذكي الآن"
                aria-label={item.ariaLabel}
                onClick={() => navigate(item.targetPath)}
              >
                <span className="nataj-card-arrow" aria-hidden="true">
                  <NatajChevronIcon size={18} />
                </span>

                <div className="nataj-card-copy">
                  <p>{item.line1}</p>
                  <p>{item.line2}</p>
                </div>

                <img
                  src={item.image}
                  alt={item.alt}
                  className="nataj-card-image"
                  onError={(event) => {
                    if (item.fallbackImage) {
                      event.currentTarget.src = item.fallbackImage;
                    }
                  }}
                />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Banner: نسق مناسبتك */}
      <section className="nataj-banner-section">
        <button
          type="button"
          className="nataj-coordinator-banner"
          title="ابدأ تنسيق مناسبتك مع المنسّق الذكي"
          aria-label="نسق مناسبتك"
          onClick={() => navigate('/coordinator')}
        >
          <NatajBotanicalLeaf />
          <NatajBotanicalLeaf flipped />

          <div className="nataj-banner-arrow" aria-hidden="true">
            <NatajChevronIcon size={32} />
          </div>

          <div className="nataj-banner-copy">
            <h2>نسق مناسبتك</h2>
            <p>قم بتنسيق كل ماتحتاجه لمناسبتك</p>
          </div>

          <div className="nataj-banner-visual">
            <span className="nataj-banner-divider" aria-hidden="true" />
            <NatajCalendarHeartIcon />
          </div>
        </button>
      </section>

      {/* Discover Section below Coordinator Banner */}
      <section
        className="nataj-section nataj-home-discover-section"
        aria-label="اكتشف منتجات نتاج"
      >
        <div className="nataj-section-heading">
          <h2>اكتشف منتجات نتاج</h2>
          <div className="nataj-heading-line" aria-hidden="true" />
          <Link to="/products" className="nataj-discover-more-link">
            تصفح جميع المنتجات
          </Link>
        </div>

        <div className="nataj-home-cat-strip" role="tablist" aria-label="التصنيفات">
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategoryId === undefined}
            className={`nataj-home-cat-pill${selectedCategoryId === undefined ? ' is-active' : ''}`}
            onClick={() => setSelectedCategoryId(undefined)}
          >
            الكل
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === cat.id}
              className={`nataj-home-cat-pill${selectedCategoryId === cat.id ? ' is-active' : ''}`}
              onClick={() =>
                setSelectedCategoryId((prev) =>
                  prev === cat.id ? undefined : cat.id,
                )
              }
            >
              {cat.name}
            </button>
          ))}
        </div>

        {discoverProductsQuery.isPending ? (
          <p className="nataj-home-discover-status">جارٍ تحميل المنتجات...</p>
        ) : discoverProducts.length > 0 ? (
          <div className="nataj-home-products-grid">
            {discoverProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorited={isFavorited(product.id)}
                onToggleFavorite={(p) => void toggleFavorite(p)}
              />
            ))}
          </div>
        ) : (
          <div className="nataj-home-discover-empty">
            <p>لا توجد منتجات مطابقة في هذا التصنيف حاليًا.</p>
            <Link to="/products" className="nataj-discover-more-link">
              انتقل إلى صفحة الاكتشاف
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}