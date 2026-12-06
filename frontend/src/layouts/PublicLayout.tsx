import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  DiscoverGridIcon,
  HomeIcon,
  LammaLogo,
  StoreIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';

export function PublicLayout() {
  const { user, isAuthenticated, signOut } = useAuth();

  const hasStoreAccess = Boolean(
    user && (user.ownedStoreIds.length > 0 || user.employeeStores.length > 0),
  );
  const hasAdminAccess = Boolean(
    user && (user.isSuperuser || user.adminPermissions.length > 0),
  );
  const adminTargetPath = user?.adminTwoFactorVerified
    ? '/admin'
    : '/admin/2fa';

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
            <Link to="/profile" className="icon-circle-btn" aria-label="حسابي">
              <UserIcon size={18} />
            </Link>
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
          <HomeIcon size={20} />
          <span>الرئيسية</span>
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

        <Link to="/stores" className="bottom-nav-discover">
          <DiscoverGridIcon size={20} />
          <span>اكتشف</span>
        </Link>

        <NavLink
          to="/offers"
          className={({ isActive }) =>
            `bottom-nav-item${isActive ? ' active' : ''}`
          }
        >
          <TagIcon size={20} />
          <span>العروض</span>
        </NavLink>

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