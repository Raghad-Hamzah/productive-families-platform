import {
  Link,
  Outlet,
  useLocation,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BarChartIcon,
  ClipboardOrdersIcon,
  FlagIcon,
  GroupIcon,
  HomeIcon,
  LogoutIcon,
  MegaphoneIcon,
  NatajBrandMark,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';
import '../pages/storeManagement.css';

export function AdminLayout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const isSuperuser = Boolean(user?.isSuperuser);
  const permissions = user?.adminPermissions ?? [];
  const canManageStores = isSuperuser || permissions.includes('manage_stores');
  const canManageDocs =
    isSuperuser || permissions.includes('manage_verification_documents');
  const canManageProducts =
    isSuperuser || permissions.includes('manage_products');
  const canManageReports =
    isSuperuser || permissions.includes('manage_reports');
  const canManageCampaigns =
    isSuperuser || permissions.includes('manage_campaigns');
  const canViewAnalytics =
    isSuperuser || permissions.includes('view_platform_analytics');

  const rawTab = location.pathname.startsWith('/admin/campaigns')
    ? 'campaigns'
    : (searchParams.get('tab') ?? '');
  const activeTab =
    rawTab ||
    (canManageStores
      ? 'stores'
      : canManageDocs
        ? 'documents'
        : canManageProducts
          ? 'categories'
          : canManageReports
            ? 'reports'
            : canManageCampaigns
              ? 'campaigns'
              : 'stores');

  return (
    <div className="nataj-admin-shell">
      <aside className="nataj-admin-sidebar" aria-label="القائمة الجانبية للإدارة">
        <div className="nataj-admin-sidebar-top">
          <div className="nataj-admin-sidebar-brand">
            <Link to="/" aria-label="نتاج — الرئيسية">
              <NatajBrandMark size={48} showWordmark />
            </Link>
          </div>

          <nav
            className="nataj-admin-sidebar-nav"
            role="tablist"
            aria-label="أقسام لوحة الإدارة"
          >
            <Link to="/profile" className="nataj-admin-side-link">
              <HomeIcon size={20} />
              <span>لوحة التحكم / حسابي</span>
            </Link>

            {canManageStores ? (
              <Link
                to="/admin?tab=stores"
                role="tab"
                aria-selected={activeTab === 'stores'}
                className={`nataj-admin-side-link${
                  activeTab === 'stores' ? ' active' : ''
                }`}
              >
                <StoreIcon size={20} />
                <span>مراجعة المتاجر والوثائق المعلّقة</span>
              </Link>
            ) : null}

            {canManageDocs ? (
              <Link
                to="/admin?tab=documents"
                role="tab"
                aria-selected={activeTab === 'documents'}
                className={`nataj-admin-side-link${
                  activeTab === 'documents' ? ' active' : ''
                }`}
              >
                <ShieldCheckIcon size={20} />
                <span>وثائق التحقق</span>
              </Link>
            ) : null}

            {canManageProducts ? (
              <Link
                to="/admin?tab=categories"
                role="tab"
                aria-selected={activeTab === 'categories'}
                className={`nataj-admin-side-link${
                  activeTab === 'categories' ? ' active' : ''
                }`}
              >
                <TagIcon size={20} />
                <span>إدارة التصنيفات</span>
              </Link>
            ) : null}

            {canManageReports ? (
              <Link
                to="/admin?tab=reports"
                role="tab"
                aria-selected={activeTab === 'reports'}
                className={`nataj-admin-side-link${
                  activeTab === 'reports' ? ' active' : ''
                }`}
              >
                <FlagIcon size={20} />
                <span>إدارة البلاغات</span>
              </Link>
            ) : null}

            {canManageCampaigns ? (
              <Link
                to="/admin?tab=campaigns"
                role="tab"
                aria-selected={activeTab === 'campaigns'}
                className={`nataj-admin-side-link${
                  activeTab === 'campaigns' ? ' active' : ''
                }`}
              >
                <MegaphoneIcon size={20} />
                <span>إدارة الحملات الموسمية</span>
              </Link>
            ) : null}

            {isSuperuser ? (
              <>
                <Link
                  to="/admin?tab=supervisors"
                  role="tab"
                  aria-selected={activeTab === 'supervisors'}
                  className={`nataj-admin-side-link${
                    activeTab === 'supervisors' ? ' active' : ''
                  }`}
                >
                  <GroupIcon size={20} />
                  <span>صلاحيات المشرفين</span>
                </Link>

                <Link
                  to="/admin?tab=audit"
                  role="tab"
                  aria-selected={activeTab === 'audit'}
                  className={`nataj-admin-side-link${
                    activeTab === 'audit' ? ' active' : ''
                  }`}
                >
                  <ClipboardOrdersIcon size={20} />
                  <span>سجل التدقيق</span>
                </Link>
              </>
            ) : null}

            {canViewAnalytics ? (
              <Link
                to="/admin?tab=analytics"
                role="tab"
                aria-selected={activeTab === 'analytics'}
                className={`nataj-admin-side-link${
                  activeTab === 'analytics' ? ' active' : ''
                }`}
              >
                <BarChartIcon size={20} />
                <span>التقارير والإحصائيات</span>
              </Link>
            ) : null}

            <span
              className="nataj-admin-side-link disabled"
              title="سيتوفر في الإصدارات القادمة"
            >
              <SettingsIcon size={20} />
              <span>الإعدادات</span>
            </span>
          </nav>

          <div className="nataj-admin-sidebar-footer">
            <button
              type="button"
              className="nataj-admin-logout-btn"
              onClick={signOut}
            >
              <LogoutIcon size={19} />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>

        <svg
          className="nataj-admin-sidebar-leaf"
          viewBox="0 0 180 180"
          fill="none"
          aria-hidden="true"
        >
          <g opacity="0.72">
            <path
              d="M174 176C136 142 102 108 72 68"
              stroke="#8FA380"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M142 146C156 126 152 104 138 90C128 110 132 132 142 146Z"
              fill="#B9C6AD"
            />
            <path
              d="M114 118C124 100 120 78 106 66C98 86 102 106 114 118Z"
              fill="#9CAF8E"
            />
            <path
              d="M128 158C108 164 88 158 76 144C94 138 114 144 128 158Z"
              fill="#C8D2BC"
            />
            <path
              d="M96 132C78 136 60 128 50 112C68 108 84 116 96 132Z"
              fill="#B9C6AD"
            />
          </g>
        </svg>
      </aside>

      <div className="nataj-admin-workspace">
        <header className="nataj-admin-topbar">
          <div className="nataj-admin-user-pill">
            <span className="nataj-admin-user-avatar">
              <UserIcon size={17} />
            </span>
            <span>{user?.name ?? (isSuperuser ? 'مدير النظام' : 'مشرف')}</span>
          </div>
        </header>

        <main className="nataj-admin-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
