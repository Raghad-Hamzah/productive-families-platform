import { useQuery } from '@tanstack/react-query';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  BarChartIcon,
  ChatIcon,
  ClipboardOrdersIcon,
  FollowPersonIcon,
  GroupIcon,
  HomeIcon,
  NatajBrandMark,
  PackageIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
  SupportIcon,
  TagIcon,
} from '../components/AppIcons';
import { listStoreConversations } from '../services/messagingService';
import { listStoreOrders } from '../services/ordersService';
import '../pages/storeManagement.css';
import '../pages/messagesDesign.css';

type AccessibleStoreOption = {
  id: number;
  label: string;
};

export function StoreLayout() {
  const { user, profile } = useAuth();
  const { storeId } = useParams<{ storeId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const storeOptionsMap = new Map<number, AccessibleStoreOption>();

  for (const store of profile?.ownedStores ?? []) {
    storeOptionsMap.set(store.id, {
      id: store.id,
      label: `${store.name ?? `متجر #${store.id}`} (مالك)`,
    });
  }

  for (const ownedId of user?.ownedStoreIds ?? []) {
    if (!storeOptionsMap.has(ownedId)) {
      storeOptionsMap.set(ownedId, {
        id: ownedId,
        label: `متجر #${ownedId} (مالك)`,
      });
    }
  }

  for (const empStore of user?.employeeStores ?? []) {
    if (!storeOptionsMap.has(empStore.storeId)) {
      storeOptionsMap.set(empStore.storeId, {
        id: empStore.storeId,
        label: `${empStore.storeName ?? `متجر #${empStore.storeId}`} (موظف)`,
      });
    }
  }

  const accessibleStores = Array.from(storeOptionsMap.values());
  const parsedParamId = storeId ? Number(storeId) : NaN;
  const activeStoreId =
    Number.isInteger(parsedParamId) && parsedParamId > 0
      ? parsedParamId
      : (accessibleStores[0]?.id ?? 0);

  const isOwner = Boolean(user?.ownedStoreIds.includes(activeStoreId));
  const empAccess = user?.employeeStores.find(
    (s) => s.storeId === activeStoreId,
  );
  const empPerms = new Set(empAccess?.permissions ?? []);

  const canProducts = isOwner || empPerms.has('manage_products');
  const canOffers =
    isOwner ||
    empPerms.has('manage_products') ||
    empPerms.has('manage_campaign_products');
  const canOrders = isOwner || empPerms.has('manage_orders');
  const canMessages = isOwner || empPerms.has('reply_to_conversations');
  const canAnalytics = isOwner || empPerms.has('view_analytics');

  const pendingOrdersQuery = useQuery({
    queryKey: ['orders', 'store', activeStoreId, 'pending-badge'],
    queryFn: () => listStoreOrders(activeStoreId, 'pending'),
    enabled: activeStoreId > 0 && canOrders,
    staleTime: 30_000,
    retry: false,
  });

  const storeConvsQuery = useQuery({
    queryKey: ['messaging', 'store', activeStoreId, 'unread-badge'],
    queryFn: () => listStoreConversations(activeStoreId),
    enabled: activeStoreId > 0 && canMessages,
    staleTime: 30_000,
    retry: false,
  });

  const pendingOrdersCount = pendingOrdersQuery.data?.length ?? 0;
  const unreadMessagesCount = (storeConvsQuery.data ?? []).reduce(
    (sum, c) => sum + (c.unread_count || 0),
    0,
  );

  const activeSubSection = location.pathname.includes('/products')
    ? '/products'
    : location.pathname.includes('/offers')
      ? '/offers'
      : location.pathname.includes('/orders')
        ? '/orders'
        : location.pathname.includes('/messages')
          ? '/messages'
          : location.pathname.includes('/analytics')
            ? '/analytics'
            : location.pathname.includes('/support')
              ? '/support'
              : location.pathname.endsWith('/details')
                ? '/details'
                : location.pathname.endsWith('/employees')
                  ? '/employees'
                  : location.pathname.endsWith('/documents')
                    ? '/documents'
                    : location.pathname.endsWith('/followers')
                      ? '/followers'
                      : '';

  return (
    <div className="nataj-admin-shell">
      <aside className="nataj-admin-sidebar" aria-label="القائمة الجانبية للمتجر">
        <div className="nataj-admin-sidebar-top">
          <div className="nataj-admin-sidebar-brand">
            <Link to="/" aria-label="نتاج — الرئيسية">
              <NatajBrandMark size={46} showWordmark />
            </Link>
          </div>

          {accessibleStores.length > 1 ? (
            <div style={{ padding: '0 0.75rem 0.65rem' }}>
              <label
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                  fontSize: '0.78rem',
                  color: '#5b6157',
                  fontWeight: 700,
                }}
              >
                <span>تبديل المتجر النشط</span>
                <select
                  aria-label="تبديل المتجر"
                  className="store-switcher-select"
                  value={String(activeStoreId)}
                  onChange={(event) => {
                    const nextId = Number(event.target.value);
                    if (Number.isInteger(nextId) && nextId > 0) {
                      navigate(`/store/${nextId}${activeSubSection}`);
                    }
                  }}
                >
                  {accessibleStores.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          <nav
            className="nataj-admin-sidebar-nav"
            aria-label="أقسام لوحة تحكم المتجر"
          >
            <NavLink
              to={`/store/${activeStoreId}`}
              end
              className={({ isActive }) =>
                `nataj-admin-side-link${isActive ? ' active' : ''}`
              }
            >
              <HomeIcon size={19} />
              <span>لوحة التحكم (نظرة عامة)</span>
            </NavLink>

            {canOrders ? (
              <NavLink
                to={`/store/${activeStoreId}/orders`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
                style={{ justifyContent: 'space-between' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                  <ClipboardOrdersIcon size={19} />
                  <span>الطلبات</span>
                </span>
                {pendingOrdersCount > 0 ? (
                  <span className="nataj-chat-unread-dot">{pendingOrdersCount}</span>
                ) : null}
              </NavLink>
            ) : null}

            {canProducts ? (
              <NavLink
                to={`/store/${activeStoreId}/products`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <PackageIcon size={19} />
                <span>المنتجات والمخزون</span>
              </NavLink>
            ) : null}

            {canOffers ? (
              <NavLink
                to={`/store/${activeStoreId}/offers`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <TagIcon size={19} />
                <span>العروض والمناسبات</span>
              </NavLink>
            ) : null}

            {canMessages ? (
              <NavLink
                to={`/store/${activeStoreId}/messages`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
                style={{ justifyContent: 'space-between' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                  <ChatIcon size={19} />
                  <span>محادثات العملاء</span>
                </span>
                {unreadMessagesCount > 0 ? (
                  <span className="nataj-chat-unread-dot">{unreadMessagesCount}</span>
                ) : null}
              </NavLink>
            ) : null}

            {isOwner ? (
              <NavLink
                to={`/store/${activeStoreId}/followers`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <FollowPersonIcon size={19} />
                <span>تفاعل المتجر</span>
              </NavLink>
            ) : null}

            {canAnalytics ? (
              <NavLink
                to={`/store/${activeStoreId}/analytics`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <BarChartIcon size={19} />
                <span>التقارير والتحليلات والتوصيات</span>
              </NavLink>
            ) : null}

            {isOwner ? (
              <NavLink
                to={`/store/${activeStoreId}/employees`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <GroupIcon size={19} />
                <span>الفريق والصلاحيات</span>
              </NavLink>
            ) : null}

            {isOwner ? (
              <NavLink
                to={`/store/${activeStoreId}/documents`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <ShieldCheckIcon size={19} />
                <span>التوثيق والحسابات البنكية</span>
              </NavLink>
            ) : null}

            <NavLink
              to={`/store/${activeStoreId}/support`}
              className={({ isActive }) =>
                `nataj-admin-side-link${isActive ? ' active' : ''}`
              }
            >
              <SupportIcon size={19} />
              <span>دعم الإدارة</span>
            </NavLink>

            {isOwner ? (
              <NavLink
                to={`/store/${activeStoreId}/details`}
                className={({ isActive }) =>
                  `nataj-admin-side-link${isActive ? ' active' : ''}`
                }
              >
                <SettingsIcon size={19} />
                <span>إعدادات المتجر</span>
              </NavLink>
            ) : null}
          </nav>
        </div>

        <div className="nataj-admin-sidebar-footer">
          <Link to={`/stores/${activeStoreId}`} className="nataj-admin-side-link">
            <StoreIcon size={18} />
            <span>عرض صفحة المتجر العامة</span>
          </Link>
        </div>
      </aside>

      <div className="nataj-admin-main">
        <div className="nataj-store-stage">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
