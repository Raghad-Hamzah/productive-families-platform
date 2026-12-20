import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BellIcon,
  CartIcon,
  ClipboardOrdersIcon,
  DiscoverGridIcon,
  HeartIcon,
  HomeIcon,
  NatajBrandMark,
  StoreIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';
import {
  isGuestAuthDismissed,
  markGuestAuthDismissed,
} from '../app/guestGate';
import { LoginPage } from '../pages/LoginPage';
import '../pages/homeDesign.css';

export function PublicLayout() {
  const { user, isAuthenticated, signOut } = useAuth();
  const location = useLocation();
  const [guestDismissed, setGuestDismissed] = useState<boolean>(() =>
    isGuestAuthDismissed(),
  );

  const isHome = location.pathname === '/';
  const isWideSubpage =
    location.pathname.startsWith('/products') ||
    location.pathname.startsWith('/offers') ||
    location.pathname.startsWith('/favorites') ||
    location.pathname.startsWith('/campaign');
  const isMerchant = Boolean(user && user.ownedStoreIds.length > 0);
  const hasStoreAccess = Boolean(
    user && (user.ownedStoreIds.length > 0 || user.employeeStores.length > 0),
  );
  const hasAdminAccess = Boolean(
    user && (user.isSuperuser || user.adminPermissions.length > 0),
  );
  const adminTargetPath = user?.adminTwoFactorVerified
    ? '/admin'
    : '/admin/2fa';

  const showGuestEntryGate =
    isHome &&
    !isAuthenticated &&
    !guestDismissed &&
    import.meta.env.MODE !== 'test';

  function handleDismissGuestGate() {
    markGuestAuthDismissed();
    setGuestDismissed(true);
  }

  return (
    <div className={`app-shell nataj-public-shell${isHome ? ' is-home-page' : ''}`}>
      <header className="nataj-header">
        <div className="nataj-header-inner">
          <div className="nataj-header-right">
            <Link
              to="/"
              className="nataj-brand-link"
              aria-label="نتاج الرئيسية"
            >
              <NatajBrandMark size={48} />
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

              <NavLink
                to="/products"
                className={({ isActive }) =>
                  `nataj-nav-link${isActive ? ' active' : ''}`
                }
              >
                <DiscoverGridIcon size={18} />
                <span>اكتشف</span>
              </NavLink>

              <NavLink
                to="/offers"
                className={({ isActive }) =>
                  `nataj-nav-link${isActive ? ' active' : ''}`
                }
              >
                <TagIcon size={18} />
                <span>العروض</span>
              </NavLink>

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
                <NavLink
                  to="/store"
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <span>لوحة المتجر</span>
                </NavLink>
              ) : null}

              {isAuthenticated && hasAdminAccess ? (
                <NavLink
                  to={adminTargetPath}
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <span>لوحة الإدارة</span>
                </NavLink>
              ) : null}
            </nav>
          </div>

          <div className="nataj-header-left">
            <NavLink
              to="/favorites"
              className={({ isActive }) =>
                `nataj-icon-action${isActive ? ' is-active-fav' : ''}`
              }
              title="المفضلة"
              aria-label="المفضلة"
            >
              <HeartIcon size={23} />
            </NavLink>

            {isAuthenticated ? (
              <>
                <span className="nataj-header-divider" aria-hidden="true" />
                {isMerchant ? (
                  <>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="nataj-icon-action"
                      title="الطلبات — ستتوفر في v0.5"
                      aria-label="الطلبات"
                    >
                      <ClipboardOrdersIcon size={22} />
                    </button>
                    <span className="nataj-header-divider" aria-hidden="true" />
                  </>
                ) : null}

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

                <button
                  type="button"
                  className="nav-button nataj-logout-btn"
                  onClick={signOut}
                >
                  خروج
                </button>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main
        className={`app-content${
          isHome
            ? ' home-app-content'
            : isWideSubpage
              ? ' nataj-page-content is-wide-subpage'
              : ' nataj-page-content'
        }${showGuestEntryGate ? ' is-blurred-under-modal' : ''}`}
      >
        <Outlet />
      </main>

      {showGuestEntryGate ? (
        <LoginPage isGateOverlay onDismissGate={handleDismissGuestGate} />
      ) : null}
    </div>
  );
}
