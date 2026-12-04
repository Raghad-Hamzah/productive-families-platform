import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../app/useAuth';

export function AdminLayout() {
  const { user, signOut } = useAuth();

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/admin" className="brand">
          لوحة الإدارة
        </Link>

        <nav aria-label="تنقل الإدارة">
          <Link to="/admin">الرئيسية</Link>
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
