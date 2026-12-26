import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useCart } from '../app/useCart';
import { getUnreadNotificationsCount } from '../services/notificationsService';
import '../pages/commercePages.css';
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
  const { isAuthenticated } = useAuth();
  const { totalItemsCount } = useCart();
  const location = useLocation();
  const [guestDismissed, setGuestDismissed] = useState<boolean>(() =>
    isGuestAuthDismissed(),
  );
  const [guestAccountLoginOpen, setGuestAccountLoginOpen] = useState(false);

  const unreadNotifsQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: getUnreadNotificationsCount,
    enabled: isAuthenticated,
    refetchInterval: 30_000,
    retry: false,
  });
  const unreadNotifsCount = isAuthenticated ? (unreadNotifsQuery.data ?? 0) : 0;

  const isHome = location.pathname === '/';
  const isWideSubpage =
    location.pathname.startsWith('/products') ||
    location.pathname.startsWith('/offers') ||
    location.pathname.startsWith('/favorites') ||
    location.pathname.startsWith('/campaign') ||
    location.pathname.startsWith('/coordinator') ||
    location.pathname === '/stores/map';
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
                <NavLink
                  to="/orders"
                  className={({ isActive }) =>
                    `nataj-icon-action${isActive ? ' active' : ''}`
                  }
                  title="طلباتي"
                  aria-label="الطلبات"
                >
                  <ClipboardOrdersIcon size={22} />
                </NavLink>

                <span className="nataj-header-divider" aria-hidden="true" />

                <NavLink
                  to="/notifications"
                  className={({ isActive }) =>
                    `nataj-icon-action nataj-header-badge-wrap${isActive ? ' active' : ''}`
                  }
                  title="الإشعارات"
                  aria-label="الإشعارات"
                >
                  <BellIcon size={24} />
                  {unreadNotifsCount > 0 ? (
                    <span className="nataj-header-count-badge">
                      {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
                    </span>
                  ) : null}
                </NavLink>

                <span className="nataj-header-divider" aria-hidden="true" />

                <NavLink
                  to="/cart"
                  className={({ isActive }) =>
                    `nataj-icon-action nataj-header-badge-wrap${isActive ? ' active' : ''}`
                  }
                  title="سلة التسوق"
                  aria-label="سلة التسوق"
                >
                  <CartIcon size={24} />
                  {totalItemsCount > 0 ? (
                    <span className="nataj-header-count-badge">
                      {totalItemsCount > 99 ? '99+' : totalItemsCount}
                    </span>
                  ) : null}
                </NavLink>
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
