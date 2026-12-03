import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../app/useAuth';

export function StoreLayout() {
  const { user, signOut } = useAuth();

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/store" className="brand">
          لوحة المتجر
        </Link>

        <nav aria-label="تنقل المتجر">
          <Link to="/store">الرئيسية</Link>
          <span>{user?.name}</span>
          <button type="button" onClick={signOut}>
            تسجيل الخروج
          </button>
        </nav>
      </header>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}
