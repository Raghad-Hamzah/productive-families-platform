import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BellIcon,
  CartIcon,
  DiscoverGridIcon,
  HomeIcon,
  LammaLogo,
  StoreIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';
import '../pages/homeDesign.css';

function NatajBrandMark() {
  return (
    <svg
      className="nataj-brand-svg"
      width="48"
      height="48"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M23 21C23 14.4 28.4 9 35 9C41.6 9 47 14.4 47 21"
        stroke="#465A3D"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <path
        d="M35 16H47C51.4 16 55 19.6 55 24V44L35 24V16Z"
        fill="#C6BA98"
      />
      <path
        d="M11 33C11 23 19.5 18 27 25.5L51.5 50C53.2 51.7 51.5 55 48.5 54.5C45.8 54 43.2 52 40.5 49.2L22 30.7C17 25.7 13 30 13 36V49C13 51.2 11 52.5 11 50V33Z"
        fill="#3E4F37"
      />
      <path
        d="M13 48.5C19 42 29.5 39 39.5 46.5C32.5 45.2 26.5 48 21.5 52C17.5 55.2 13 53.5 13 48.5Z"
        fill="#8E946E"
      />
      <rect x="20" y="34" width="3.8" height="3.8" rx="0.8" fill="#C6BA98" />
      <rect x="25" y="34" width="3.8" height="3.8" rx="0.8" fill="#C6BA98" />
      <rect x="20" y="39" width="3.8" height="3.8" rx="0.8" fill="#C6BA98" />
      <rect x="25" y="39" width="3.8" height="3.8" rx="0.8" fill="#C6BA98" />
    </svg>
  );
}

export function PublicLayout() {
  const { user, isAuthenticated, signOut } = useAuth();
  const location = useLocation();
  const isHome = location.pathname === '/';

  const hasStoreAccess = Boolean(
    user && (user.ownedStoreIds.length > 0 || user.employeeStores.length > 0),
  );
  const hasAdminAccess = Boolean(
    user && (user.isSuperuser || user.adminPermissions.length > 0),
  );
  const adminTargetPath = user?.adminTwoFactorVerified
    ? '/admin'
    : '/admin/2fa';

  if (isHome) {
    return (
      <div className="app-shell is-home-page">
        <header className="nataj-header">
          <div className="nataj-header-inner">
            <div className="nataj-header-right">
              <Link
                to="/"
                className="nataj-brand-link"
                aria-label="نتاج الرئيسية"
              >
                <NatajBrandMark />
              </Link>

              <span className="nataj-header-divider" aria-hidden="true" />

              <nav className="nataj-header-nav" aria-label="التنقل الرئيسي">
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <HomeIcon size={18} filled={isActive} />
                      <span>الرئيسية</span>
                    </>
                  )}
                </NavLink>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="nataj-nav-link nataj-nav-disabled"
                  title="سيتوفر في v0.3"
                >
                  <DiscoverGridIcon size={18} />
                  <span>اكتشف</span>
                </button>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="nataj-nav-link nataj-nav-disabled"
                  title="سيتوفر في v0.4"
                >
                  <TagIcon size={18} />
                  <span>العروض</span>
                </button>

                <NavLink
                  to="/stores"
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <StoreIcon size={18} />
                  <span>المتاجر</span>
                </NavLink>

                <NavLink
                  to={isAuthenticated ? '/profile' : '/login'}
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <UserIcon size={18} />
                  <span>حسابي</span>
                </NavLink>

                {isAuthenticated && hasStoreAccess ? (
                  <Link to="/store" className="nataj-nav-link">
                    <span>لوحة المتجر</span>
                  </Link>
                ) : null}

                {isAuthenticated && hasAdminAccess ? (
                  <Link to={adminTargetPath} className="nataj-nav-link">
                    <span>لوحة الإدارة</span>
                  </Link>
                ) : null}
              </nav>
            </div>

            <div className="nataj-header-left">
              {isAuthenticated ? (
                <>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="nataj-icon-action"
                    title="الإشعارات — ستتوفر لاحقًا"
                    aria-label="الإشعارات"
                  >
                    <BellIcon size={24} />
                  </button>

                  <span className="nataj-header-divider" aria-hidden="true" />

                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="nataj-icon-action"
                    title="سلة التسوق — ستتوفر لاحقًا"
                    aria-label="سلة التسوق"
                  >
                    <CartIcon size={24} />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main className="app-content home-app-content">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="brand" aria-label="لمّة — الرئيسية">
          <LammaLogo compact showTagline={false} />
        </Link>

        <nav className="desktop-nav-links" aria-label="التنقل الرئيسي">
          <Link to="/">الرئيسية</Link>
          <Link to="/stores">المتاجر</Link>

          {isAuthenticated ? (
            <>
              <Link to="/profile">حسابي</Link>
              {hasStoreAccess ? <Link to="/store">لوحة المتجر</Link> : null}
              {hasAdminAccess ? (
                <Link to={adminTargetPath}>لوحة الإدارة</Link>
              ) : null}
              <button
                type="button"
                className="nav-button"
                onClick={signOut}
              >
                تسجيل الخروج
              </button>
            </>
          ) : (
            <>
              <Link to="/login">تسجيل الدخول</Link>
              <Link to="/register">إنشاء حساب</Link>
            </>
          )}
        </nav>

        <div className="header-actions">
          {isAuthenticated ? (
            <>
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="icon-circle-btn disabled-icon-btn"
                title="الإشعارات (سيتوفر في v0.5)"
                aria-label="الإشعارات"
              >
                <BellIcon size={18} />
              </button>
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="icon-circle-btn disabled-icon-btn"
                title="سلة التسوق (سيتوفر في v0.5)"
                aria-label="سلة التسوق"
              >
                <CartIcon size={18} />
              </button>
              <Link to="/profile" className="icon-circle-btn" aria-label="حسابي">
                <UserIcon size={18} />
              </Link>
            </>
          ) : (
            <Link to="/login" className="nav-button">
              دخول
            </Link>
          )}
        </div>
      </header>

      <main className="app-content">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="التنقل السفلي">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `bottom-nav-item${isActive ? ' active' : ''}`
          }
        >
          {({ isActive }) => (
            <>
              <HomeIcon size={20} filled={isActive} />
              <span>الرئيسية</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/stores"
          className={({ isActive }) =>
            `bottom-nav-item${isActive ? ' active' : ''}`
          }
        >
          <StoreIcon size={20} />
          <span>المتاجر</span>
        </NavLink>

        <button
          type="button"
          disabled
          aria-disabled="true"
          className="bottom-nav-discover"
          title="سيتوفر في v0.3"
        >
          <DiscoverGridIcon size={20} />
          <span>اكتشف</span>
        </button>

        <button
          type="button"
          disabled
          aria-disabled="true"
          className="bottom-nav-item"
          title="سيتوفر في v0.4"
        >
          <TagIcon size={20} />
          <span>العروض</span>
        </button>

        <NavLink
          to={isAuthenticated ? '/profile' : '/login'}
          className={({ isActive }) =>
            `bottom-nav-item${isActive ? ' active' : ''}`
          }
        >
          <UserIcon size={20} />
          <span>حسابي</span>
        </NavLink>
      </nav>
    </div>
  );
}