import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LammaLogo, UserIcon } from '../components/AppIcons';
import '../pages/storeManagement.css';

export function AdminLayout() {
  const { user, signOut } = useAuth();

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="brand" aria-label="لمّة — الرئيسية">
          <LammaLogo compact showTagline={false} />
        </Link>

        <nav aria-label="تنقل لوحة الإدارة">
          <NavLink to="/admin" end>
            لوحة الإدارة
          </NavLink>
          <NavLink to="/stores">المتاجر</NavLink>
          <NavLink to="/profile">حسابي</NavLink>
        </nav>

        <div className="header-actions">
          <span className="role-pill">
            <span>{user?.isSuperuser ? 'مدير رئيسي' : 'مشرف'}</span>
          </span>

          <Link
            to="/profile"
            className="icon-circle-btn"
            aria-label={user?.name ?? 'حسابي'}
          >
            <UserIcon size={18} />
          </Link>

          <button type="button" className="nav-button" onClick={signOut}>
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}