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
  PinIcon,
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
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const [guestDismissed, setGuestDismissed] = useState<boolean>(() =>
    isGuestAuthDismissed(),
  );
  const [guestAccountLoginOpen, setGuestAccountLoginOpen] = useState(false);

  const isHome = location.pathname === '/';
  const isWideSubpage =
    location.pathname.startsWith('/products') ||
    location.pathname.startsWith('/offers') ||
    location.pathname.startsWith('/favorites') ||
    location.pathname.startsWith('/campaign') ||
    location.pathname.startsWith('/coordinator') ||
    location.pathname === '/stores/map';
  const isMerchant = Boolean(user && user.ownedStoreIds.length > 0);
  const isStoresSection =
    (location.pathname.startsWith('/stores') &&
      location.pathname !== '/stores/map') ||
    location.pathname.startsWith('/my-stores');

  const showGuestEntryGate =
    isHome &&
    !isAuthenticated &&
    !guestDismissed &&
    import.meta.env.MODE !== 'test';
  const showLoginOverlay =
    !isAuthenticated && (showGuestEntryGate || guestAccountLoginOpen);

  function handleDismissGuestGate() {
    markGuestAuthDismissed();
    setGuestDismissed(true);
    setGuestAccountLoginOpen(false);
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
                end
                className={({ isActive }) =>
                  `nataj-nav-link${isActive || isStoresSection ? ' active' : ''}`
                }
              >
                <StoreIcon size={18} />
                <span>المتاجر</span>
              </NavLink>

              <NavLink
                to="/stores/map"
                className={({ isActive }) =>
                  `nataj-nav-link${isActive ? ' active' : ''}`
                }
              >
                <PinIcon size={18} />
                <span>الخريطة</span>
              </NavLink>

              {isAuthenticated ? (
                <NavLink
                  to="/profile"
                  className={({ isActive }) =>
                    `nataj-nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <UserIcon size={18} />
                  <span>حسابي</span>
                </NavLink>
              ) : (
                <button
                  type="button"
                  className={`nataj-nav-link${guestAccountLoginOpen ? ' active' : ''}`}
                  onClick={() => setGuestAccountLoginOpen(true)}
                >
                  <UserIcon size={18} />
                  <span>حسابي</span>
                </button>
              )}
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
                      title="الطلبات — ستتوفر لاحقًا"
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
        }${showLoginOverlay ? ' is-blurred-under-modal' : ''}`}
      >
        <Outlet />
      </main>

      {showLoginOverlay ? (
        <LoginPage isGateOverlay onDismissGate={handleDismissGuestGate} />
      ) : null}
    </div>
  );
}
