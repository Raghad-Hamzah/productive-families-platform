import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarHeartIcon,
  CameraIcon,
  LammaLogo,
  SearchIcon,
} from '../components/AppIcons';
import { PlaceholderPage } from './PlaceholderPage';

const QUICK_SUGGESTIONS = [
  {
    title: 'أريد هدية لشخص مميز',
    image: '/images/suggestion-gift.jpg',
    fallbackImage: '/images/suggestion-gift.svg',
    to: '/stores',
  },
  {
    title: 'أريد منسق قريب مني لحفلة الخطوبة',
    image: '/images/suggestion-flowers.jpg',
    fallbackImage: '/images/suggestion-flowers.svg',
    to: '/stores',
  },
  {
    title: 'ابحث عن ورق عنب لذيذ',
    image: '/images/suggestion-food.jpg',
    fallbackImage: '/images/suggestion-food.svg',
    to: '/stores',
  },
];

export function HomePage() {
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    navigate(
      trimmed
        ? `/stores?search=${encodeURIComponent(trimmed)}`
        : '/stores',
    );
  }

  return (
    <section>
      <div className="home-hero-card">
        <LammaLogo />
        <h1 style={{ fontSize: '1.15rem', marginTop: '0.65rem' }}>
          منصة سوق الأسر المنتجة
        </h1>
        <p>اكتشف منتجات وأكلات وهدايا الأسر المنتجة القريبة منك</p>
      </div>

      <form className="home-search-pill" onSubmit={handleSearch}>
        <button
          type="button"
          className="icon-circle-btn"
          title="البحث بالصورة (سيتوفر في v0.3)"
          aria-label="البحث بالصورة"
          onClick={() => navigate('/stores')}
        >
          <CameraIcon size={18} />
        </button>

        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="ابحث عن منتج أو متجر..."
          aria-label="ابحث عن منتج أو متجر"
        />

        <button
          type="submit"
          className="home-search-submit"
          aria-label="بحث"
        >
          <SearchIcon size={18} />
        </button>
      </form>

      <div className="section-heading">
        <h2>اقتراحات ذكية لك</h2>
        <Link to="/stores">تصفح كل المتاجر</Link>
      </div>

      <div className="suggestions-grid">
        {QUICK_SUGGESTIONS.map((item) => (
          <Link key={item.title} to={item.to} className="suggestion-card">
            <div className="suggestion-thumb">
              <img
                src={item.image}
                alt={item.title}
                onError={(event) => {
                  if (item.fallbackImage) {
                    event.currentTarget.src = item.fallbackImage;
                  }
                }}
              />
            </div>
            <strong>{item.title}</strong>
          </Link>
        ))}
      </div>

      <Link to="/stores" className="coordinator-banner">
        <div>
          <strong style={{ display: 'block', fontSize: '1.1rem', color: 'var(--accent-primary-dark)' }}>
            نسّق مناسبتك
          </strong>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            قم بتنسيق كل ما تحتاجه لمناسبتك (سيتوفر المنسق الذكي في v0.5)
          </span>
        </div>
        <span className="icon-circle-btn" aria-hidden="true">
          <CalendarHeartIcon size={24} />
        </span>
      </Link>
    </section>
  );
}

export function StorePage() {
  return (
    <PlaceholderPage
      title="متجر الأسرة المنتجة"
      description="هذه الصفحة مخصصة لعرض منتجات المتجر."
    />
  );
}

export function StoreDashboardPage() {
  return (
    <PlaceholderPage
      title="لوحة تحكم المتجر"
      description="هذه الصفحة مخصصة لإدارة متجر الأسرة المنتجة."
    />
  );
}

export function AdminTwoFactorPage() {
  return (
    <PlaceholderPage
      title="التحقق الثنائي للإدارة"
      description="سيتم ربط شاشة التحقق الثنائي للإدارة في اليوم الخامس."
    />
  );
}

export function AdminDashboardPage() {
  return (
    <PlaceholderPage
      title="لوحة تحكم الإدارة"
      description="هذه الصفحة مخصصة لإدارة المنصة."
    />
  );
}