import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  changeAdminPassword,
  listAdminStores,
  listAdminVerificationDocuments,
} from '../services/adminService';
import { getUnreadNotificationsCount } from '../services/notificationsService';
import { extractSubmissionError } from '../utils/formErrors';
import {
  BarChartIcon,
  BellIcon,
  ChatIcon,
  ChevronDownIcon,
  ClipboardOrdersIcon,
  FlagIcon,
  GroupIcon,
  HomeIcon,
  LogoutIcon,
  MegaphoneIcon,
  NatajBrandMark,
  PackageIcon,
  PinIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
  SupportIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';
import '../pages/storeManagement.css';

export function AdminLayout() {
  const { user, profile, refreshSession, signOut } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [dismissedForceChange, setDismissedForceChange] = useState(false);
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [curAdminPass, setCurAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [laterNotice, setLaterNotice] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    dashboard: true,
    stores: true,
    catalog: true,
    governance: true,
    support: true,
  });

  function toggleGroup(key: string) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const normalizedSidebarSearch = sidebarSearch.trim().toLowerCase();
  const matchesSidebar = (label: string) =>
    !normalizedSidebarSearch ||
    label.toLowerCase().includes(normalizedSidebarSearch);

  const changeAdminPassMutation = useMutation({
    mutationFn: () =>
      changeAdminPassword({
        current_admin_password: curAdminPass,
        new_admin_password: newAdminPass,
      }),
    onSuccess: async () => {
      setCurAdminPass('');
      setNewAdminPass('');
      setConfirmAdminPass('');
      setModalError(null);
      setDismissedForceChange(true);
      await refreshSession();
    },
    onError: (err) => {
      setModalError(
        extractSubmissionError(err, 'تعذر تغيير كلمة مرور الإدارة.').message,
      );
    },
  });

  function handleForceChangeSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setModalError(null);
    if (!curAdminPass) {
      setModalError('يرجى إدخال كلمة المرور المبدئية الحالية.');
      return;
    }
    if (newAdminPass.length < 8) {
      setModalError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newAdminPass !== confirmAdminPass) {
      setModalError('تأكيد كلمة المرور غير متطابق.');
      return;
    }
    changeAdminPassMutation.mutate();
  }

  const showMustChangeModal =
    Boolean(profile?.mustChangeAdminPassword) && !dismissedForceChange;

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

  const pendingStoresQuery = useQuery({
    queryKey: ['admin', 'stores', 'pending', 'badge'],
    queryFn: () => listAdminStores('pending'),
    enabled: canManageStores,
    staleTime: 60_000,
    retry: false,
  });

  const pendingDocsQuery = useQuery({
    queryKey: ['admin', 'docs', 'pending', 'badge'],
    queryFn: () => listAdminVerificationDocuments('pending'),
    enabled: canManageDocs,
    staleTime: 60_000,
    retry: false,
  });

  const unreadNotifsQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: getUnreadNotificationsCount,
    staleTime: 30_000,
    retry: false,
  });

  const pendingStoresCount = pendingStoresQuery.data?.length ?? 0;
  const pendingDocsCount = pendingDocsQuery.data?.length ?? 0;
  const unreadNotifsCount = unreadNotifsQuery.data ?? 0;

  const rawTab = location.pathname.startsWith('/admin/campaigns')
    ? 'campaigns'
    : (searchParams.get('tab') ?? '');
  const activeTab =
    rawTab ||
    (isSuperuser || canViewAnalytics
      ? 'overview'
      : canManageStores
        ? 'stores'
        : canManageDocs
          ? 'documents'
          : canManageProducts
            ? 'categories'
            : canManageReports
              ? 'reports'
              : canManageCampaigns
                ? 'campaigns'
                : 'overview');

  return (
    <div className="nataj-admin-shell">
      <aside className="nataj-admin-sidebar" aria-label="القائمة الجانبية للإدارة">
        <div className="nataj-admin-sidebar-top">
          <div className="nataj-admin-sidebar-brand">
            <Link to="/" aria-label="نتاج — الرئيسية">
              <NatajBrandMark size={48} showWordmark />
            </Link>
          </div>

          <div
            style={{
              padding: '0 0.75rem 0.65rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                backgroundColor: '#f6f3eb',
                border: '1px solid #dfd9ca',
                borderRadius: '12px',
                padding: '0.42rem 0.65rem',
              }}
            >
              <SearchIcon size={15} />
              <input
                type="search"
                aria-label="بحث في قائمة لوحة الإدارة"
                placeholder="بحث في القائمة..."
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  outline: 'none',
                  width: '100%',
                  fontSize: '0.84rem',
                  fontFamily: 'inherit',
                  color: '#2f4329',
                }}
              />
            </div>
          </div>

          <nav
            className="nataj-admin-sidebar-nav"
            role="tablist"
            aria-label="أقسام لوحة الإدارة"
          >
            {/* مجموعة لوحة القيادة */}
            <button
              type="button"
              onClick={() => toggleGroup('dashboard')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                border: 'none',
                background: 'transparent',
                color: '#6b7166',
                fontSize: '0.76rem',
                fontWeight: 800,
                padding: '0.35rem 0.6rem',
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              <span>لوحة القيادة</span>
              <ChevronDownIcon size={14} />
            </button>
            {openGroups.dashboard || normalizedSidebarSearch ? (
              <>
                {matchesSidebar('نظرة عامة لوحة القيادة الرئيسية') ? (
                  <Link
                    to="/admin?tab=overview"
                    role="tab"
                    aria-selected={activeTab === 'overview'}
                    className={`nataj-admin-side-link${
                      activeTab === 'overview' ? ' active' : ''
                    }`}
                  >
                    <HomeIcon size={19} />
                    <span>نظرة عامة</span>
                  </Link>
                ) : null}

                {matchesSidebar('الملف الشخصي والأمان 2FA كلمة المرور') ? (
                  <Link
                    to="/admin?tab=profile_security"
                    role="tab"
                    aria-selected={activeTab === 'profile_security'}
                    className={`nataj-admin-side-link${
                      activeTab === 'profile_security' ? ' active' : ''
                    }`}
                  >
                    <ShieldCheckIcon size={19} />
                    <span>الملف الشخصي والأمان</span>
                  </Link>
                ) : null}
              </>
            ) : null}

            {/* مجموعة إدارة المنتجات والعروض */}
            {canManageProducts ? (
              <>
                <button
                  type="button"
                  onClick={() => toggleGroup('catalog')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: '#6b7166',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    padding: '0.45rem 0.6rem 0.25rem',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <span>إدارة المنتجات والعروض</span>
                  <ChevronDownIcon size={14} />
                </button>
                {openGroups.catalog || normalizedSidebarSearch ? (
                  <>
                    {matchesSidebar('المنتجات') ? (
                      <Link
                        to="/admin?tab=products"
                        role="tab"
                        aria-selected={activeTab === 'products'}
                        className={`nataj-admin-side-link${
                          activeTab === 'products' ? ' active' : ''
                        }`}
                      >
                        <PackageIcon size={19} />
                        <span>المنتجات</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('العروض الترويجية') ? (
                      <Link
                        to="/admin?tab=offers"
                        role="tab"
                        aria-selected={activeTab === 'offers'}
                        className={`nataj-admin-side-link${
                          activeTab === 'offers' ? ' active' : ''
                        }`}
                      >
                        <TagIcon size={19} />
                        <span>العروض الترويجية</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('إدارة التصنيفات') ? (
                      <Link
                        to="/admin?tab=categories"
                        role="tab"
                        aria-selected={activeTab === 'categories'}
                        className={`nataj-admin-side-link${
                          activeTab === 'categories' ? ' active' : ''
                        }`}
                      >
                        <TagIcon size={19} />
                        <span>التصنيفات</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('تفاعل المنتجات الإعجابات التعليقات المفضلة') ? (
                      <Link
                        to="/admin?tab=product_engagement"
                        role="tab"
                        aria-selected={activeTab === 'product_engagement'}
                        className={`nataj-admin-side-link${
                          activeTab === 'product_engagement' ? ' active' : ''
                        }`}
                      >
                        <BarChartIcon size={19} />
                        <span>تفاعل المنتجات</span>
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {/* مجموعة إدارة متاجر الأسر */}
            {canManageStores || canManageDocs ? (
              <>
                <button
                  type="button"
                  onClick={() => toggleGroup('stores')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: '#6b7166',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    padding: '0.45rem 0.6rem 0.25rem',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <span>إدارة متاجر الأسر</span>
                  <ChevronDownIcon size={14} />
                </button>
                {openGroups.stores || normalizedSidebarSearch ? (
                  <>
                    {canManageStores &&
                    matchesSidebar('دليل المتاجر مراجعة المتاجر') ? (
                      <Link
                        to="/admin?tab=stores"
                        role="tab"
                        aria-selected={activeTab === 'stores'}
                        className={`nataj-admin-side-link${
                          activeTab === 'stores' ? ' active' : ''
                        }`}
                      >
                        <StoreIcon size={19} />
                        <span>دليل المتاجر</span>
                      </Link>
                    ) : null}

                    {canManageStores &&
                    matchesSidebar('طلبات فتح المتاجر') ? (
                      <Link
                        to="/admin?tab=store_requests"
                        role="tab"
                        aria-selected={activeTab === 'store_requests'}
                        className={`nataj-admin-side-link${
                          activeTab === 'store_requests' ? ' active' : ''
                        }`}
                        style={{ justifyContent: 'space-between' }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                          <ClipboardOrdersIcon size={19} />
                          <span>طلبات فتح المتاجر</span>
                        </span>
                        {pendingStoresCount > 0 ? (
                          <span className="nataj-chat-unread-dot">{pendingStoresCount}</span>
                        ) : null}
                      </Link>
                    ) : null}

                    {canManageDocs &&
                    matchesSidebar('وثائق التحقق والملفات') ? (
                      <Link
                        to="/admin?tab=documents"
                        role="tab"
                        aria-selected={activeTab === 'documents'}
                        className={`nataj-admin-side-link${
                          activeTab === 'documents' ? ' active' : ''
                        }`}
                        style={{ justifyContent: 'space-between' }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                          <ShieldCheckIcon size={19} />
                          <span>وثائق التحقق والملفات</span>
                        </span>
                        {pendingDocsCount > 0 ? (
                          <span className="nataj-chat-unread-dot">{pendingDocsCount}</span>
                        ) : null}
                      </Link>
                    ) : null}

                    {canManageStores &&
                    matchesSidebar('تفاعل المتاجر المتابعات') ? (
                      <Link
                        to="/admin?tab=store_engagement"
                        role="tab"
                        aria-selected={activeTab === 'store_engagement'}
                        className={`nataj-admin-side-link${
                          activeTab === 'store_engagement' ? ' active' : ''
                        }`}
                      >
                        <BarChartIcon size={19} />
                        <span>تفاعل المتاجر</span>
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {/* حملات المناسبات الخاصة والمواسم */}
            {canManageCampaigns &&
            matchesSidebar('حملات المناسبات الخاصة والمواسم') ? (
              <Link
                to="/admin?tab=campaigns"
                role="tab"
                aria-selected={activeTab === 'campaigns'}
                className={`nataj-admin-side-link${
                  activeTab === 'campaigns' ? ' active' : ''
                }`}
              >
                <MegaphoneIcon size={19} />
                <span>حملات المناسبات الخاصة والمواسم</span>
              </Link>
            ) : null}

            {/* إدارة الطلبات */}
            {(isSuperuser || canManageStores) &&
            matchesSidebar('إدارة الطلبات') ? (
              <Link
                to="/admin?tab=orders"
                role="tab"
                aria-selected={activeTab === 'orders'}
                className={`nataj-admin-side-link${
                  activeTab === 'orders' ? ' active' : ''
                }`}
              >
                <ClipboardOrdersIcon size={19} />
                <span>إدارة الطلبات</span>
              </Link>
            ) : null}

            {/* المستخدمون والصلاحيات والحوكمة */}
            {isSuperuser ? (
              <>
                <button
                  type="button"
                  onClick={() => toggleGroup('governance')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: '#6b7166',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    padding: '0.45rem 0.6rem 0.25rem',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <span>المستخدمون والصلاحيات والحوكمة</span>
                  <ChevronDownIcon size={14} />
                </button>
                {openGroups.governance || normalizedSidebarSearch ? (
                  <>
                    {matchesSidebar('إدارة المستخدمين العملاء التجار') ? (
                      <Link
                        to="/admin?tab=users"
                        role="tab"
                        aria-selected={activeTab === 'users'}
                        className={`nataj-admin-side-link${
                          activeTab === 'users' ? ' active' : ''
                        }`}
                      >
                        <UserIcon size={19} />
                        <span>إدارة المستخدمين</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('المشرفون والصلاحيات') ? (
                      <Link
                        to="/admin?tab=supervisors"
                        role="tab"
                        aria-selected={activeTab === 'supervisors'}
                        className={`nataj-admin-side-link${
                          activeTab === 'supervisors' ? ' active' : ''
                        }`}
                      >
                        <GroupIcon size={19} />
                        <span>المشرفون والصلاحيات</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('موظفو المتاجر والدعوات') ? (
                      <Link
                        to="/admin?tab=store_employees"
                        role="tab"
                        aria-selected={activeTab === 'store_employees'}
                        className={`nataj-admin-side-link${
                          activeTab === 'store_employees' ? ' active' : ''
                        }`}
                      >
                        <GroupIcon size={19} />
                        <span>موظفو المتاجر والدعوات</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('سجل التدقيق الأمني') ? (
                      <Link
                        to="/admin?tab=audit"
                        role="tab"
                        aria-selected={activeTab === 'audit'}
                        className={`nataj-admin-side-link${
                          activeTab === 'audit' ? ' active' : ''
                        }`}
                      >
                        <ClipboardOrdersIcon size={19} />
                        <span>سجل التدقيق الأمني</span>
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {/* الدعم الفني والرقابة والتواصل */}
            {canManageReports ? (
              <>
                <button
                  type="button"
                  onClick={() => toggleGroup('support')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: '#6b7166',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    padding: '0.45rem 0.6rem 0.25rem',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <span>الدعم الفني والرقابة والتواصل</span>
                  <ChevronDownIcon size={14} />
                </button>
                {openGroups.support || normalizedSidebarSearch ? (
                  <>
                    {matchesSidebar('البلاغات إدارة البلاغات') ? (
                      <Link
                        to="/admin?tab=reports"
                        role="tab"
                        aria-selected={activeTab === 'reports'}
                        className={`nataj-admin-side-link${
                          activeTab === 'reports' ? ' active' : ''
                        }`}
                      >
                        <FlagIcon size={19} />
                        <span>البلاغات</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('مراسلة التجار محادثات دعم المتاجر') ? (
                      <Link
                        to="/admin?tab=merchant_chats"
                        role="tab"
                        aria-selected={activeTab === 'merchant_chats'}
                        className={`nataj-admin-side-link${
                          activeTab === 'merchant_chats' ? ' active' : ''
                        }`}
                      >
                        <ChatIcon size={19} />
                        <span>مراسلة التجار</span>
                      </Link>
                    ) : null}

                    {matchesSidebar('تذاكر الدعم والشكاوى') ? (
                      <Link
                        to="/admin?tab=support"
                        role="tab"
                        aria-selected={activeTab === 'support'}
                        className={`nataj-admin-side-link${
                          activeTab === 'support' ? ' active' : ''
                        }`}
                      >
                        <SupportIcon size={19} />
                        <span>تذاكر الدعم والشكاوى</span>
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {/* الإشعارات المستقلة */}
            {matchesSidebar('الإشعارات بطاقات إشعارات الإدارة') ? (
              <Link
                to="/admin?tab=notifications"
                role="tab"
                aria-selected={activeTab === 'notifications'}
                className={`nataj-admin-side-link${
                  activeTab === 'notifications' ? ' active' : ''
                }`}
                style={{ justifyContent: 'space-between' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                  <BellIcon size={19} />
                  <span>الإشعارات</span>
                </span>
                {unreadNotifsCount > 0 ? (
                  <span className="nataj-chat-unread-dot">{unreadNotifsCount}</span>
                ) : null}
              </Link>
            ) : null}

            {/* الإعلانات — قريباً */}
            {matchesSidebar('الإعلانات قريبا') ? (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="nataj-admin-side-link"
                style={{
                  opacity: 0.62,
                  cursor: 'not-allowed',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                  <MegaphoneIcon size={18} />
                  <span>الإعلانات</span>
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '999px',
                    backgroundColor: '#ece7da',
                    color: '#5b6157',
                    fontWeight: 700,
                  }}
                >
                  قريباً
                </span>
              </button>
            ) : null}

            {canManageStores && matchesSidebar('المحافظات والمديريات') ? (
              <Link
                to="/admin?tab=locations"
                role="tab"
                aria-selected={activeTab === 'locations'}
                className={`nataj-admin-side-link${
                  activeTab === 'locations' ? ' active' : ''
                }`}
              >
                <PinIcon size={20} />
                <span>المحافظات والمديريات</span>
              </Link>
            ) : null}

            {canViewAnalytics && matchesSidebar('التقارير والتحليلات الشاملة الإحصائيات') ? (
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

            {matchesSidebar('إعدادات المنصة والأمان') ? (
              <Link
                to="/admin?tab=settings"
                role="tab"
                aria-selected={activeTab === 'settings'}
                className={`nataj-admin-side-link${
                  activeTab === 'settings' ? ' active' : ''
                }`}
              >
                <SettingsIcon size={20} />
                <span>إعدادات المنصة</span>
              </Link>
            ) : null}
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
          {laterNotice ? (
            <div className="form-banner-success" role="status" style={{ marginBottom: '0.85rem' }}>
              يمكنك تغيير كلمة مرور الإدارة في أي وقت من قسم «الإعدادات» في القائمة الجانبية.
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>

      {showMustChangeModal ? (
        <div className="nataj-modal-overlay" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="force-admin-pass-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '480px', width: '100%' }}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="force-admin-pass-heading">تغيير كلمة مرور الإدارة</h2>
            </div>

            <p style={{ margin: '0 0 1rem', color: '#4b5046', lineHeight: 1.65 }}>
              تم الدخول باستخدام كلمة المرور المبدئية الممنوحة لك. هل تريد تغيير
              كلمة مرور الإدارة الآن أم لاحقًا من إعدادات لوحة الإدارة؟
            </p>

            {modalError ? (
              <div className="form-banner-error" role="alert">
                {modalError}
              </div>
            ) : null}

            {!showChangeForm ? (
              <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setDismissedForceChange(true);
                    setLaterNotice(true);
                  }}
                >
                  تغيير لاحقًا
                </button>
                <button
                  type="button"
                  className="nataj-olive-pill"
                  onClick={() => setShowChangeForm(true)}
                >
                  تغيير الآن
                </button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleForceChangeSubmit}>
                <div className="form-field">
                  <label htmlFor="modal_cur_admin_pass">
                    كلمة المرور المبدئية الحالية
                  </label>
                  <input
                    id="modal_cur_admin_pass"
                    type="password"
                    className="nataj-pill-input"
                    value={curAdminPass}
                    onChange={(e) => setCurAdminPass(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="modal_new_admin_pass">
                    كلمة مرور الإدارة الجديدة
                  </label>
                  <input
                    id="modal_new_admin_pass"
                    type="password"
                    className="nataj-pill-input"
                    value={newAdminPass}
                    onChange={(e) => setNewAdminPass(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="modal_confirm_admin_pass">
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <input
                    id="modal_confirm_admin_pass"
                    type="password"
                    className="nataj-pill-input"
                    value={confirmAdminPass}
                    onChange={(e) => setConfirmAdminPass(e.target.value)}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setDismissedForceChange(true);
                      setLaterNotice(true);
                    }}
                  >
                    تغيير لاحقًا
                  </button>
                  <button
                    type="submit"
                    className="nataj-olive-pill"
                    disabled={changeAdminPassMutation.isPending}
                  >
                    {changeAdminPassMutation.isPending
                      ? 'جارٍ التحديث...'
                      : 'حفظ كلمة المرور'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
