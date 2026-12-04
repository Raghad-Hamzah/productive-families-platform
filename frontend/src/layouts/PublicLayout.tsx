import { Link, Outlet } from 'react-router-dom';

export function PublicLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="brand">
          سوق الأسر المنتجة
        </Link>

        <nav aria-label="التنقل الرئيسي">
          <Link to="/">الرئيسية</Link>
          <Link to="/login">تسجيل الدخول</Link>
        </nav>
      </header>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}
