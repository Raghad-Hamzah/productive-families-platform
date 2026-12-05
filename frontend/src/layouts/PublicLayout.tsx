import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../app/useAuth';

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
        <Link to="/" className="brand">
          سوق الأسر المنتجة
        </Link>

        <nav aria-label="التنقل الرئيسي">
          <Link to="/">الرئيسية</Link>

          {isAuthenticated ? (
            <>
              <Link to="/profile">الملف الشخصي</Link>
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
      </header>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}